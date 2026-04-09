import express from "express";

import { getProject } from "../state.js";

const router = express.Router();

router.get("/files", (_req, res) => {
    const project = getProject();

    if (!project) {
        res.status(404).json({ error: "No project indexed yet" });
        return;
    }

    res.json({
        projectName: project.projectName,
        indexedAt: project.indexedAt,
        fileTree: project.fileTree,
        uploadMode: project.uploadMode || "zip",
        uploadedFiles: project.uploadedFiles || []
    });
});

router.get("/file", (req, res) => {
    const project = getProject();

    if (!project) {
        res.status(404).json({ error: "No project indexed yet" });
        return;
    }

    const requestedPath = String(req.query.path || "").replace(/\\/g, "/");
    if (!requestedPath) {
        res.status(400).json({ error: "Missing required query parameter: path" });
        return;
    }

    const file = project.files.find((item) => item.file_path === requestedPath);
    if (!file) {
        res.status(404).json({ error: `File not found: ${requestedPath}` });
        return;
    }

    res.json({
        file_path: file.file_path,
        file_name: file.file_name,
        file_type: file.file_type,
        language: file.language,
        total_lines: file.total_lines,
        content: file.content
    });
});

export default router;
