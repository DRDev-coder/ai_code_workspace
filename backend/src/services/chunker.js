const DEFAULT_CHUNK_LINES = 280;
const DEFAULT_OVERLAP = 40;
const MAX_SMART_CHUNK_LINES = 380;

function createChunk(file, lines, startLine, endLine) {
    const safeStart = Math.max(1, startLine);
    const safeEnd = Math.max(safeStart, endLine);
    const content = lines.slice(safeStart - 1, safeEnd).join("\n");

    return {
        chunk_id: `${file.file_path}:${safeStart}-${safeEnd}`,
        content,
        file_path: file.file_path,
        start_line: safeStart,
        end_line: safeEnd,
        language: file.language
    };
}

function fixedSizeChunks(file, lines, chunkSize = DEFAULT_CHUNK_LINES, overlap = DEFAULT_OVERLAP) {
    const chunks = [];

    if (lines.length === 0) {
        return chunks;
    }

    let start = 1;
    while (start <= lines.length) {
        const end = Math.min(start + chunkSize - 1, lines.length);
        chunks.push(createChunk(file, lines, start, end));

        if (end >= lines.length) {
            break;
        }

        start = Math.max(start + 1, end - overlap + 1);
    }

    return chunks;
}

function detectBoundaries(lines, language) {
    const boundaries = new Set([1]);

    const jsLike = new Set(["javascript", "typescript"]);
    const python = language === "python";

    for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        const lineNumber = i + 1;

        if (python) {
            if (/^\s*(async\s+def|def|class)\s+[A-Za-z_][A-Za-z0-9_]*\s*\(/.test(line) || /^\s*class\s+[A-Za-z_][A-Za-z0-9_]*\s*[:(]/.test(line)) {
                boundaries.add(lineNumber);
            }
            continue;
        }

        if (jsLike.has(language)) {
            if (
                /^\s*(export\s+)?(async\s+)?function\s+[A-Za-z_$][A-Za-z0-9_$]*\s*\(/.test(line) ||
                /^\s*(export\s+)?class\s+[A-Za-z_$][A-Za-z0-9_$]*/.test(line) ||
                /^\s*(export\s+)?(const|let|var)\s+[A-Za-z_$][A-Za-z0-9_$]*\s*=\s*(async\s*)?\(/.test(line) ||
                /^\s*(export\s+)?(const|let|var)\s+[A-Za-z_$][A-Za-z0-9_$]*\s*=\s*(async\s*)?[A-Za-z_$][A-Za-z0-9_$]*\s*=>/.test(line)
            ) {
                boundaries.add(lineNumber);
            }
        }
    }

    return [...boundaries].sort((a, b) => a - b);
}

function smartChunks(file, lines) {
    const chunks = [];
    const boundaries = detectBoundaries(lines, file.language);

    if (boundaries.length <= 1) {
        return fixedSizeChunks(file, lines);
    }

    for (let i = 0; i < boundaries.length; i += 1) {
        const start = boundaries[i];
        const nextStart = boundaries[i + 1] || lines.length + 1;
        const end = nextStart - 1;

        if (end < start) {
            continue;
        }

        const segmentLength = end - start + 1;
        if (segmentLength > MAX_SMART_CHUNK_LINES) {
            const subLines = lines.slice(start - 1, end);
            const subChunks = fixedSizeChunks(file, subLines).map((chunk) => ({
                ...chunk,
                start_line: chunk.start_line + (start - 1),
                end_line: chunk.end_line + (start - 1),
                chunk_id: `${file.file_path}:${chunk.start_line + (start - 1)}-${chunk.end_line + (start - 1)}`
            }));
            chunks.push(...subChunks);
            continue;
        }

        chunks.push(createChunk(file, lines, start, end));
    }

    return chunks.length > 0 ? chunks : fixedSizeChunks(file, lines);
}

export function chunkFile(file) {
    if (!file.content) {
        return [];
    }

    const lines = file.content.split(/\r?\n/);
    const smartChunkLanguages = new Set(["python", "javascript", "typescript"]);

    if (smartChunkLanguages.has(file.language) && file.file_type === "code") {
        return smartChunks(file, lines);
    }

    return fixedSizeChunks(file, lines);
}

export function chunkFiles(files) {
    return files.flatMap((file) => chunkFile(file));
}
