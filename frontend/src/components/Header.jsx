"use client";

import { FileUp, FolderX, PanelLeftClose, PanelLeftOpen, Trash2, Upload } from "lucide-react";
import { useRef } from "react";

export default function Header({
    projectName,
    onUpload,
    onUploadFile,
    onRemoveUploadedFile,
    uploadedFiles,
    uploadMode,
    sidebarCollapsed,
    onToggleSidebar,
    onRemoveUploadedFolder,
    onRemoveAllUploadedFiles,
    isUploading
}) {
    const zipInputRef = useRef(null);
    const singleFileInputRef = useRef(null);

    const isFileModeLocked = uploadMode === "files" && (uploadedFiles?.length || 0) > 0;

    const triggerZipUpload = () => {
        if (isFileModeLocked) {
            return;
        }
        zipInputRef.current?.click();
    };

    const triggerSingleFileUpload = () => {
        singleFileInputRef.current?.click();
    };

    const handleZipChange = async (event) => {
        const selected = event.target.files?.[0];
        if (!selected) {
            return;
        }

        await onUpload(selected);
        event.target.value = "";
    };

    const handleSingleFileChange = async (event) => {
        const selected = event.target.files?.[0];
        if (!selected) {
            return;
        }

        await onUploadFile(selected);
        event.target.value = "";
    };

    return (
        <header className="topbar">
            <div className="flex w-full flex-col gap-2">
                <div className="flex items-center justify-between gap-3 min-w-0">
                    <div className="flex items-center gap-3 min-w-0">
                        <button
                            type="button"
                            className="rounded-xl border border-slate-700 bg-slate-900/70 p-2 hover:border-emerald-500 transition"
                            onClick={onToggleSidebar}
                            title={sidebarCollapsed ? "Expand explorer" : "Collapse explorer"}
                        >
                            {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
                        </button>

                        <div className="min-w-0">
                            <p className="text-xs uppercase tracking-[0.18em] text-slate-400">RAG Code Intelligence Studio</p>
                            <h1 className="text-sm md:text-base font-semibold truncate">{projectName}</h1>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <span className="badge mobile-hidden">Ctrl + P</span>
                        <span className="badge mobile-hidden">Ctrl + Enter</span>

                        <input
                            ref={zipInputRef}
                            type="file"
                            className="hidden"
                            accept=".zip,application/zip"
                            onChange={handleZipChange}
                        />

                        <input
                            ref={singleFileInputRef}
                            type="file"
                            className="hidden"
                            onChange={handleSingleFileChange}
                        />

                        <button
                            type="button"
                            onClick={triggerZipUpload}
                            disabled={isUploading || isFileModeLocked}
                            className="inline-flex items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-3 py-2 text-sm font-medium text-emerald-100 hover:bg-emerald-500/30 transition disabled:opacity-60"
                            title={
                                isFileModeLocked
                                    ? "Remove all uploaded files to enable folder zip upload"
                                    : "Upload project zip"
                            }
                        >
                            <Upload size={15} />
                            {isUploading ? "Indexing..." : "Upload Folder (zip)"}
                        </button>

                        <button
                            type="button"
                            onClick={triggerSingleFileUpload}
                            disabled={isUploading}
                            className="inline-flex items-center gap-2 rounded-xl border border-indigo-400/40 bg-indigo-500/20 px-3 py-2 text-sm font-medium text-indigo-100 hover:bg-indigo-500/30 transition disabled:opacity-60"
                            title="Upload a single file and append to current file set"
                        >
                            <FileUp size={15} />
                            Upload File
                        </button>

                        {uploadMode === "zip" && (
                            <button
                                type="button"
                                onClick={onRemoveUploadedFolder}
                                disabled={isUploading}
                                className="inline-flex items-center gap-2 rounded-xl border border-rose-400/40 bg-rose-500/20 px-3 py-2 text-sm font-medium text-rose-100 hover:bg-rose-500/30 transition disabled:opacity-60"
                                title="Remove uploaded folder and clear indexed project"
                            >
                                <FolderX size={15} />
                                Remove Folder
                            </button>
                        )}
                    </div>
                </div>

                {isFileModeLocked && (
                    <div className="rounded-xl border border-slate-700/70 bg-slate-900/60 px-3 py-2">
                        <p className="text-xs text-slate-300 mb-1">
                            File mode active. Remove all files to unlock folder zip upload.
                        </p>
                        <button
                            type="button"
                            onClick={onRemoveAllUploadedFiles}
                            disabled={isUploading}
                            className="mb-2 inline-flex items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2 py-1 text-xs text-rose-100 hover:bg-rose-500/30 disabled:opacity-60"
                            title="Remove all uploaded files"
                        >
                            <Trash2 size={12} /> Remove All Files
                        </button>
                        <div className="flex flex-wrap gap-1.5">
                            {uploadedFiles.map((filePath) => (
                                <div
                                    key={filePath}
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-600/70 bg-slate-800/80 px-2 py-1 text-xs text-slate-200"
                                    title={filePath}
                                >
                                    <span className="max-w-[220px] truncate">{filePath}</span>
                                    <button
                                        type="button"
                                        onClick={() => onRemoveUploadedFile(filePath)}
                                        disabled={isUploading}
                                        className="rounded p-0.5 text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                                        title={`Remove ${filePath}`}
                                    >
                                        <Trash2 size={12} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </header>
    );
}
