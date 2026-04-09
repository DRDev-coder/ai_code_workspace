import { ChromaClient } from "chromadb";

const chromaUrl = process.env.CHROMA_URL || "http://localhost:8000";

function cosineSimilarity(a, b) {
    let dot = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i += 1) {
        dot += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }

    if (normA === 0 || normB === 0) {
        return 0;
    }

    return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

class VectorStore {
    constructor() {
        this.client = null;
        this.collections = new Map();
        this.memoryCollections = new Map();
        this.useMemoryFallback = false;
    }

    async ensureClient() {
        if (this.client || this.useMemoryFallback) {
            return;
        }

        try {
            this.client = new ChromaClient({ path: chromaUrl });
            await this.client.heartbeat();
        } catch (error) {
            this.useMemoryFallback = true;
            // eslint-disable-next-line no-console
            console.warn("Chroma unavailable, using in-memory vector store fallback.", error.message);
        }
    }

    async resetCollection(name) {
        await this.ensureClient();

        if (this.useMemoryFallback) {
            this.memoryCollections.set(name, []);
            return;
        }

        try {
            await this.client.deleteCollection({ name });
        } catch {
            // Collection may not exist yet.
        }

        const collection = await this.client.getOrCreateCollection({ name });
        this.collections.set(name, collection);
    }

    async getCollection(name) {
        await this.ensureClient();

        if (this.useMemoryFallback) {
            if (!this.memoryCollections.has(name)) {
                this.memoryCollections.set(name, []);
            }
            return null;
        }

        if (this.collections.has(name)) {
            return this.collections.get(name);
        }

        const collection = await this.client.getOrCreateCollection({ name });
        this.collections.set(name, collection);
        return collection;
    }

    async addEmbeddings(name, chunks, embeddings) {
        if (chunks.length !== embeddings.length) {
            throw new Error("Chunk and embedding counts do not match");
        }

        const collection = await this.getCollection(name);

        if (this.useMemoryFallback) {
            const target = this.memoryCollections.get(name) || [];
            chunks.forEach((chunk, index) => {
                target.push({
                    id: chunk.chunk_id,
                    document: chunk.content,
                    metadata: {
                        file_path: chunk.file_path,
                        start_line: chunk.start_line,
                        end_line: chunk.end_line,
                        language: chunk.language
                    },
                    embedding: embeddings[index]
                });
            });
            this.memoryCollections.set(name, target);
            return;
        }

        const ids = chunks.map((chunk) => chunk.chunk_id);
        const documents = chunks.map((chunk) => chunk.content);
        const metadatas = chunks.map((chunk) => ({
            file_path: chunk.file_path,
            start_line: chunk.start_line,
            end_line: chunk.end_line,
            language: chunk.language
        }));

        const batchSize = 200;
        for (let i = 0; i < ids.length; i += batchSize) {
            await collection.add({
                ids: ids.slice(i, i + batchSize),
                documents: documents.slice(i, i + batchSize),
                metadatas: metadatas.slice(i, i + batchSize),
                embeddings: embeddings.slice(i, i + batchSize)
            });
        }
    }

    async query(name, queryEmbedding, topK = 8) {
        const collection = await this.getCollection(name);

        if (this.useMemoryFallback) {
            const items = this.memoryCollections.get(name) || [];
            return items
                .map((item) => ({
                    ...item,
                    score: cosineSimilarity(queryEmbedding, item.embedding)
                }))
                .sort((a, b) => b.score - a.score)
                .slice(0, topK)
                .map((item) => ({
                    id: item.id,
                    content: item.document,
                    metadata: item.metadata,
                    score: item.score
                }));
        }

        const results = await collection.query({
            queryEmbeddings: [queryEmbedding],
            nResults: topK,
            include: ["documents", "metadatas", "distances"]
        });

        const docs = results.documents?.[0] || [];
        const metas = results.metadatas?.[0] || [];
        const distances = results.distances?.[0] || [];
        const ids = results.ids?.[0] || [];

        return docs.map((content, index) => ({
            id: ids[index],
            content,
            metadata: metas[index],
            score: 1 - (distances[index] || 1)
        }));
    }
}

export const vectorStore = new VectorStore();
