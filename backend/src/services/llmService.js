import OpenAI from "openai";

const provider = (process.env.LLM_PROVIDER || "openai").toLowerCase();
const openaiModel = process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini";
const ollamaBaseUrl = process.env.OLLAMA_BASE_URL || "http://localhost:11434";
const ollamaModel = process.env.OLLAMA_CHAT_MODEL || "qwen2.5-coder:7b";

const openaiClient = process.env.OPENAI_API_KEY
    ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
    : null;

async function chatOpenAI(messages, temperature) {
    if (!openaiClient) {
        throw new Error("OPENAI_API_KEY is required when LLM_PROVIDER=openai");
    }

    const response = await openaiClient.chat.completions.create({
        model: openaiModel,
        messages,
        temperature
    });

    return response.choices?.[0]?.message?.content || "";
}

async function chatOllama(messages, temperature) {
    const response = await fetch(`${ollamaBaseUrl}/api/chat`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            model: ollamaModel,
            stream: false,
            options: {
                temperature
            },
            messages
        })
    });

    if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Ollama chat failed: ${detail}`);
    }

    const payload = await response.json();
    return payload?.message?.content || "";
}

export async function generateChatCompletion(messages, temperature = 0.1) {
    if (provider === "ollama") {
        return chatOllama(messages, temperature);
    }

    return chatOpenAI(messages, temperature);
}
