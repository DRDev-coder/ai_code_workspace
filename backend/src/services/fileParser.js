import fs from "fs/promises";
import path from "path";
import { PDFParse } from "pdf-parse";

const IGNORE_DIRS = new Set(["node_modules", ".git", "dist", "__pycache__"]);

const CODE_EXTENSIONS = new Set([
    ".js",
    ".jsx",
    ".ts",
    ".tsx",
    ".mjs",
    ".cjs",
    ".py",
    ".java",
    ".go",
    ".rs",
    ".cpp",
    ".c",
    ".h",
    ".hpp",
    ".cs",
    ".php",
    ".rb",
    ".swift",
    ".kt",
    ".scala",
    ".sql",
    ".sh"
]);

const DOC_EXTENSIONS = new Set([".md", ".txt", ".rst", ".adoc", ".pdf"]);
const CONFIG_EXTENSIONS = new Set([
    ".json",
    ".yaml",
    ".yml",
    ".toml",
    ".ini",
    ".env",
    ".xml",
    ".lock"
]);

const LANGUAGE_BY_EXT = {
    ".js": "javascript",
    ".jsx": "javascript",
    ".ts": "typescript",
    ".tsx": "typescript",
    ".mjs": "javascript",
    ".cjs": "javascript",
    ".py": "python",
    ".java": "java",
    ".go": "go",
    ".rs": "rust",
    ".cpp": "cpp",
    ".c": "c",
    ".h": "c",
    ".hpp": "cpp",
    ".cs": "csharp",
    ".php": "php",
    ".rb": "ruby",
    ".swift": "swift",
    ".kt": "kotlin",
    ".scala": "scala",
    ".sql": "sql",
    ".sh": "shell",
    ".md": "markdown",
    ".pdf": "plaintext",
    ".json": "json",
    ".yaml": "yaml",
    ".yml": "yaml",
    ".xml": "xml"
};

async function extractPdfText(absPath) {
    const rawBuffer = await fs.readFile(absPath);
    const parser = new PDFParse({ data: rawBuffer });

    let parsed;
    try {
        parsed = await parser.getText();
    } finally {
        await parser.destroy().catch(() => { });
    }

    const text = String(parsed?.text || "").replace(/\r/g, "").trim();

    if (!text) {
        return "PDF file uploaded, but no extractable text was found.";
    }

    return text;
}

function normalizeToPosix(filePath) {
    return filePath.split(path.sep).join("/");
}

function classifyFile(ext, fileName) {
    if (CODE_EXTENSIONS.has(ext)) {
        return "code";
    }
    if (DOC_EXTENSIONS.has(ext)) {
        return "doc";
    }
    if (CONFIG_EXTENSIONS.has(ext) || fileName.startsWith(".")) {
        return "config";
    }
    return "other";
}

async function isLikelyBinary(absPath) {
    try {
        const handle = await fs.open(absPath, "r");
        const buffer = Buffer.alloc(8000);
        const { bytesRead } = await handle.read(buffer, 0, 8000, 0);
        await handle.close();

        for (let i = 0; i < bytesRead; i += 1) {
            if (buffer[i] === 0) {
                return true;
            }
        }

        return false;
    } catch {
        return true;
    }
}

async function walkDirectory(absDir, relDir, collector) {
    const entries = await fs.readdir(absDir, { withFileTypes: true });
    const sortedEntries = [...entries].sort((a, b) => a.name.localeCompare(b.name));

    const children = [];

    for (const entry of sortedEntries) {
        if (entry.isDirectory()) {
            if (IGNORE_DIRS.has(entry.name)) {
                continue;
            }

            const childAbs = path.join(absDir, entry.name);
            const childRel = relDir ? path.join(relDir, entry.name) : entry.name;
            const nested = await walkDirectory(childAbs, childRel, collector);

            children.push({
                id: normalizeToPosix(childRel),
                name: entry.name,
                path: normalizeToPosix(childRel),
                type: "folder",
                children: nested
            });

            continue;
        }

        if (!entry.isFile()) {
            continue;
        }

        const fileAbs = path.join(absDir, entry.name);
        const relPath = relDir ? path.join(relDir, entry.name) : entry.name;
        const normalizedPath = normalizeToPosix(relPath);
        const fileName = entry.name;
        const ext = path.extname(fileName).toLowerCase();

        if (ext === ".pdf") {
            let content = "";

            try {
                content = await extractPdfText(fileAbs);
            } catch {
                content = "PDF file uploaded, but text extraction failed.";
            }

            const totalLines = content.length > 0 ? content.split(/\r?\n/).length : 0;

            const metadata = {
                file_path: normalizedPath,
                file_name: fileName,
                file_type: classifyFile(ext, fileName),
                language: LANGUAGE_BY_EXT[ext] || "plaintext",
                content,
                total_lines: totalLines,
                absolute_path: fileAbs
            };

            collector.push(metadata);

            children.push({
                id: normalizedPath,
                name: fileName,
                path: normalizedPath,
                type: "file"
            });

            continue;
        }

        if (await isLikelyBinary(fileAbs)) {
            continue;
        }

        const content = await fs.readFile(fileAbs, "utf8");
        const totalLines = content.length > 0 ? content.split(/\r?\n/).length : 0;

        const metadata = {
            file_path: normalizedPath,
            file_name: fileName,
            file_type: classifyFile(ext, fileName),
            language: LANGUAGE_BY_EXT[ext] || "plaintext",
            content,
            total_lines: totalLines,
            absolute_path: fileAbs
        };

        collector.push(metadata);

        children.push({
            id: normalizedPath,
            name: fileName,
            path: normalizedPath,
            type: "file"
        });
    }

    return children;
}

export async function parseProjectDirectory(projectRoot) {
    const files = [];
    const children = await walkDirectory(projectRoot, "", files);

    return {
        projectName: path.basename(projectRoot),
        fileTree: {
            id: "/",
            name: path.basename(projectRoot),
            path: "",
            type: "folder",
            children
        },
        files
    };
}
