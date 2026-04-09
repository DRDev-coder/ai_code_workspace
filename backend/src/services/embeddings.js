import OpenAI from "openai";

const provider = (process.env.EMBEDDING_PROVIDER || "openai").toLowerCase();
const openaiModel = process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small";
const ollamaBaseUrl = process.env.OLLAMA_BASE_URL || "http://localhost:11434";
const ollamaModel = process.env.OLLAMA_EMBEDDING_MODEL || "nomic-embed-text";
const ollamaTimeoutMs = Number(process.env.OLLAMA_TIMEOUT_MS || 120000);
const ollamaEmbedMaxChars = Number(process.env.OLLAMA_EMBED_MAX_CHARS || 10000);
const ollamaEmbedMinChars = Number(process.env.OLLAMA_EMBED_MIN_CHARS || 50);

const openaiClient = process.env.OPENAI_API_KEY
    ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
    : null;

function chunkArray(items, size) {
    const chunks = [];
    for (let i = 0; i < items.length; i += size) {
        chunks.push(items.slice(i, i + size));
    }
    return chunks;
}

function clipEmbeddingInput(text, maxChars = 14000) {
    if (typeof text !== "string") {
        return "";
    }

    if (text.length <= maxChars) {
        return text;
    }

    return text.slice(0, maxChars);
}

function isContextLengthError(detail) {
    return String(detail || "").toLowerCase().includes("context length");
}

function normalizeLongUnbrokenTokens(text, tokenRunLimit = 180) {
    if (!text) {
        return "";
    }

    // Avoid giant no-whitespace runs (common in minified/bundled lines) that can explode token count.
    return text.replace(new RegExp(`\\S{${tokenRunLimit}}`, "g"), "$& ");
}

function prepareEmbeddingInput(text, maxChars) {
    return normalizeLongUnbrokenTokens(clipEmbeddingInput(text, maxChars));
}

async function fetchWithTimeout(url, options, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
        return await fetch(url, {
            ...options,
            signal: controller.signal
        });
    } finally {
        clearTimeout(timer);
    }
}

async function createOpenAIEmbeddings(texts) {
    if (!openaiClient) {
        throw new Error("OPENAI_API_KEY is required when EMBEDDING_PROVIDER=openai");
    }

    const batches = chunkArray(texts, 100);
    const vectors = [];

    for (const batch of batches) {
        const response = await openaiClient.embeddings.create({
            model: openaiModel,
            input: batch
        });

        response.data.forEach((item) => vectors.push(item.embedding));
    }

    return vectors;
}

async function embedBatchWithNewApi(inputs) {
    const response = await fetchWithTimeout(
        `${ollamaBaseUrl}/api/embed`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                model: ollamaModel,
                input: inputs
            })
        },
        ollamaTimeoutMs
    );

    const detail = response.ok ? "" : await response.text();

    return {
        ok: response.ok,
        status: response.status,
        detail,
        payload: response.ok ? await response.json() : null
    };
}

async function embedSingleWithLegacyApi(text) {
    const response = await fetchWithTimeout(
        `${ollamaBaseUrl}/api/embeddings`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                model: ollamaModel,
                prompt: text
            })
        },
        ollamaTimeoutMs
    );

    if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Ollama embedding failed: ${detail}`);
    }

    const payload = await response.json();
    return payload.embedding || [];
}

async function embedSingleWithAdaptiveTruncation(rawText) {
    const source = String(rawText || "");
    let maxChars = Math.min(source.length || ollamaEmbedMaxChars, ollamaEmbedMaxChars);

    while (maxChars >= ollamaEmbedMinChars) {
        const text = prepareEmbeddingInput(source, maxChars);

        const result = await embedBatchWithNewApi([text]);
        if (result.ok) {
            const embedding = result.payload?.embeddings?.[0];
            if (!embedding) {
                throw new Error("Ollama returned an empty embedding for a chunk");
            }
            return embedding;
        }

        if (result.status === 404 || result.status === 405) {
            try {
                return await embedSingleWithLegacyApi(text);
            } catch (legacyError) {
                if (isContextLengthError(legacyError.message)) {
                    maxChars = Math.floor(maxChars * 0.65);
                    continue;
                }
                throw legacyError;
            }
        }

        if (isContextLengthError(result.detail)) {
            maxChars = Math.floor(maxChars * 0.65);
            continue;
        }

        if (String(result.detail).toLowerCase().includes("not found") && String(result.detail).toLowerCase().includes("model")) {
            throw new Error(
                `Ollama model '${ollamaModel}' is unavailable. Install it with: ollama pull ${ollamaModel}`
            );
        }

        throw new Error(`Ollama embedding failed: ${result.detail}`);
    }

    const fallbackText =
        "Large code chunk truncated for embedding due to model context limit. Keep semantic reference only.";

    const fallbackResult = await embedBatchWithNewApi([fallbackText]);
    if (fallbackResult.ok) {
        const embedding = fallbackResult.payload?.embeddings?.[0];
        if (embedding) {
            return embedding;
        }
    }

    if (fallbackResult.status === 404 || fallbackResult.status === 405) {
        return embedSingleWithLegacyApi(fallbackText);
    }

    throw new Error(
        "Ollama embedding failed: unable to embed chunk and fallback text. Consider reducing very large/minified files."
    );
}

async function createOllamaEmbeddings(texts) {
    const vectors = [];
    const normalized = texts.map((text) => prepareEmbeddingInput(text, ollamaEmbedMaxChars));
    const batches = chunkArray(normalized, 32);

    for (const batch of batches) {
        const result = await embedBatchWithNewApi(batch);

        if (result.ok) {
            const embeddings = result.payload?.embeddings || [];
            if (embeddings.length !== batch.length) {
                throw new Error("Ollama returned an unexpected embedding count");
            }
            vectors.push(...embeddings);
            continue;
        }

        const detail = result.detail;

        // If one input in a batch exceeds context, recover by adaptive per-item retries.
        if (isContextLengthError(detail)) {
            for (const text of batch) {
                vectors.push(await embedSingleWithAdaptiveTruncation(text));
            }
            continue;
        }

        // Fallback for older Ollama APIs that may still expose /api/embeddings.
        if (result.status === 404 || result.status === 405) {
            for (const text of batch) {
                vectors.push(await embedSingleWithAdaptiveTruncation(text));
            }
            continue;
        }

        if (detail.toLowerCase().includes("not found") && detail.toLowerCase().includes("model")) {
            throw new Error(
                `Ollama model '${ollamaModel}' is unavailable. Install it with: ollama pull ${ollamaModel}`
            );
        }

        throw new Error(`Ollama embedding failed: ${detail}`);
    }

    return vectors;
}

export async function generateEmbeddings(texts) {
    if (!Array.isArray(texts) || texts.length === 0) {
        return [];
    }

    if (provider === "ollama") {
        return createOllamaEmbeddings(texts);
    }

    return createOpenAIEmbeddings(texts);
}

export async function generateQueryEmbedding(text) {
    const [vector] = await generateEmbeddings([text]);
    return vector;
}
