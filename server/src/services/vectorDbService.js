import { Pinecone } from '@pinecone-database/pinecone';
import { env } from '../config/env.js';

/**
 * Vector Database Service
 * Manages Pinecone index for code embeddings
 */
class VectorDbService {
  constructor() {
    this.client = null;
    this.index = null;
    this.initialized = false;
    this.indexName = env.PINECONE_INDEX_NAME || 'repomind-code';
  }

  /**
   * Initialize Pinecone client
   */
  async initialize() {
    if (this.initialized) return;

    if (!env.PINECONE_API_KEY) {
      console.warn('⚠️ PINECONE_API_KEY not configured - vector search disabled');
      return;
    }

    try {
      this.client = new Pinecone({
        apiKey: env.PINECONE_API_KEY,
      });

      // Check if index exists, create if not
      const indexes = await this.client.listIndexes();
      const indexExists = indexes.indexes?.some(idx => idx.name === this.indexName);

      if (!indexExists) {
        console.log(`📊 Creating Pinecone index: ${this.indexName}`);
        await this.client.createIndex({
          name: this.indexName,
          dimension: 768, // gemini-embedding-001 dimension
          metric: 'cosine',
          spec: {
            serverless: {
              cloud: 'aws',
              region: 'us-east-1',
            },
          },
        });

        // Wait for index to be ready
        await this.waitForIndexReady();
      }

      this.index = this.client.index(this.indexName);
      this.initialized = true;
      console.log(`📊 Vector DB connected: ${this.indexName}`);
    } catch (error) {
      console.error('❌ Vector DB initialization failed:', error.message);
      throw error;
    }
  }

  /**
   * Wait for index to be ready
   */
  async waitForIndexReady(maxAttempts = 30) {
    for (let i = 0; i < maxAttempts; i++) {
      try {
        const desc = await this.client.describeIndex(this.indexName);
        if (desc.status?.ready) return;
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
    throw new Error('Index not ready after timeout');
  }

  /**
   * Upsert code embeddings
   * @param {string} repositoryId - Repository ID (used as namespace)
   * @param {Array<Object>} vectors - Array of {id, values, metadata}
   * @returns {Promise<Object>} Upsert result
   */
  async upsertEmbeddings(repositoryId, vectors) {
    await this.initialize();

    if (!this.index) {
      console.warn('⚠️ Vector DB not available - skipping upsert');
      return { upsertedCount: 0 };
    }

    try {
      // Pinecone uses namespaces for multi-tenancy
      const namespace = `repo-${repositoryId}`;

      const upsertData = vectors.map(v => ({
        id: v.id,
        values: v.values,
        metadata: {
          ...v.metadata,
          repositoryId,
          createdAt: new Date().toISOString(),
        },
      }));

      // Upsert in batches of 100
      const batchSize = 100;
      let totalUpserted = 0;

      for (let i = 0; i < upsertData.length; i += batchSize) {
        const batch = upsertData.slice(i, i + batchSize);
        await this.index.namespace(namespace).upsert(batch);
        totalUpserted += batch.length;
      }

      console.log(`📊 Upserted ${totalUpserted} vectors to namespace: ${namespace}`);
      return { upsertedCount: totalUpserted };
    } catch (error) {
      console.error('❌ Vector upsert failed:', error.message);
      throw error;
    }
  }

  /**
   * Query similar code chunks
   * @param {string} repositoryId - Repository ID (namespace)
   * @param {number[]} queryVector - Query embedding vector
   * @param {Object} options - Query options
   * @returns {Promise<Array<Object>>} Matching vectors with scores
   */
  async querySimilar(repositoryId, queryVector, options = {}) {
    await this.initialize();

    if (!this.index) {
      console.warn('⚠️ Vector DB not available - returning empty results');
      return [];
    }

    const {
      topK = 10,
      filter = {},
      includeMetadata = true,
      includeValues = false,
    } = options;

    try {
      const namespace = `repo-${repositoryId}`;

      const result = await this.index.namespace(namespace).query({
        vector: queryVector,
        topK,
        filter,
        includeMetadata,
        includeValues,
      });

      return result.matches || [];
    } catch (error) {
      console.error('❌ Vector query failed:', error.message);
      throw error;
    }
  }

  /**
   * Delete all vectors for a repository
   * @param {string} repositoryId - Repository ID
   * @returns {Promise<void>}
   */
  async deleteRepository(repositoryId) {
    await this.initialize();

    if (!this.index) return;

    try {
      const namespace = `repo-${repositoryId}`;
      await this.index.namespace(namespace).deleteAll();
      console.log(`🗑️ Deleted all vectors for namespace: ${namespace}`);
    } catch (error) {
      console.error('❌ Vector delete failed:', error.message);
      throw error;
    }
  }

  /**
   * Delete specific vectors
   * @param {string} repositoryId - Repository ID
   * @param {string[]} ids - Vector IDs to delete
   * @returns {Promise<void>}
   */
  async deleteVectors(repositoryId, ids) {
    await this.initialize();

    if (!this.index) return;

    try {
      const namespace = `repo-${repositoryId}`;
      await this.index.namespace(namespace).deleteMany(ids);
      console.log(`🗑️ Deleted ${ids.length} vectors from namespace: ${namespace}`);
    } catch (error) {
      console.error('❌ Vector delete failed:', error.message);
      throw error;
    }
  }

  /**
   * Get index statistics
   * @param {string} repositoryId - Repository ID (optional)
   * @returns {Promise<Object>} Index stats
   */
  async getStats(repositoryId = null) {
    await this.initialize();

    if (!this.index) return { totalVectors: 0 };

    try {
      if (repositoryId) {
        const namespace = `repo-${repositoryId}`;
        const stats = await this.index.namespace(namespace).describeIndexStats();
        return {
          namespace,
          ...stats,
        };
      }

      return await this.index.describeIndexStats();
    } catch (error) {
      console.error('❌ Vector stats failed:', error.message);
      return { totalVectors: 0 };
    }
  }

  /**
   * Check if service is available
   * @returns {boolean}
   */
  isAvailable() {
    return this.initialized && this.index !== null;
  }
}

// Export singleton instance
export const vectorDbService = new VectorDbService();

export default vectorDbService;