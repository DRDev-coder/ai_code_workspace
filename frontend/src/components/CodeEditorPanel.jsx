"use client";

import Editor from "@monaco-editor/react";
import { Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";

function languageFromExt(filePath, fallback = "plaintext") {
    const ext = filePath.split(".").pop()?.toLowerCase();
    const map = {
        js: "javascript",
        jsx: "javascript",
        ts: "typescript",
        tsx: "typescript",
        py: "python",
        md: "markdown",
        json: "json",
        yml: "yaml",
        yaml: "yaml",
        css: "css",
        html: "html",
        sh: "shell",
        go: "go",
        rs: "rust",
        java: "java"
    };

    return map[ext] || fallback || "plaintext";
}

export default function CodeEditorPanel({
    activeFile,
    openTabs,
    activeFilePath,
    citationFocus,
    onTabChange,
    onCloseTab,
    onExplainFile
}) {
    const editorRef = useRef(null);
    const monacoRef = useRef(null);
    const decorationRef = useRef([]);

    const language = useMemo(() => {
        if (!activeFile) {
            return "plaintext";
        }
        return languageFromExt(activeFile.file_path, activeFile.language);
    }, [activeFile]);

    useEffect(() => {
        if (!editorRef.current || !monacoRef.current || !citationFocus || !activeFile) {
            return;
        }

        if (citationFocus.file_path !== activeFile.file_path) {
            return;
        }

        const editor = editorRef.current;
        const monaco = monacoRef.current;

        editor.revealLineInCenter(citationFocus.start_line);

        decorationRef.current = editor.deltaDecorations(decorationRef.current, [
            {
                range: new monaco.Range(citationFocus.start_line, 1, citationFocus.end_line, 1),
                options: {
                    isWholeLine: true,
                    className: "citation-highlight-line",
                    linesDecorationsClassName: "citation-highlight-gutter"
                }
            }
        ]);
    }, [citationFocus, activeFile]);

    const handleMount = (editor, monaco) => {
        editorRef.current = editor;
        monacoRef.current = monaco;

        monaco.editor.defineTheme("studio-dark", {
            base: "vs-dark",
            inherit: true,
            rules: [
                { token: "comment", foreground: "7c8aa5" },
                { token: "keyword", foreground: "7dd3fc" },
                { token: "string", foreground: "86efac" },
                { token: "number", foreground: "c4b5fd" }
            ],
            colors: {
                "editor.background": "#0b1220",
                "editor.lineHighlightBackground": "#1e293b55",
                "editorLineNumber.foreground": "#64748b",
                "editorLineNumber.activeForeground": "#cbd5e1"
            }
        });
    };

    if (!activeFile) {
        return (
            <div className="h-full panel-surface p-6 flex items-center justify-center text-slate-400">
                <div className="max-w-md text-center">
                    <h3 className="text-lg font-semibold text-slate-200">No file selected</h3>
                    <p className="mt-2 text-sm">Open a file from the explorer to preview source and run explain-file with citations.</p>
                </div>
            </div>
        );
    }

    return (
        <div className="h-full panel-surface overflow-hidden flex flex-col">
            <div className="border-b border-slate-700/60 px-2 pt-2">
                <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex gap-2 overflow-x-auto subtle-scroll pb-1">
                        {openTabs.map((tab) => (
                            <button
                                type="button"
                                key={tab.path}
                                className={`code-tab ${tab.path === activeFilePath ? "active" : ""}`}
                                onClick={() => onTabChange(tab.path)}
                                title={tab.path}
                            >
                                <span className="truncate">{tab.name}</span>
                                <span
                                    className="rounded-md p-0.5 hover:bg-slate-700/70"
                                    onClick={(event) => {
                                        event.stopPropagation();
                                        onCloseTab(tab.path);
                                    }}
                                    role="button"
                                    tabIndex={0}
                                >
                                    <X size={13} />
                                </span>
                            </button>
                        ))}
                    </div>

                    <button
                        type="button"
                        onClick={() => onExplainFile(activeFile.file_path)}
                        className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/20 px-3 py-1.5 text-xs font-semibold text-indigo-100 hover:bg-indigo-500/30 transition"
                    >
                        <Sparkles size={14} />
                        Explain this file
                    </button>
                </div>
            </div>

            <div className="flex-1 min-h-0">
                <Editor
                    height="100%"
                    language={language}
                    value={activeFile.content}
                    onMount={handleMount}
                    theme="studio-dark"
                    options={{
                        readOnly: true,
                        minimap: { enabled: true },
                        fontSize: 13,
                        lineNumbers: "on",
                        smoothScrolling: true,
                        scrollBeyondLastLine: false,
                        overviewRulerBorder: false,
                        padding: { top: 12 },
                        wordWrap: "off"
                    }}
                />
            </div>
        </div>
    );
}
