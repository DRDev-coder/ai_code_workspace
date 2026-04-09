import { chunkFiles } from "./chunker.js";
import { buildDependencyGraph, collectDependencyPaths } from "./dependencyParser.js";
import { generateQueryEmbedding, generateEmbeddings } from "./embeddings.js";
import { generateChatCompletion } from "./llmService.js";
import { vectorStore } from "./vectorStore.js";
import { setProject, getProject } from "../state.js";

const collectionPrefix = process.env.CHROMA_COLLECTION_PREFIX || "rag_vscode";

function sanitizeName(name) {
    return name.toLowerCase().replace(/[^a-z0-9_]/g, "_");
}

function extractProjectSymbols(files) {
    const symbols = new Set();
    const ignore = new Set([
        "const",
        "let",
        "var",
        "return",
        "if",
        "else",
        "for",
        "while",
        "import",
        "from",
        "export",
        "default",
        "function",
        "class",
        "true",
        "false",
        "null",
        "undefined"
    ]);

    for (const file of files) {
        if (file.file_type !== "code") {
            continue;
        }

        const regex = /\b[A-Za-z_][A-Za-z0-9_]{2,}\b/g;
        let match = regex.exec(file.content || "");
        while (match) {
            const token = match[0];
            if (!ignore.has(token.toLowerCase())) {
                symbols.add(token);
            }
            match = regex.exec(file.content || "");
        }
    }

    return [...symbols];
}

function levenshteinDistance(a, b) {
    const m = a.length;
    const n = b.length;
    const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

    for (let i = 0; i <= m; i += 1) {
        dp[i][0] = i;
    }
    for (let j = 0; j <= n; j += 1) {
        dp[0][j] = j;
    }

    for (let i = 1; i <= m; i += 1) {
        for (let j = 1; j <= n; j += 1) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
        }
    }

    return dp[m][n];
}

function normalizeQuestionSymbols(question, symbols) {
    const symbolSet = new Set(symbols || []);
    if (!question || symbolSet.size === 0) {
        return { normalizedQuestion: question, corrections: [] };
    }

    const candidates = [...symbolSet];
    const corrections = [];

    const normalizedQuestion = String(question).replace(/\b[A-Za-z_][A-Za-z0-9_]{3,}\b/g, (token) => {
        if (symbolSet.has(token)) {
            return token;
        }

        // Focus correction on symbol-like words to avoid changing normal prose.
        const tokenLooksSymbolLike = /[A-Z_]/.test(token) || token.length >= 10;
        if (!tokenLooksSymbolLike) {
            return token;
        }

        let best = null;
        let bestDistance = Number.POSITIVE_INFINITY;

        for (const symbol of candidates) {
            if (symbol[0]?.toLowerCase() !== token[0]?.toLowerCase()) {
                continue;
            }

            const d = levenshteinDistance(token.toLowerCase(), symbol.toLowerCase());
            if (d < bestDistance) {
                bestDistance = d;
                best = symbol;
            }
        }

        if (!best) {
            return token;
        }

        const maxAllowed = Math.max(1, Math.floor(token.length * 0.3));
        if (bestDistance <= maxAllowed) {
            corrections.push({ from: token, to: best });
            return best;
        }

        return token;
    });

    const uniqueCorrections = [];
    const seen = new Set();
    for (const item of corrections) {
        const key = `${item.from}->${item.to}`;
        if (!seen.has(key)) {
            seen.add(key);
            uniqueCorrections.push(item);
        }
    }

    return {
        normalizedQuestion,
        corrections: uniqueCorrections
    };
}

function buildChunksByFile(chunks) {
    return chunks.reduce((acc, chunk) => {
        if (!acc[chunk.file_path]) {
            acc[chunk.file_path] = [];
        }
        acc[chunk.file_path].push(chunk);
        return acc;
    }, {});
}

function sortChunks(chunks) {
    return [...chunks].sort((a, b) => {
        if (a.file_path !== b.file_path) {
            return a.file_path.localeCompare(b.file_path);
        }
        return a.start_line - b.start_line;
    });
}

function dedupeChunks(chunks) {
    const seen = new Set();
    const output = [];

    for (const chunk of chunks) {
        const key = `${chunk.file_path}:${chunk.start_line}-${chunk.end_line}`;
        if (!seen.has(key)) {
            seen.add(key);
            output.push(chunk);
        }
    }

    return output;
}

