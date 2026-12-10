import { GoogleGenerativeAI } from '@google/generative-ai';
import { env } from '../config/env.js';

/**
 * Embedding Service
 * Generates vector embeddings using Google Gemini's embedding model
 */
class EmbeddingService {
  constructor() {
    this.client = null;
    this.model = null;
    this.initialized = false;
  }

  /**
   * Initialize the embedding client
   */
  async initialize() {
    if (this.initialized) return;

    if (!env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY not configured');
    }

    this.client = new GoogleGenerativeAI(env.GEMINI_API_KEY);
    // Use gemini-embedding-001 model (768 dimensions)
    this.model = this.client.getGenerativeModel({ model: 'gemini-embedding-001' });
    this.initialized = true;
    console.log('🧠 Embedding service initialized (gemini-embedding-001)');
  }

  /**
   * Generate embedding for a single text
   * @param {string} text - Text to embed
   * @returns {Promise<number[]>} Embedding vector (768 dimensions)
   */
  async generateEmbedding(text) {
    await this.initialize();

    // Truncate text if too long (max ~8000 tokens for embedding model)
    const truncatedText = text.slice(0, 30000);

    try {
      const result = await this.model.embedContent(truncatedText);
      const embedding = result.embedding.values;

      if (!embedding || embedding.length === 0) {
        throw new Error('Empty embedding returned');
      }

      return embedding;
    } catch (error) {
      console.error('❌ Embedding generation failed:', error.message);
      throw new Error(`Failed to generate embedding: ${error.message}`);
    }
  }

  /**
   * Safe embedding generation with graceful fallback
   * Returns null if embedding fails (instead of throwing)
   * @param {string} text - Text to embed
   * @returns {Promise<number[]|null>} Embedding vector or null
   */
  async generateEmbeddingSafe(text) {
    try {
      return await this.generateEmbedding(text);
    } catch (error) {
      console.warn('⚠️ Embedding generation failed, returning null:', error.message);
      return null;
    }
  }

  /**
   * Safe batch embedding generation with graceful fallback
   * Filters out failed embeddings instead of throwing
   * @param {string[]} texts - Array of texts to embed
   * @returns {Promise<number[][]>} Array of embedding vectors (only successful ones)
   */
  async generateEmbeddingsSafe(texts) {
    const embeddings = [];
    const batchSize = 10;

    for (let i = 0; i < texts.length; i += batchSize) {
      const batch = texts.slice(i, i + batchSize);
      const batchEmbeddings = await Promise.all(
        batch.map(text => this.generateEmbeddingSafe(text))
      );
      // Filter out null (failed) embeddings
      const validEmbeddings = batchEmbeddings.filter(e => e !== null);
      embeddings.push(...validEmbeddings);

      if (i + batchSize < texts.length) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }

    return embeddings;
  }

  /**
   * Generate embeddings for multiple texts (batch)
   * @param {string[]} texts - Array of texts to embed
   * @returns {Promise<number[][]>} Array of embedding vectors
   */
  async generateEmbeddings(texts) {
    await this.initialize();

    const embeddings = [];
    const batchSize = 10; // Process in small batches to avoid rate limits

    for (let i = 0; i < texts.length; i += batchSize) {
      const batch = texts.slice(i, i + batchSize);
      const batchEmbeddings = await Promise.all(
        batch.map(text => this.generateEmbedding(text))
      );
      embeddings.push(...batchEmbeddings);

      // Small delay between batches to respect rate limits
      if (i + batchSize < texts.length) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }

    return embeddings;
  }

  /**
   * Generate embedding for a code chunk with context
   * @param {Object} chunk - Code chunk with filePath, content, language
   * @returns {Promise<number[]>} Embedding vector
   */
  async generateCodeEmbedding(chunk) {
    // Create context-rich text for embedding
    const context = `
File: ${chunk.filePath}
Language: ${chunk.language}
Type: ${chunk.type || 'code'}
---
${chunk.content}
    `.trim();

    return this.generateEmbedding(context);
  }

  /**
   * Generate embeddings for multiple code chunks
   * @param {Array<Object>} chunks - Array of code chunks
   * @returns {Promise<Array<Object>>} Chunks with embeddings
   */
  async generateCodeEmbeddings(chunks) {
    const texts = chunks.map(chunk => {
      return `
File: ${chunk.filePath}
Language: ${chunk.language}
Type: ${chunk.type || 'code'}
---
${chunk.content}
      `.trim();
    });

    const embeddings = await this.generateEmbeddings(texts);

    return chunks.map((chunk, index) => ({
      ...chunk,
      embedding: embeddings[index],
    }));
  }

  /**
   * Calculate cosine similarity between two vectors
   * @param {number[]} vecA - First vector
   * @param {number[]} vecB - Second vector
   * @returns {number} Cosine similarity (-1 to 1)
   */
  cosineSimilarity(vecA, vecB) {
    if (vecA.length !== vecB.length) {
      throw new Error('Vectors must have the same length');
    }

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < vecA.length; i++) {
      dotProduct += vecA[i] * vecB[i];
      normA += vecA[i] * vecA[i];
      normB += vecB[i] * vecB[i];
    }

    if (normA === 0 || normB === 0) return 0;

    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  }

  /**
   * Find most similar embeddings
   * @param {number[]} queryEmbedding - Query vector
   * @param {Array<{id: string, embedding: number[], metadata?: Object}>} candidates - Candidate vectors
   * @param {number} topK - Number of top results
   * @returns {Array<{id: string, score: number, metadata?: Object}>} Top matches
   */
  findSimilar(queryEmbedding, candidates, topK = 10) {
    const scored = candidates.map(candidate => ({
      id: candidate.id,
      score: this.cosineSimilarity(queryEmbedding, candidate.embedding),
      metadata: candidate.metadata,
    }));

    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }
}

// Export singleton instance
export const embeddingService = new EmbeddingService();

export default embeddingService;