import path from "path";

const JS_EXTENSIONS = [".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs"];
const PY_EXTENSIONS = [".py"];

function dirnamePosix(filePath) {
    const normalized = filePath.split("\\").join("/");
    const idx = normalized.lastIndexOf("/");
    if (idx <= 0) {
        return "";
    }
    return normalized.slice(0, idx);
}

function normalizePosix(value) {
    return value.split(path.sep).join("/");
}

function toModulePath(importPath) {
    return importPath.replace(/\./g, "/");
}

function resolveRelative(baseFile, specifier, extensions) {
    const baseDir = dirnamePosix(baseFile);
    const rawBase = normalizePosix(path.posix.normalize(path.posix.join(baseDir, specifier)));

    const candidates = [
        rawBase,
        ...extensions.map((ext) => `${rawBase}${ext}`),
        ...extensions.map((ext) => `${rawBase}/index${ext}`)
    ];

    return candidates;
}

function resolvePythonRelative(baseFile, moduleRef, dotDepth) {
    const baseParts = dirnamePosix(baseFile).split("/").filter(Boolean);
    const stepsUp = Math.max(0, dotDepth - 1);
    const remaining = baseParts.slice(0, Math.max(0, baseParts.length - stepsUp));
    const modulePath = moduleRef ? toModulePath(moduleRef) : "";
    const resolvedBase = [...remaining, modulePath].filter(Boolean).join("/");

    const candidates = [
        `${resolvedBase}.py`,
        `${resolvedBase}/__init__.py`
    ];

    return candidates;
}

function extractJsImports(content) {
    const imports = [];

    const importRegex = /import\s+(?:[^"']+\s+from\s+)?["']([^"']+)["']/g;
    const requireRegex = /require\(\s*["']([^"']+)["']\s*\)/g;

    for (const regex of [importRegex, requireRegex]) {
        let match = regex.exec(content);
        while (match) {
            imports.push(match[1]);
            match = regex.exec(content);
        }
    }

    return imports;
}

function extractPythonImports(content) {
    const imports = [];

    const importRegex = /^\s*import\s+([A-Za-z0-9_\.]+)/gm;
    const fromRegex = /^\s*from\s+([\.A-Za-z0-9_]+)\s+import\s+/gm;

    let match = importRegex.exec(content);
    while (match) {
        imports.push(match[1]);
        match = importRegex.exec(content);
    }

    match = fromRegex.exec(content);
    while (match) {
        imports.push(match[1]);
        match = fromRegex.exec(content);
    }

    return imports;
}

function resolveAbsolute(specifier, filePathSet, extensions) {
    const normalized = specifier.replace(/\\/g, "/");
    const modulePath = toModulePath(normalized);

    const candidates = [
        modulePath,
        ...extensions.map((ext) => `${modulePath}${ext}`),
        ...extensions.map((ext) => `${modulePath}/index${ext}`)
    ];

    const resolved = candidates.find((candidate) => filePathSet.has(candidate));
    if (resolved) {
        return [resolved];
    }

    // Fuzzy fallback: match suffix in user repo, helpful for src alias imports.
    return [...filePathSet].filter((existingPath) =>
        candidates.some((candidate) => existingPath.endsWith(`/${candidate}`) || existingPath === candidate)
    );
}

export function buildDependencyGraph(files) {
    const filePathSet = new Set(files.map((file) => file.file_path));
    const graph = {};

    for (const file of files) {
        const language = file.language;
        const deps = new Set();

        if (language === "python") {
            const imports = extractPythonImports(file.content);

            for (const item of imports) {
                if (item.startsWith(".")) {
                    const dotDepth = item.match(/^\.+/)[0].length;
                    const moduleRef = item.slice(dotDepth);
                    const candidates = resolvePythonRelative(file.file_path, moduleRef, dotDepth);
                    candidates.forEach((candidate) => {
                        if (filePathSet.has(candidate)) {
                            deps.add(candidate);
                        }
                    });
                    continue;
                }

                resolveAbsolute(item, filePathSet, PY_EXTENSIONS).forEach((resolved) => deps.add(resolved));
            }
        } else if (language === "javascript" || language === "typescript") {
            const imports = extractJsImports(file.content);

            for (const item of imports) {
                if (item.startsWith(".")) {
                    const candidates = resolveRelative(file.file_path, item, JS_EXTENSIONS);
                    candidates.forEach((candidate) => {
                        if (filePathSet.has(candidate)) {
                            deps.add(candidate);
                        }
                    });
                    continue;
                }

                resolveAbsolute(item, filePathSet, JS_EXTENSIONS).forEach((resolved) => deps.add(resolved));
            }
        }

        graph[file.file_path] = [...deps];
    }

    return graph;
}

export function collectDependencyPaths(graph, rootPath, maxDepth = 2) {
    const visited = new Set([rootPath]);
    const queue = [{ path: rootPath, depth: 0 }];

    while (queue.length > 0) {
        const current = queue.shift();
        const nextItems = graph[current.path] || [];

        if (current.depth >= maxDepth) {
            continue;
        }

        for (const dep of nextItems) {
            if (!visited.has(dep)) {
                visited.add(dep);
                queue.push({ path: dep, depth: current.depth + 1 });
            }
        }
    }

    return [...visited];
}