function selectContextChunks(project, retrieved, maxChunks = 40) {
    const chunksByFile = project.chunksByFile || {};
    const graph = project.dependencyGraph || {};

    const selected = [];
    const seedFiles = new Set();

    for (const item of retrieved) {
        const meta = item.metadata || {};
        if (!meta.file_path) {
            continue;
        }

        seedFiles.add(meta.file_path);
        selected.push({
            content: item.content,
            file_path: meta.file_path,
            start_line: Number(meta.start_line),
            end_line: Number(meta.end_line),
            language: meta.language || "plaintext"
        });
    }

    for (const filePath of seedFiles) {
        const ownChunks = chunksByFile[filePath] || [];
        selected.push(...ownChunks.slice(0, 4));

        const relatedPaths = collectDependencyPaths(graph, filePath, 2);
        for (const relatedPath of relatedPaths) {
            if (relatedPath === filePath) {
                continue;
            }
            const relatedChunks = chunksByFile[relatedPath] || [];
            selected.push(...relatedChunks.slice(0, 3));
        }
    }

    return sortChunks(dedupeChunks(selected)).slice(0, maxChunks);
}

function buildContextBlock(chunks) {
    return chunks
        .map((chunk, index) => {
            const clipped = chunk.content.length > 5000 ? `${chunk.content.slice(0, 5000)}\n...` : chunk.content;
            return [
                `Source ${index + 1}`,
                `File: ${chunk.file_path}`,
                `Lines: ${chunk.start_line}-${chunk.end_line}`,
                `Language: ${chunk.language}`,
                "```",
                clipped,
                "```"
            ].join("\n");
        })
        .join("\n\n");
}

function extractSources(chunks) {
    const sourceSet = new Set();
    const sources = [];

    for (const chunk of chunks) {
        const source = `${chunk.file_path} (Lines ${chunk.start_line}-${chunk.end_line})`;
        if (!sourceSet.has(source)) {
            sourceSet.add(source);
            sources.push({
                file_path: chunk.file_path,
                start_line: chunk.start_line,
                end_line: chunk.end_line,
                label: source
            });
        }
    }

    return sources;
}

function looksConversationalOnly(message) {
    const text = String(message || "").trim().toLowerCase();
    if (!text) {
        return false;
    }

    const hasQuestionSignals = /\?|\b(what|why|how|where|when|which|who|explain|trace|find|show|list|compare|summarize|summarise|debug|fix)\b/.test(
        text
    );

    if (hasQuestionSignals) {
        return false;
    }

    const ackSignals = [
        "thanks",
        "thank you",
        "got it",
        "understood",
        "i understand",
        "makes sense",
        "that helps",
        "good to know",
        "perfect",
        "great",
        "nice",
        "cool",
        "ok",
        "okay"
    ];

    return ackSignals.some((signal) => text.includes(signal)) && text.length <= 220;
}

function parseCitationsFromAnswer(answerText) {
    const text = String(answerText || "");
    const regex = /\[([^\]\n]+?)\s+\(Lines?\s+(\d+)\s*[-–]\s*(\d+)\)\]/g;
    const citations = [];

    let match = regex.exec(text);
    while (match) {
        citations.push({
            file_path: match[1].trim(),
            start_line: Number(match[2]),
            end_line: Number(match[3])
        });
        match = regex.exec(text);
    }

    return citations;
}

function buildSourcesFromCitations(answerText, contextChunks, fallbackLimit = 10) {
    const citations = parseCitationsFromAnswer(answerText);
    const dedup = new Set();
    const sources = [];

    for (const citation of citations) {
        const citationStart = Math.min(citation.start_line, citation.end_line);
        const citationEnd = Math.max(citation.start_line, citation.end_line);

        const matchingChunk = contextChunks.find(
            (chunk) =>
                chunk.file_path === citation.file_path &&
                chunk.start_line <= citationStart &&
                chunk.end_line >= citationEnd
        );

        const source = {
            file_path: citation.file_path,
            start_line: citationStart,
            end_line: citationEnd,
            label: `${citation.file_path} (Lines ${citationStart}-${citationEnd})`
        };

        if (matchingChunk) {
            source.start_line = citationStart;
            source.end_line = citationEnd;
        }

        const key = `${source.file_path}:${source.start_line}-${source.end_line}`;
        if (!dedup.has(key)) {
            dedup.add(key);
            sources.push(source);
        }
    }

    if (sources.length > 0) {
        return sources;
    }

    // Fallback when the model does not follow citation format exactly.
    return extractSources(contextChunks).slice(0, fallbackLimit);
}

function normalizeCitationLinks(answerText) {
    const text = String(answerText || "");

    // Convert [file (Lines x-y)](url) -> [file (Lines x-y)]
    return text.replace(
        /\[([^\]\n]+?\s+\(Lines?\s+\d+\s*[-–]\s*\d+\))\]\((?:https?:\/\/|www\.)[^\s)]+\)/g,
        "[$1]"
    );
}

