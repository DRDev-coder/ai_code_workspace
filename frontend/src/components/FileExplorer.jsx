"use client";

import { File, FileCode2, FileJson2, FileText, Folder, FolderOpen } from "lucide-react";
import { Tree } from "react-arborist";
import { useMemo } from "react";

function getIcon(data, isOpen) {
    if (data.type === "folder") {
        return isOpen ? <FolderOpen size={15} className="text-sky-300" /> : <Folder size={15} className="text-slate-300" />;
    }

    if (data.name.endsWith(".js") || data.name.endsWith(".ts") || data.name.endsWith(".jsx") || data.name.endsWith(".tsx")) {
        return <FileCode2 size={15} className="text-amber-300" />;
    }

    if (data.name.endsWith(".py")) {
        return <FileCode2 size={15} className="text-blue-300" />;
    }

    if (data.name.endsWith(".md")) {
        return <FileText size={15} className="text-slate-300" />;
    }

    if (data.name.endsWith(".json") || data.name.endsWith(".yml") || data.name.endsWith(".yaml")) {
        return <FileJson2 size={15} className="text-emerald-300" />;
    }

    return <File size={15} className="text-slate-400" />;
}

function NodeRenderer({ node, style, onOpenFile, activeFilePath }) {
    const isFile = node.data.type === "file";
    const isActive = isFile && activeFilePath === node.data.path;

    return (
        <div style={style} className="px-1">
            <button
                type="button"
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-sm transition ${isActive ? "bg-emerald-500/20 text-emerald-100" : "text-slate-200 hover:bg-slate-700/40"
                    }`}
                onClick={() => {
                    if (node.data.type === "folder") {
                        node.toggle();
                        return;
                    }
                    onOpenFile(node.data.path);
                }}
                title={node.data.path || node.data.name}
            >
                <span className="shrink-0">{getIcon(node.data, node.isOpen)}</span>
                <span className="truncate">{node.data.name}</span>
            </button>
        </div>
    );
}

export default function FileExplorer({ fileTree, activeFilePath, onOpenFile }) {
    const data = useMemo(() => fileTree?.children || [], [fileTree]);

    if (!fileTree) {
        return (
            <div className="h-full p-4 text-sm text-slate-400">
                <p>No files yet.</p>
                <p className="mt-1">Upload a zip file to render the explorer.</p>
            </div>
        );
    }

    return (
        <div className="h-full p-2">
            <div className="mb-2 px-2">
                <p className="text-xs uppercase tracking-[0.16em] text-slate-400">Explorer</p>
            </div>
            <Tree
                data={data}
                openByDefault={false}
                rowHeight={32}
                padding={6}
                width="100%"
                height={1200}
                className="subtle-scroll"
            >
                {(props) => (
                    <NodeRenderer
                        {...props}
                        onOpenFile={onOpenFile}
                        activeFilePath={activeFilePath}
                    />
                )}
            </Tree>
        </div>
    );
}
