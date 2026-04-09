const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:4000/api";

function createTimeoutSignal(timeoutMs) {
    if (!timeoutMs || timeoutMs <= 0) {
        return { signal: undefined, cancel: () => { } };
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    return {
        signal: controller.signal,
        cancel: () => clearTimeout(timeoutId)
    };
}

async function request(path, options = {}) {
    const { timeoutMs, ...fetchOptions } = options;
    const timeout = createTimeoutSignal(timeoutMs);

    let response;
    try {
        response = await fetch(`${API_BASE}${path}`, {
            ...fetchOptions,
            signal: timeout.signal,
            headers: {
                ...(fetchOptions.headers || {})
            }
        });
    } catch (error) {
        if (error?.name === "AbortError") {
            throw new Error("Request timed out. Please try again with a smaller project or faster embedding model.");
        }
        throw error;
    } finally {
        timeout.cancel();
    }

    const isJson = response.headers.get("content-type")?.includes("application/json");
    const payload = isJson ? await response.json() : await response.text();

    if (!response.ok) {
        const message = typeof payload === "string" ? payload : payload?.message || payload?.error;
        throw new Error(message || `Request failed with status ${response.status}`);
    }

    return payload;
}

export async function uploadProjectZip(file) {
    const formData = new FormData();
    formData.append("projectZip", file);

    return request("/upload", {
        method: "POST",
        body: formData,
        timeoutMs: 8 * 60 * 1000
    });
}

export async function uploadSingleCodeFile(file) {
    const formData = new FormData();
    formData.append("codeFile", file);

    return request("/upload-file", {
        method: "POST",
        body: formData,
        timeoutMs: 5 * 60 * 1000
    });
}

export async function removeUploadedCodeFile(filePath) {
    const encoded = encodeURIComponent(filePath);
    return request(`/upload-file?path=${encoded}`, {
        method: "DELETE",
        timeoutMs: 2 * 60 * 1000
    });
}

export async function getUploadFileModeStatus() {
    return request("/upload-files");
}

export async function removeUploadedFolder() {
    return request("/upload-folder", {
        method: "DELETE",
        timeoutMs: 2 * 60 * 1000
    });
}

export async function removeAllUploadedFiles() {
    return request("/upload-files", {
        method: "DELETE",
        timeoutMs: 2 * 60 * 1000
    });
}

export async function getFileTree() {
    return request("/files");
}

export async function getFileContent(filePath) {
    const encoded = encodeURIComponent(filePath);
    return request(`/file?path=${encoded}`);
}

export async function queryCodebase(question, topK = 8) {
    return request("/query", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ question, topK })
    });
}

export async function explainCurrentFile(filePath) {
    return request("/explain-file", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ filePath })
    });
}