export async function indexProject({ projectName, fileTree, files }, options = {}) {
    const dependencyGraph = buildDependencyGraph(files);
    const chunks = chunkFiles(files);
    const symbols = extractProjectSymbols(files);
    const collectionName = `${collectionPrefix}_${sanitizeName(projectName)}`;

    await vectorStore.resetCollection(collectionName);

    if (chunks.length > 0) {
        const embeddings = await generateEmbeddings(chunks.map((chunk) => chunk.content));
        await vectorStore.addEmbeddings(collectionName, chunks, embeddings);
    }

    const chunksByFile = buildChunksByFile(chunks);

    setProject({
        projectName,
        fileTree,
        files,
        chunks,
        symbols,
        chunksByFile,
        dependencyGraph,
        collectionName,
        uploadMode: options.uploadMode || "zip",
        uploadedFiles: options.uploadedFiles || [],
        projectSourceRoot: options.projectSourceRoot || null,
        indexedAt: new Date().toISOString()
    });

    return {
        projectName,
        fileCount: files.length,
        chunkCount: chunks.length
    };
}

function ensureProject() {
    const project = getProject();

    if (!project) {
        throw new Error("No project indexed yet. Upload a zip project first.");
    }

    return project;
}

export async function answerQuestion(question, topK = 8) {
    const project = ensureProject();

    if (looksConversationalOnly(question)) {
        return {
            answer: "Glad that helped. Ask another codebase question whenever you're ready.",
            sources: []
        };
    }

    const { normalizedQuestion, corrections } = normalizeQuestionSymbols(question, project.symbols || []);
    const queryEmbedding = await generateQueryEmbedding(normalizedQuestion || question);

    const retrieved = await vectorStore.query(project.collectionName, queryEmbedding, topK);
    const contextChunks = selectContextChunks(project, retrieved, 42);

    if (contextChunks.length === 0) {
        return {
            answer: "I don't have enough information in the codebase",
            sources: []
        };
    }

    const context = buildContextBlock(contextChunks);

    const messages = [
        {
            role: "system",
            content: [
                "You are an expert codebase assistant.",
                "Use ONLY the provided context.",
                "If the answer is not present, reply exactly: I don't have enough information in the codebase",
                "Every technical claim must include an inline citation in this exact format: [path/to/file.ext (Lines start-end)]",
                "Do not include markdown links or URLs anywhere in the answer.",
                "Citations must be plain bracketed text only, not [text](url).",
                "After the answer, include a 'Sources:' section with one source per line, deduplicated.",
                "Do not cite anything outside provided context."
            ].join("\n")
        },
        {
            role: "user",
            content: [
                `Original Question:\n${question}`,
                corrections.length > 0
                    ? `Symbol Corrections Applied:\n${corrections
                        .map((item) => `${item.from} -> ${item.to}`)
                        .join("\n")}`
                    : "",
                `Effective Question:\n${normalizedQuestion || question}`,
                `Context:\n${context}`
            ]
                .filter(Boolean)
                .join("\n\n")
        }
    ];

    const rawAnswer = await generateChatCompletion(messages, 0.05);
    const answer = normalizeCitationLinks(rawAnswer);
    const sources = buildSourcesFromCitations(answer, contextChunks);

    return {
        answer,
        sources,
        contextCount: contextChunks.length
    };
}

export async function explainFile(filePath) {
    const project = ensureProject();
    const chunksByFile = project.chunksByFile || {};

    if (!chunksByFile[filePath]) {
        throw new Error(`File not found in indexed project: ${filePath}`);
    }

    const relatedPaths = collectDependencyPaths(project.dependencyGraph || {}, filePath, 2);
    const orderedPaths = [filePath, ...relatedPaths.filter((item) => item !== filePath)];

    const selectedChunks = [];
    for (const item of orderedPaths) {
        const fileChunks = chunksByFile[item] || [];
        const cap = item === filePath ? 12 : 6;
        selectedChunks.push(...fileChunks.slice(0, cap));
    }

    const contextChunks = sortChunks(dedupeChunks(selectedChunks)).slice(0, 64);
    const context = buildContextBlock(contextChunks);

    const messages = [
        {
            role: "system",
            content: [
                "You are an expert codebase explainer.",
                "Use ONLY the given code context.",
                "If context is insufficient, reply exactly: I don't have enough information in the codebase",
                "Every section must include inline citations in format [path/to/file.ext (Lines start-end)].",
                "Do not include markdown links or URLs anywhere in the answer.",
                "Citations must be plain bracketed text only, not [text](url).",
                "Response sections required:",
                "1. Summary",
                "2. Key functions/classes",
                "3. Step-by-step flow",
                "4. Cross-file interactions",
                "Then include a Sources section."
            ].join("\n")
        },
        {
            role: "user",
            content: `Explain this file: ${filePath}\n\nContext:\n${context}`
        }
    ];

    const rawAnswer = await generateChatCompletion(messages, 0.05);
    const answer = normalizeCitationLinks(rawAnswer);
    const sources = buildSourcesFromCitations(answer, contextChunks, 16);

    return {
        answer,
        sources,
        relatedFiles: orderedPaths
    };
}
