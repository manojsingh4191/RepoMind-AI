import Parser from 'tree-sitter';
import JavaScript from 'tree-sitter-javascript';
import TypeScript from 'tree-sitter-typescript';
import Python from 'tree-sitter-python';
import Go from 'tree-sitter-go';
import Rust from 'tree-sitter-rust';
import Java from 'tree-sitter-java';
import Cpp from 'tree-sitter-cpp';

/**
 * AST Parser Service
 * Uses Tree-sitter to parse code and extract meaningful chunks (functions, classes, etc.)
 */
class ASTParser {
  constructor() {
    this.parsers = new Map();
    this.languageMap = new Map([
      ['javascript', JavaScript],
      ['typescript', TypeScript.typescript],
      ['tsx', TypeScript.tsx],
      ['python', Python],
      ['go', Go],
      ['rust', Rust],
      ['java', Java],
      ['cpp', Cpp],
      ['c', Cpp],
      ['cc', Cpp],
      ['cxx', Cpp],
      ['h', Cpp],
      ['hpp', Cpp],
    ]);

    this.initializeParsers();
  }

  /**
   * Initialize Tree-sitter parsers for supported languages
   */
  initializeParsers() {
    for (const [lang, wasmModule] of this.languageMap) {
      try {
        const parser = new Parser();
        parser.setLanguage(wasmModule);
        this.parsers.set(lang, parser);
      } catch (error) {
        console.warn(`⚠️ Failed to initialize parser for ${lang}:`, error.message);
      }
    }
    console.log(`🌳 AST Parser initialized with ${this.parsers.size} languages`);
  }

  /**
   * Get parser for a language
   * @param {string} language - Language identifier
   * @returns {Parser|null} Tree-sitter parser or null
   */
  getParser(language) {
    const normalizedLang = this.normalizeLanguage(language);
    return this.parsers.get(normalizedLang) || null;
  }

  /**
   * Normalize language identifier
   * @param {string} language - Language identifier
   * @returns {string} Normalized language
   */
  normalizeLanguage(language) {
    const langMap = {
      'js': 'javascript',
      'jsx': 'javascript',
      'ts': 'typescript',
      'tsx': 'tsx',
      'py': 'python',
      'golang': 'go',
      'rs': 'rust',
    };
    return langMap[language.toLowerCase()] || language.toLowerCase();
  }

  /**
   * Check if language is supported
   * @param {string} language - Language identifier
   * @returns {boolean}
   */
  isSupported(language) {
    return this.getParser(language) !== null;
  }

  /**
   * Parse code and extract semantic chunks
   * @param {string} filePath - Path to file
   * @param {string} content - File content
   * @param {string} language - Language identifier
   * @returns {Array<Object>} Array of code chunks
   */
  parseFile(filePath, content, language) {
    const parser = this.getParser(language);

    if (!parser) {
      // Fallback: return whole file as single chunk
      return [{
        filePath,
        language,
        content,
        startLine: 1,
        endLine: content.split('\n').length,
        type: 'file',
        name: path.basename(filePath),
        signature: '',
      }];
    }

    try {
      const tree = parser.parse(content);
      const chunks = [];

      // Extract different node types based on language
      const extractors = this.getExtractors(language);

      for (const extractor of extractors) {
        const extracted = this.extractNodes(tree.rootNode, content, extractor, filePath, language);
        chunks.push(...extracted);
      }

      // If no chunks found, return whole file
      if (chunks.length === 0) {
        return [{
          filePath,
          language,
          content,
          startLine: 1,
          endLine: content.split('\n').length,
          type: 'file',
          name: path.basename(filePath),
          signature: '',
        }];
      }

      return chunks;
    } catch (error) {
      console.warn(`⚠️ AST parsing failed for ${filePath}:`, error.message);
      // Fallback
      return [{
        filePath,
        language,
        content,
        startLine: 1,
        endLine: content.split('\n').length,
        type: 'file',
        name: path.basename(filePath),
        signature: '',
      }];
    }
  }

