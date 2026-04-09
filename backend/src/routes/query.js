import express from "express";

import { answerQuestion, explainFile } from "../services/ragPipeline.js";

const router = express.Router();

router.post("/query", async (req, res, next) => {
    const question = String(req.body?.question || "").trim();
    const topK = Number(req.body?.topK || 8);

    if (!question) {
        res.status(400).json({ error: "Missing required field: question" });
        return;
    }

    try {
        const result = await answerQuestion(question, topK);
        res.json(result);
    } catch (error) {
        next(error);
    }
});

router.post("/explain-file", async (req, res, next) => {
    const filePath = String(req.body?.filePath || "").replace(/\\/g, "/").trim();

    if (!filePath) {
        res.status(400).json({ error: "Missing required field: filePath" });
        return;
    }

    try {
        const result = await explainFile(filePath);
        res.json(result);
    } catch (error) {
        next(error);
    }
});

export default router;
