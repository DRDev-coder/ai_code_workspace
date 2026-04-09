import fs from "fs/promises";
import path from "path";
import { createReadStream } from "fs";
import express from "express";
import multer from "multer";
import unzipper from "unzipper";

import { parseProjectDirectory } from "../services/fileParser.js";
import { indexProject } from "../services/ragPipeline.js";
import { clearProject, getProject } from "../state.js";

const router = express.Router();

const uploadsDir = path.resolve("uploads");
const workspaceDir = path.resolve("workspace");
const fileModeWorkspaceDir = path.join(workspaceDir, "__uploaded_files__");

await fs.mkdir(uploadsDir, { recursive: true });
await fs.mkdir(workspaceDir, { recursive: true });
await fs.mkdir(fileModeWorkspaceDir, { recursive: true });

const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
        cb(null, uploadsDir);
    },
    filename: (_req, file, cb) => {
        const safeName = file.originalname.replace(/[^a-zA-Z0-9_.-]/g, "_");
        cb(null, `${Date.now()}-${safeName}`);
    }
});

const upload = multer({
    storage,
    limits: {
        fileSize: 300 * 1024 * 1024
    },
    fileFilter: (_req, file, cb) => {
        const isZip = file.mimetype === "application/zip" || file.originalname.toLowerCase().endsWith(".zip");
        if (!isZip) {
            cb(new Error("Only zip files are supported"));
            return;
        }
        cb(null, true);
    }
});

const codeFileUpload = multer({
    storage,
    limits: {
        fileSize: 50 * 1024 * 1024
    }
});

async function extractZip(zipPath, destination) {
    await fs.mkdir(destination, { recursive: true });
    await createReadStream(zipPath).pipe(unzipper.Extract({ path: destination })).promise();
}

async function resolveProjectRoot(extractedRoot) {
    const entries = await fs.readdir(extractedRoot, { withFileTypes: true });
    const nonSystem = entries.filter((entry) => !entry.name.startsWith(".__") && entry.name !== "__MACOSX");

    if (nonSystem.length === 1 && nonSystem[0].isDirectory()) {
        return path.join(extractedRoot, nonSystem[0].name);
    }

    return extractedRoot;
}

router.post("/upload", upload.single("projectZip"), async (req, res, next) => {
    const activeProject = getProject();
    if (activeProject?.uploadMode === "files" && (activeProject?.uploadedFiles?.length || 0) > 0) {
        res.status(409).json({
            error:
                "File upload mode is active. Remove all uploaded files first before using folder zip upload."
        });
        return;
    }

    if (!req.file) {
        res.status(400).json({ error: "Missing zip file. Use field name 'projectZip'." });
        return;
    }

    const uploadedZipPath = req.file.path;
    const destination = path.join(workspaceDir, `${Date.now()}-${path.parse(req.file.originalname).name}`);

    try {
        await extractZip(uploadedZipPath, destination);
        const projectRoot = await resolveProjectRoot(destination);

        const parsed = await parseProjectDirectory(projectRoot);
        const stats = await indexProject(parsed, {
            uploadMode: "zip",
            uploadedFiles: [],
            projectSourceRoot: destination
        });

        res.json({
            message: "Project uploaded and indexed successfully",
            projectName: stats.projectName,
            fileCount: stats.fileCount,
            chunkCount: stats.chunkCount,
            fileTree: parsed.fileTree,
            uploadMode: "zip",
            uploadedFiles: []
        });
    } catch (error) {
        next(error);
    } finally {
        await fs.unlink(uploadedZipPath).catch(() => { });
    }
});

function sanitizeUploadName(fileName) {
    return fileName.replace(/[^a-zA-Z0-9_.-]/g, "_");
}

function toPosixPath(value) {
    return String(value || "").replace(/\\/g, "/");
}

function isSafeRelativePath(relPath) {
    const normalized = path.posix.normalize(toPosixPath(relPath));
    return normalized && !normalized.startsWith("../") && !path.posix.isAbsolute(normalized);
}

function isWorkspaceChild(absPath) {
    const normalizedWorkspace = path.resolve(workspaceDir);
    const normalizedTarget = path.resolve(absPath);
    return normalizedTarget.startsWith(normalizedWorkspace);
}

