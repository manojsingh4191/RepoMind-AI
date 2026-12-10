/**
 * Fuzzy / substring file search utility for the Code Explorer tree.
 *
 * - Matches by filename, partial path segments, or fuzzy character sequence.
 * - Ranks: exact filename > starts-with > contains > fuzzy (characters in order).
 * - Highlights matching character positions for display.
 * - Returns the set of parent folder paths that should be auto-expanded.
 *
 * @param {Array} tree - Flat or nested array of file/folder nodes ({ path, type, name?, children? })
 * @param {string} query - User search string
 * @returns {Object} { results: Array, expandedPaths: Set<string> }
 */
export function searchFiles(tree, query) {
  if (!query || !query.trim()) {
    return { results: [], expandedPaths: new Set() };
  }

  const q = query.trim().toLowerCase();
  const expandedPaths = new Set();

  // Build a name from a path if the node doesn't have one
  const getName = (node) => node.name || node.path?.split('/').pop() || '';

  // First, flatten the entire tree to get all leaf files at any depth
  function flattenTree(nodes, parentPath = '') {
    const files = [];
    for (const node of nodes) {
      if (!node) continue;
      const nodeName = getName(node);
      const nodePath = parentPath ? `${parentPath}/${nodeName}` : nodeName;
      
      if (node.type === 'tree' && node.children && node.children.length > 0) {
        // Recursively flatten children
        files.push(...flattenTree(node.children, nodePath));
      } else if (node.type === 'blob' || node.type === 'file') {
        // Leaf file
        files.push({
          ...node,
          path: nodePath,
          name: getName(node),
        });
      }
    }
    return files;
  }

  // Flatten the entire tree first
  const allFiles = flattenTree(tree);

  // Now search through all files
  const results = [];

  for (const file of allFiles) {
    const fileName = (file.name || '').toLowerCase();
    const filePath = (file.path || '').toLowerCase();
    let score = 0;
    let highlightRanges = [];

    // Exact filename match (highest priority)
    if (fileName === q) {
      score = 1000;
      highlightRanges = [[0, q.length]];
    }
    // Starts with query
    else if (fileName.startsWith(q)) {
      score = 500;
      highlightRanges = [[0, q.length]];
    }
    // Contains query in filename
    else if (fileName.includes(q)) {
      score = 300;
      const idx = fileName.indexOf(q);
      highlightRanges = [[idx, idx + q.length]];
    }
    // Path contains query
    else if (filePath.includes(q)) {
      score = 250;
      const idx = filePath.indexOf(q);
      // Only highlight if it's in the filename part
      const fileNameStart = filePath.lastIndexOf('/') + 1;
      if (idx >= fileNameStart) {
        highlightRanges = [[idx - fileNameStart, idx - fileNameStart + q.length]];
      }
    }
    // Fuzzy match
    else {
      let j = 0;
      let consecutive = 0;
      let maxConsecutive = 0;
      const positions = [];
      for (let i = 0; i < fileName.length && j < q.length; i++) {
        if (fileName[i] === q[j]) {
          positions.push(i);
          j++;
          consecutive++;
        } else {
          consecutive = 0;
        }
      }
      if (j === q.length && positions.length > 0) {
        score = 200;
        // Group consecutive positions into ranges
        let start = positions[0];
        let end = positions[0] + 1;
        for (let k = 1; k < positions.length; k++) {
          if (positions[k] === end) {
            end++;
          } else {
            highlightRanges.push([start, end]);
            start = positions[k];
            end = positions[k] + 1;
          }
        }
        highlightRanges.push([start, end]);
      }
    }

    if (score > 0) {
      results.push({
        ...file,
        score,
        matched: true,
        highlightRanges,
      });
    }
  }

  // Sort: exact filename first, then starts-with, then contains, then path, then fuzzy
  results.sort((a, b) => b.score - a.score);

  // Add expanded paths for all matching files
  for (const result of results) {
    const parts = result.path.split('/');
    for (let i = 1; i < parts.length; i++) {
      expandedPaths.add(parts.slice(0, i).join('/'));
    }
  }

  return { results, expandedPaths };
}

/**
 * Build a nested folder tree from a flat array of GitHub tree items.
 * Each item: { path: 'src/controllers/authController.js', type: 'blob'|'tree', size, sha, ... }
 *
 * Folders are sorted before files, alphabetically within each group.
 */
export function buildNestedTree(flatItems, rootName = '') {
  const root = { name: rootName || '.', path: '', type: 'tree', children: [] };
  const nodeMap = new Map([[root.path, root]]);

  for (const item of flatItems) {
    const parts = item.path.split('/');
    let currentPath = '';
    let currentNode = root;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      currentPath = currentPath ? `${currentPath}/${part}` : part;

      let child = currentNode.children?.find(c => c.name === part && c.path === currentPath);
      if (!child) {
        const isLast = i === parts.length - 1;
        child = {
          name: part,
          path: currentPath,
          type: isLast ? item.type : 'tree',
          size: isLast ? item.size : undefined,
          sha: isLast ? item.sha : undefined,
          children: isLast ? undefined : [],
        };
        if (!currentNode.children) currentNode.children = [];
        currentNode.children.push(child);
        nodeMap.set(currentPath, child);
      }
      currentNode = child;
    }
  }

  // Sort recursively: folders first, then files, alphabetically
  function sortNode(node) {
    if (!node.children) return;
    node.children.sort((a, b) => {
      if (a.type === b.type) return a.name.localeCompare(b.name);
      return a.type === 'tree' ? -1 : 1;
    });
    node.children.forEach(sortNode);
  }

  sortNode(root);
  return root.children || [];
}
