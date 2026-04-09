import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

function createMessage(role, content, sources = []) {
    return {
        id: `${role}-${Date.now()}-${Math.random()}`,
        role,
        content,
        sources
    };
}

function createWelcomeMessage() {
    return createMessage(
        "assistant",
        "Upload a project zip or individual files to start exploring. I will answer from indexed chunks and include citation sources.",
        []
    );
}

function createConversation(title = "New Conversation") {
    const now = Date.now();
    return {
        id: `conv-${now}-${Math.random()}`,
        title,
        createdAt: now,
        updatedAt: now,
        messages: [createWelcomeMessage()]
    };
}

function getActiveConversation(state) {
    return state.conversations.find((item) => item.id === state.activeConversationId) || state.conversations[0] || null;
}

function updateActiveConversation(state, updater) {
    const active = getActiveConversation(state);
    if (!active) {
        const fallback = createConversation();
        const updated = updater(fallback);
        return {
            conversations: [updated],
            activeConversationId: updated.id,
            chatMessages: updated.messages
        };
    }

    const nextActive = updater(active);
    const conversations = state.conversations.map((item) => (item.id === active.id ? nextActive : item));
    return {
        conversations,
        activeConversationId: nextActive.id,
        chatMessages: nextActive.messages
    };
}

const initialConversation = createConversation("Conversation 1");

export const useAppStore = create(
    persist(
        (set, get) => ({
            projectName: "No Project Loaded",
            fileTree: null,
            openTabs: [],
            filesByPath: {},
            activeFilePath: "",
            citationFocus: null,
            uploadMode: null,
            uploadedFiles: [],
            isUploading: false,
            isAsking: false,
            sidebarCollapsed: false,

            conversations: [initialConversation],
            activeConversationId: initialConversation.id,
            chatMessages: initialConversation.messages,

            setProject(payload, options = {}) {
                const announce = options.announce !== false;

                set((state) => {
                    const projectUpdates = {
                        projectName: payload.projectName || "Uploaded Project",
                        fileTree: payload.fileTree || null,
                        openTabs: [],
                        filesByPath: {},
                        activeFilePath: "",
                        citationFocus: null,
                        uploadMode: payload.uploadMode || "zip",
                        uploadedFiles: payload.uploadedFiles || []
                    };

                    if (!announce) {
                        return projectUpdates;
                    }

                    const update = updateActiveConversation(state, (active) => ({
                        ...active,
                        updatedAt: Date.now(),
                        messages: [
                            ...active.messages,
                            createMessage(
                                "assistant",
                                "Project indexed. Ask a codebase question or open a file to explain.",
                                []
                            )
                        ]
                    }));

                    return {
                        ...projectUpdates,
                        ...update
                    };
                });
            },

            clearProjectView(message = "No files indexed right now.") {
                set((state) => {
                    const update = updateActiveConversation(state, (active) => ({
                        ...active,
                        updatedAt: Date.now(),
                        messages: [...active.messages, createMessage("assistant", message, [])]
                    }));

                    return {
                        projectName: "No Project Loaded",
                        fileTree: null,
                        openTabs: [],
                        filesByPath: {},
                        activeFilePath: "",
                        citationFocus: null,
                        uploadMode: null,
                        uploadedFiles: [],
                        ...update
                    };
                });
            },

            setUploading(value) {
                set({ isUploading: value });
            },

            setAsking(value) {
                set({ isAsking: value });
            },

            setSidebarCollapsed(value) {
                set({ sidebarCollapsed: value });
            },

            openFile(payload) {
                const existingTabs = get().openTabs;
                const alreadyOpen = existingTabs.some((tab) => tab.path === payload.file_path);

                set((state) => ({
                    filesByPath: {
                        ...state.filesByPath,
                        [payload.file_path]: payload
                    },
                    openTabs: alreadyOpen
                        ? state.openTabs
                        : [
                            ...state.openTabs,
                            {
                                path: payload.file_path,
                                name: payload.file_name,
                                language: payload.language
                            }
                        ],
                    activeFilePath: payload.file_path
                }));
            },

            setActiveFile(path) {
                set({ activeFilePath: path });
            },

            closeTab(path) {
                set((state) => {
                    const tabs = state.openTabs.filter((tab) => tab.path !== path);
                    const active = state.activeFilePath === path ? tabs[tabs.length - 1]?.path || "" : state.activeFilePath;
                    return {
                        openTabs: tabs,
                        activeFilePath: active
                    };
                });
            },

            focusCitation(payload) {
                set({
                    citationFocus: payload,
                    activeFilePath: payload.file_path
                });
            },

            startNewConversation() {
                set((state) => {
                    const conv = createConversation(`Conversation ${state.conversations.length + 1}`);
                    return {
                        conversations: [conv, ...state.conversations],
                        activeConversationId: conv.id,
                        chatMessages: conv.messages
                    };
                });
            },

            switchConversation(conversationId) {
                set((state) => {
                    const active = state.conversations.find((item) => item.id === conversationId);
                    if (!active) {
                        return {};
                    }

                    return {
                        activeConversationId: active.id,
                        chatMessages: active.messages
                    };
                });
            },

            deleteCurrentConversation() {
                set((state) => {
                    const remaining = state.conversations.filter((item) => item.id !== state.activeConversationId);

                    if (remaining.length === 0) {
                        const conv = createConversation("Conversation 1");
                        return {
                            conversations: [conv],
                            activeConversationId: conv.id,
                            chatMessages: conv.messages
                        };
                    }

                    return {
                        conversations: remaining,
                        activeConversationId: remaining[0].id,
                        chatMessages: remaining[0].messages
                    };
                });
            },

            pushUserMessage(content) {
                set((state) => {
                    const update = updateActiveConversation(state, (active) => {
                        const messages = [...active.messages, createMessage("user", content, [])];
                        const hasRealTitle = active.title && !active.title.startsWith("Conversation ");
                        const title = hasRealTitle
                            ? active.title
                            : content.trim().slice(0, 48) || active.title;

                        return {
                            ...active,
                            title,
                            updatedAt: Date.now(),
                            messages
                        };
                    });

                    return update;
                });
            },

            pushAssistantMessage(content, sources = []) {
                set((state) => {
                    const update = updateActiveConversation(state, (active) => ({
                        ...active,
                        updatedAt: Date.now(),
                        messages: [...active.messages, createMessage("assistant", content, sources)]
                    }));

                    return update;
                });
            }
        }),
        {
            name: "rag-studio-chat-store",
            storage: createJSONStorage(() => localStorage),
            partialize: (state) => ({
                conversations: state.conversations,
                activeConversationId: state.activeConversationId,
                chatMessages: state.chatMessages,
                sidebarCollapsed: state.sidebarCollapsed
            })
        }
    )
);