async function parseAndIndexFileModeProject() {
    const parsed = await parseProjectDirectory(fileModeWorkspaceDir);
    parsed.projectName = "Uploaded Files";

    const uploadedFiles = parsed.files
        .map((item) => item.file_path)
        .sort((a, b) => a.localeCompare(b));

    const stats = await indexProject(parsed, {
        uploadMode: "files",
        uploadedFiles,
        projectSourceRoot: fileModeWorkspaceDir
    });

    return {
        stats,
        parsed,
        uploadedFiles
    };
}

router.post("/upload-file", codeFileUpload.single("codeFile"), async (req, res, next) => {
    if (!req.file) {
        res.status(400).json({ error: "Missing file. Use field name 'codeFile'." });
        return;
    }

    const tempUploadedPath = req.file.path;
    const safeName = sanitizeUploadName(req.file.originalname || req.file.filename);
    const finalFileName = `${Date.now()}-${safeName}`;
    const destination = path.join(fileModeWorkspaceDir, finalFileName);

    try {
        await fs.mkdir(fileModeWorkspaceDir, { recursive: true });
        await fs.copyFile(tempUploadedPath, destination);

        const { stats, parsed, uploadedFiles } = await parseAndIndexFileModeProject();

        res.json({
            message: "File uploaded and indexed successfully",
            projectName: stats.projectName,
            fileCount: stats.fileCount,
            chunkCount: stats.chunkCount,
            fileTree: parsed.fileTree,
            uploadMode: "files",
            uploadedFiles
        });
    } catch (error) {
        next(error);
    } finally {
        await fs.unlink(tempUploadedPath).catch(() => { });
    }
});

router.get("/upload-files", (_req, res) => {
    const project = getProject();
    res.json({
        uploadMode: project?.uploadMode || null,
        uploadedFiles: project?.uploadedFiles || []
    });
});

router.delete("/upload-folder", async (_req, res, next) => {
    const project = getProject();

    if (!project) {
        res.status(404).json({ error: "No project is loaded." });
        return;
    }

    if (project.uploadMode !== "zip") {
        res.status(400).json({ error: "Folder removal is available only in folder zip mode." });
        return;
    }

    try {
        if (project.projectSourceRoot && isWorkspaceChild(project.projectSourceRoot)) {
            await fs.rm(project.projectSourceRoot, { recursive: true, force: true });
        }

        clearProject();

        res.json({
            message: "Uploaded folder removed successfully.",
            empty: true,
            uploadMode: null,
            uploadedFiles: []
        });
    } catch (error) {
        next(error);
    }
});

router.delete("/upload-files", async (_req, res, next) => {
    const project = getProject();

    if (!project) {
        res.status(404).json({ error: "No project is loaded." });
        return;
    }

    if (project.uploadMode !== "files") {
        res.status(400).json({ error: "Remove-all-files is available only in file upload mode." });
        return;
    }

    try {
        await fs.rm(fileModeWorkspaceDir, { recursive: true, force: true });
        await fs.mkdir(fileModeWorkspaceDir, { recursive: true });
        clearProject();

        res.json({
            message: "All uploaded files removed successfully.",
            empty: true,
            uploadMode: null,
            uploadedFiles: []
        });
    } catch (error) {
        next(error);
    }
});

router.delete("/upload-file", async (req, res, next) => {
    const requestedPath = String(req.query.path || "");
    if (!requestedPath) {
        res.status(400).json({ error: "Missing required query parameter: path" });
        return;
    }

    if (!isSafeRelativePath(requestedPath)) {
        res.status(400).json({ error: "Invalid file path" });
        return;
    }

    const project = getProject();
    if (project?.uploadMode !== "files") {
        res.status(400).json({ error: "Single-file mode is not active." });
        return;
    }

    const targetPath = path.join(fileModeWorkspaceDir, requestedPath);

    try {
        await fs.unlink(targetPath);
    } catch {
        res.status(404).json({ error: `Uploaded file not found: ${requestedPath}` });
        return;
    }

    try {
        const parsed = await parseProjectDirectory(fileModeWorkspaceDir);
        if (parsed.files.length === 0) {
            clearProject();
            res.json({
                message: "File removed. No uploaded files remain.",
                empty: true,
                uploadMode: null,
                uploadedFiles: []
            });
            return;
        }

        const { stats, uploadedFiles } = await parseAndIndexFileModeProject();

        res.json({
            message: "File removed and project re-indexed successfully",
            projectName: stats.projectName,
            fileCount: stats.fileCount,
            chunkCount: stats.chunkCount,
            fileTree: parsed.fileTree,
            uploadMode: "files",
            uploadedFiles,
            empty: false
        });
    } catch (error) {
        next(error);
    }
});

export default router;
