"use client";

import { Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

function flattenFiles(node, output = []) {
    if (!node) {
        return output;
    }

    if (node.type === "file") {
        output.push({
            path: node.path,
            name: node.name
        });
        return output;
    }

    (node.children || []).forEach((child) => flattenFiles(child, output));
    return output;
}

export default function CommandPalette({ fileTree, onOpenFile }) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");

    const allFiles = useMemo(() => flattenFiles(fileTree, []), [fileTree]);
    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) {
            return allFiles.slice(0, 20);
        }
        return allFiles.filter((item) => item.path.toLowerCase().includes(q)).slice(0, 20);
    }, [allFiles, query]);

    useEffect(() => {
        const handler = (event) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p") {
                event.preventDefault();
                setOpen((value) => !value);
            }

            if (event.key === "Escape") {
                setOpen(false);
            }
        };

        window.addEventListener("keydown", handler);
        return () => window.removeEventListener("keydown", handler);
    }, []);

    if (!open) {
        return null;
    }

    return (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm p-4">
            <div className="mx-auto mt-20 w-full max-w-2xl rounded-2xl border border-slate-600 bg-slate-900 shadow-2xl">
                <div className="flex items-center gap-2 border-b border-slate-700 px-3 py-2">
                    <Search size={16} className="text-slate-400" />
                    <input
                        autoFocus
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Search files"
                        className="w-full bg-transparent text-sm outline-none"
                    />
                </div>

                <div className="max-h-80 overflow-y-auto subtle-scroll p-2">
                    {filtered.map((item) => (
                        <button
                            key={item.path}
                            type="button"
                            className="w-full rounded-lg px-2 py-1.5 text-left text-sm text-slate-200 hover:bg-slate-700/50"
                            onClick={() => {
                                onOpenFile(item.path);
                                setOpen(false);
                                setQuery("");
                            }}
                        >
                            {item.path}
                        </button>
                    ))}

                    {filtered.length === 0 && <p className="px-2 py-4 text-sm text-slate-400">No matches found.</p>}
                </div>
            </div>
        </div>
    );
}
