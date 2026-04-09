import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const currentFilePath = fileURLToPath(import.meta.url);
const backendRoot = path.resolve(path.dirname(currentFilePath), "..");
const workspaceRoot = path.resolve(backendRoot, "..");

// Load backend-local env first, then root env as fallback for shared variables.
dotenv.config({ path: path.join(backendRoot, ".env") });
dotenv.config({ path: path.join(workspaceRoot, ".env") });

const [{ default: uploadRouter }, { default: filesRouter }, { default: queryRouter }] = await Promise.all([
    import("./routes/upload.js"),
    import("./routes/files.js"),
    import("./routes/query.js")
]);

const app = express();
const port = Number(process.env.PORT || 4000);

app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));

app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "rag-vscode-platform-backend" });
});

app.use("/api", uploadRouter);
app.use("/api", filesRouter);
app.use("/api", queryRouter);

app.use("/workspace", express.static(path.resolve("workspace")));

app.use((err, _req, res, _next) => {
    // eslint-disable-next-line no-console
    console.error(err);
    res.status(500).json({
        error: "Internal server error",
        message: err?.message || "Unknown error"
    });
});

app.listen(port, () => {
    // eslint-disable-next-line no-console
    console.log(`Backend running at http://localhost:${port}`);
});
