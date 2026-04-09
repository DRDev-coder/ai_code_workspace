"use client";

import { AnimatePresence, motion } from "framer-motion";
import { MessageSquare, Plus, SendHorizonal, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import CitationBadge from "./CitationBadge";

function Message({ message, onCitationClick }) {
    const sourceItems = message.sources || [];

    return (
        <div className={`w-full flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[92%] message-bubble ${message.role === "user" ? "message-user" : "message-ai"}`}>
                <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                        code(props) {
                            const { children } = props;
                            return <code className="rounded-md bg-slate-800 px-1 py-0.5 text-emerald-200">{children}</code>;
                        },
                        pre(props) {
                            return <pre className="subtle-scroll overflow-auto rounded-xl bg-slate-950/80 p-3">{props.children}</pre>;
                        }
                    }}
                >
                    {message.content}
                </ReactMarkdown>

                {sourceItems.length > 0 && (
                    <div className="mt-3">
                        <p className="mb-1 text-[11px] uppercase tracking-[0.14em] text-slate-400">Sources</p>
                        <div className="flex flex-wrap gap-1.5">
                            {sourceItems.map((source) => (
                                <CitationBadge
                                    key={`${source.file_path}-${source.start_line}-${source.end_line}`}
                                    source={source}
                                    onClick={onCitationClick}
                                />
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

export default function ChatPanel({
    messages,
    conversations,
    activeConversationId,
    isLoading,
    onSend,
    onCitationClick,
    onStartNewConversation,
    onDeleteCurrentConversation,
    onSwitchConversation
}) {
    const [draft, setDraft] = useState("");

    const canSend = useMemo(() => draft.trim().length > 0 && !isLoading, [draft, isLoading]);

    const send = () => {
        const text = draft.trim();
        if (!text || isLoading) {
            return;
        }
        onSend(text);
        setDraft("");
    };

    return (
        <div className="h-full panel-surface flex flex-col">
            <div className="border-b border-slate-700/60 px-4 py-2">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold">AI Chat</h2>
                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-400/40 bg-indigo-500/20 px-2 py-1 text-xs text-indigo-100 hover:bg-indigo-500/30"
                            onClick={onStartNewConversation}
                            title="Start new conversation"
                        >
                            <Plus size={12} /> New
                        </button>
                        <button
                            type="button"
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2 py-1 text-xs text-rose-100 hover:bg-rose-500/30"
                            onClick={onDeleteCurrentConversation}
                            title="Delete this chat history"
                        >
                            <Trash2 size={12} /> Delete
                        </button>
                    </div>
                </div>

                <div className="mt-2 flex gap-1.5 overflow-x-auto subtle-scroll pb-1">
                    {conversations.map((conv) => {
                        const isActive = conv.id === activeConversationId;
                        return (
                            <button
                                key={conv.id}
                                type="button"
                                onClick={() => onSwitchConversation(conv.id)}
                                className={`inline-flex max-w-[180px] items-center gap-1 rounded-lg border px-2 py-1 text-xs transition ${isActive
                                        ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-100"
                                        : "border-slate-600/60 bg-slate-800/60 text-slate-300 hover:bg-slate-700/60"
                                    }`}
                                title={conv.title}
                            >
                                <MessageSquare size={12} />
                                <span className="truncate">{conv.title}</span>
                            </button>
                        );
                    })}
                </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto subtle-scroll p-3 space-y-3">
                {messages.map((message) => (
                    <Message key={message.id} message={message} onCitationClick={onCitationClick} />
                ))}

                <AnimatePresence>
                    {isLoading && (
                        <motion.div
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0 }}
                            className="w-full flex justify-start"
                        >
                            <div className="message-bubble message-ai inline-flex items-center gap-1 text-slate-300">
                                <span className="h-2 w-2 rounded-full bg-emerald-300 animate-pulse" />
                                <span className="h-2 w-2 rounded-full bg-emerald-300 animate-pulse [animation-delay:120ms]" />
                                <span className="h-2 w-2 rounded-full bg-emerald-300 animate-pulse [animation-delay:240ms]" />
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            <div className="border-t border-slate-700/60 p-3">
                <textarea
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                            event.preventDefault();
                            send();
                        }
                    }}
                    placeholder="Ask about the codebase..."
                    rows={3}
                    className="w-full resize-none rounded-xl border border-slate-600 bg-slate-900/80 px-3 py-2 text-sm outline-none transition focus:border-emerald-500"
                />

                <div className="mt-2 flex items-center justify-between text-xs text-slate-400">
                    <span>Ctrl + Enter to send</span>
                    <button
                        type="button"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1.5 text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-50"
                        onClick={send}
                        disabled={!canSend}
                    >
                        <SendHorizonal size={14} /> Send
                    </button>
                </div>
            </div>
        </div>
    );
}
