"use client";

import { Panel, PanelGroup, PanelResizeHandle } from "react-resizable-panels";
import { useEffect, useRef } from "react";

import ChatPanel from "@/components/ChatPanel";
import CodeEditorPanel from "@/components/CodeEditorPanel";
import CommandPalette from "@/components/CommandPalette";
import FileExplorer from "@/components/FileExplorer";
import Header from "@/components/Header";
import {
    explainCurrentFile,
    getFileTree,
    getFileContent,
    queryCodebase,
    removeAllUploadedFiles,
    removeUploadedFolder,
    removeUploadedCodeFile,
    uploadProjectZip,
    uploadSingleCodeFile
} from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";

export default function HomePage() {
    const {
        projectName,
        fileTree,
        openTabs,
        filesByPath,
        activeFilePath,
        citationFocus,
        uploadMode,
        uploadedFiles,
        isUploading,
        isAsking,
        sidebarCollapsed,
        conversations,
        activeConversationId,
        chatMessages,
        setProject,
        clearProjectView,
        setUploading,
        setAsking,
        setSidebarCollapsed,
        openFile,
        setActiveFile,
        closeTab,
        focusCitation,
        startNewConversation,
        switchConversation,
        deleteCurrentConversation,
        pushUserMessage,
        pushAssistantMessage
    } = useAppStore();

    const didRestoreProjectRef = useRef(false);

    useEffect(() => {
        if (didRestoreProjectRef.current) {
            return;
        }

        didRestoreProjectRef.current = true;

        const restore = async () => {
            try {
                const payload = await getFileTree();
                setProject(payload, { announce: false });
            } catch (error) {
                if (!String(error?.message || "").toLowerCase().includes("no project indexed")) {
                    pushAssistantMessage(`Restore failed: ${error.message}`);
                }
            }
        };

        restore();
    }, [setProject, pushAssistantMessage]);

    const activeFile = activeFilePath ? filesByPath[activeFilePath] : null;

    const handleUpload = async (file) => {
        try {
            setUploading(true);
            const payload = await uploadProjectZip(file);
            setProject(payload);
        } catch (error) {
            pushAssistantMessage(`Upload failed: ${error.message}`);
        } finally {
            setUploading(false);
        }
    };

    const handleUploadFile = async (file) => {
        try {
            setUploading(true);
            const payload = await uploadSingleCodeFile(file);
            setProject(payload);
        } catch (error) {
            pushAssistantMessage(`File upload failed: ${error.message}`);
        } finally {
            setUploading(false);
        }
    };

    const handleRemoveUploadedFile = async (filePath) => {
        try {
            setUploading(true);
            const payload = await removeUploadedCodeFile(filePath);

            if (payload.empty) {
                clearProjectView("All uploaded files were removed. You can upload a folder zip now.");
                return;
            }

            setProject(payload);
        } catch (error) {
            pushAssistantMessage(`Remove file failed: ${error.message}`);
        } finally {
            setUploading(false);
        }
    };

    const handleRemoveUploadedFolder = async () => {
        try {
            setUploading(true);
            const payload = await removeUploadedFolder();
            clearProjectView(payload.message || "Uploaded folder removed.");
        } catch (error) {
            pushAssistantMessage(`Remove folder failed: ${error.message}`);
        } finally {
            setUploading(false);
        }
    };

    const handleRemoveAllUploadedFiles = async () => {
        try {
            setUploading(true);
            const payload = await removeAllUploadedFiles();
            clearProjectView(payload.message || "All uploaded files were removed.");
        } catch (error) {
            pushAssistantMessage(`Remove all files failed: ${error.message}`);
        } finally {
            setUploading(false);
        }
    };

    const handleOpenFile = async (filePath) => {
        if (filesByPath[filePath]) {
            setActiveFile(filePath);
            return;
        }

        try {
            const filePayload = await getFileContent(filePath);
            openFile(filePayload);
        } catch (error) {
            pushAssistantMessage(`Could not open file: ${error.message}`);
        }
    };

    const handleAsk = async (question) => {
        try {
            pushUserMessage(question);
            setAsking(true);
            const payload = await queryCodebase(question, 8);
            pushAssistantMessage(payload.answer, payload.sources || []);
        } catch (error) {
            pushAssistantMessage(`Query failed: ${error.message}`);
        } finally {
            setAsking(false);
        }
    };

    const handleExplainFile = async (filePath) => {
        try {
            setAsking(true);
            const payload = await explainCurrentFile(filePath);
            pushAssistantMessage(payload.answer, payload.sources || []);
        } catch (error) {
            pushAssistantMessage(`Explain file failed: ${error.message}`);
        } finally {
            setAsking(false);
        }
    };

    const handleCitationClick = async (source) => {
        await handleOpenFile(source.file_path);
        focusCitation(source);
    };

    return (
        <main className="shell">
            <Header
                projectName={projectName}
                onUpload={handleUpload}
                onUploadFile={handleUploadFile}
                onRemoveUploadedFile={handleRemoveUploadedFile}
                onRemoveUploadedFolder={handleRemoveUploadedFolder}
                onRemoveAllUploadedFiles={handleRemoveAllUploadedFiles}
                uploadedFiles={uploadedFiles}
                uploadMode={uploadMode}
                sidebarCollapsed={sidebarCollapsed}
                onToggleSidebar={() => setSidebarCollapsed(!sidebarCollapsed)}
                isUploading={isUploading}
            />

            <section className="h-full min-h-0 p-3">
                <PanelGroup direction="horizontal" className="h-full min-h-0">
                    {!sidebarCollapsed && (
                        <>
                            <Panel defaultSize={20} minSize={14} maxSize={28}>
                                <div className="h-full panel-surface overflow-hidden">
                                    <FileExplorer
                                        fileTree={fileTree}
                                        activeFilePath={activeFilePath}
                                        onOpenFile={handleOpenFile}
                                    />
                                </div>
                            </Panel>
                            <PanelResizeHandle className="resize-handle" />
                        </>
                    )}

                    <Panel defaultSize={sidebarCollapsed ? 68 : 48} minSize={35}>
                        <CodeEditorPanel
                            activeFile={activeFile}
                            openTabs={openTabs}
                            activeFilePath={activeFilePath}
                            citationFocus={citationFocus}
                            onTabChange={setActiveFile}
                            onCloseTab={closeTab}
                            onExplainFile={handleExplainFile}
                        />
                    </Panel>

                    <PanelResizeHandle className="resize-handle" />

                    <Panel defaultSize={32} minSize={24} maxSize={45}>
                        <ChatPanel
                            messages={chatMessages}
                            conversations={conversations}
                            activeConversationId={activeConversationId}
                            isLoading={isAsking}
                            onSend={handleAsk}
                            onCitationClick={handleCitationClick}
                            onStartNewConversation={startNewConversation}
                            onDeleteCurrentConversation={deleteCurrentConversation}
                            onSwitchConversation={switchConversation}
                        />
                    </Panel>
                </PanelGroup>
            </section>

            <CommandPalette fileTree={fileTree} onOpenFile={handleOpenFile} />
        </main>
    );
}