  /**
   * Get node extractors for a language
   * @param {string} language - Language
   * @returns {Array<Object>} Extractor configurations
   */
  getExtractors(language) {
    const commonExtractors = [
      { type: 'function_declaration', chunkType: 'function' },
      { type: 'function_expression', chunkType: 'function' },
      { type: 'arrow_function', chunkType: 'function' },
      { type: 'method_definition', chunkType: 'method' },
      { type: 'class_declaration', chunkType: 'class' },
      { type: 'interface_declaration', chunkType: 'interface' },
      { type: 'type_alias_declaration', chunkType: 'type' },
      { type: 'enum_declaration', chunkType: 'enum' },
      { type: 'const_declaration', chunkType: 'constant' },
      { type: 'variable_declaration', chunkType: 'variable' },
    ];

    const languageSpecific = {
      python: [
        { type: 'function_definition', chunkType: 'function' },
        { type: 'class_definition', chunkType: 'class' },
        { type: 'async_function_definition', chunkType: 'function' },
        { type: 'decorated_definition', chunkType: 'decorated' },
      ],
      go: [
        { type: 'function_declaration', chunkType: 'function' },
        { type: 'method_declaration', chunkType: 'method' },
        { type: 'type_declaration', chunkType: 'type' },
      ],
      rust: [
        { type: 'function_item', chunkType: 'function' },
        { type: 'struct_item', chunkType: 'struct' },
        { type: 'enum_item', chunkType: 'enum' },
        { type: 'impl_item', chunkType: 'impl' },
        { type: 'trait_item', chunkType: 'trait' },
      ],
      java: [
        { type: 'method_declaration', chunkType: 'method' },
        { type: 'class_declaration', chunkType: 'class' },
        { type: 'interface_declaration', chunkType: 'interface' },
        { type: 'enum_declaration', chunkType: 'enum' },
      ],
      cpp: [
        { type: 'function_definition', chunkType: 'function' },
        { type: 'class_specifier', chunkType: 'class' },
        { type: 'struct_specifier', chunkType: 'struct' },
      ],
    };

    return [...commonExtractors, ...(languageSpecific[language] || [])];
  }

  /**
   * Extract nodes of specific type from AST
   * @param {Node} rootNode - Root AST node
   * @param {string} content - Source code
   * @param {Object} extractor - Extractor config
   * @param {string} filePath - File path
   * @param {string} language - Language
   * @returns {Array<Object>} Extracted chunks
   */
  extractNodes(rootNode, content, extractor, filePath, language) {
    const chunks = [];
    const targetType = extractor.type;
    const chunkType = extractor.chunkType;

    function traverse(node) {
      if (node.type === targetType) {
        const chunk = this.createChunk(node, content, chunkType, filePath, language);
        if (chunk) chunks.push(chunk);
      }

      for (const child of node.children) {
        traverse(child);
      }
    }

    traverse(rootNode);
    return chunks;
  }

  /**
   * Create chunk from AST node
   * @param {Node} node - AST node
   * @param {string} content - Source code
   * @param {string} chunkType - Type of chunk
   * @param {string} filePath - File path
   * @param {string} language - Language
   * @returns {Object|null} Chunk object
   */
  createChunk(node, content, chunkType, filePath, language) {
    const startLine = node.startPosition.row + 1;
    const endLine = node.endPosition.row + 1;
    const nodeText = content.slice(node.startIndex, node.endIndex);

    // Skip very small or very large chunks
    const lines = endLine - startLine + 1;
    if (lines < 2 || lines > 500) return null;

    // Extract name/signature
    const name = this.extractName(node, content, language);
    const signature = this.extractSignature(node, content, language);

    return {
      filePath,
      language,
      content: nodeText,
      startLine,
      endLine,
      type: chunkType,
      name: name || 'anonymous',
      signature,
      nodeType: node.type,
    };
  }

  /**
   * Extract name from node
   * @param {Node} node - AST node
   * @param {string} content - Source code
   * @param {string} language - Language
   * @returns {string|null} Name
   */
  extractName(node, content, language) {
    // Look for identifier child
    for (const child of node.children) {
      if (child.type === 'identifier' || child.type === 'name') {
        return content.slice(child.startIndex, child.endIndex);
      }
      // For class declarations, look for type_identifier
      if (child.type === 'type_identifier') {
        return content.slice(child.startIndex, child.endIndex);
      }
    }
    return null;
  }

  /**
   * Extract signature from node
   * @param {Node} node - AST node
   * @param {string} content - Source code
   * @param {string} language - Language
   * @returns {string} Signature
   */
  extractSignature(node, content, language) {
    // For functions, get the signature (name + parameters)
    if (node.type.includes('function') || node.type.includes('method')) {
      const paramsNode = node.children.find(c =>
        c.type === 'formal_parameters' || c.type === 'parameters'
      );
      const name = this.extractName(node, content, language);

      if (paramsNode && name) {
        const params = content.slice(paramsNode.startIndex, paramsNode.endIndex);
        return `${name}${params}`;
      }
    }
    return '';
  }

  /**
   * Parse multiple files
   * @param {Array<{filePath: string, content: string, language: string}>} files
   * @returns {Array<Object>} All chunks from all files
   */
  parseFiles(files) {
    const allChunks = [];

    for (const file of files) {
      const chunks = this.parseFile(file.filePath, file.content, file.language);
      allChunks.push(...chunks);
    }

    return allChunks;
  }

  /**
   * Get supported languages
   * @returns {string[]}
   */
  getSupportedLanguages() {
    return Array.from(this.parsers.keys());
  }
}

// Import path for basename
import path from 'path';

// Export singleton instance
export const astParser = new ASTParser();

export default astParser;