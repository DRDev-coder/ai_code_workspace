# AI Code Intelligence Platform — Implementation Plan

Build a full-stack VS Code-like code intelligence platform with citation-aware RAG.

## Architecture Overview

```mermaid
graph TB
    subgraph Frontend["Frontend (Next.js + Tailwind)"]
        FE[File Explorer] --> ME[Monaco Editor]
        ME --> CP[Chat Panel]
        UL[Upload Modal] --> FE
        CB[Citation Badges] --> ME
    end
    subgraph Backend["Backend (Express.js)"]
        API[REST API] --> FP[File Parser]
        API --> CH[Chunker]
        API --> DP[Dependency Parser]
        API --> RP[RAG Pipeline]
    end
    subgraph AI["AI / Vector Layer"]
        RP --> EMB[OpenAI Embeddings]
        EMB --> VDB[(ChromaDB)]
        RP --> LLM[OpenAI GPT-4]
    end
    Frontend -->|HTTP| Backend
```

## Project Structure

```
Rag_VSCODE/
├── backend/
│   ├── package.json
│   ├── server.js
│   ├── routes/
│   │   ├── upload.js        # POST /api/upload
│   │   ├── files.js         # GET /api/files, GET /api/file
│   │   └── query.js         # POST /api/query, POST /api/explain-file
│   ├── services/
│   │   ├── fileParser.js    # Recursive file traversal + metadata
│   │   ├── chunker.js       # Smart code chunking with line metadata
│   │   ├── embeddings.js    # OpenAI embedding generation
│   │   ├── vectorStore.js   # ChromaDB operations
│   │   ├── dependencyParser.js  # Import/require resolution
│   │   └── ragPipeline.js   # Full RAG orchestration
│   └── uploads/             # Extracted project files
├── frontend/
│   ├── package.json
│   ├── next.config.mjs
│   ├── tailwind.config.js
│   ├── postcss.config.mjs
│   ├── src/
│   │   ├── app/
│   │   │   ├── layout.js
│   │   │   ├── page.js
│   │   │   └── globals.css
│   │   ├── components/
│   │   │   ├── Header.jsx
│   │   │   ├── FileExplorer.jsx
│   │   │   ├── CodeEditor.jsx
│   │   │   ├── ChatPanel.jsx
│   │   │   ├── UploadModal.jsx
│   │   │   ├── CitationBadge.jsx
│   │   │   ├── FileIcon.jsx
│   │   │   └── ResizablePanel.jsx
│   │   ├── stores/
│   │   │   └── useAppStore.js   # Zustand state management
│   │   └── lib/
│   │       └── api.js           # API client
```

## Proposed Changes

### Backend — Express Server

#### [NEW] backend/package.json
Dependencies: express, cors, multer, unzipper, openai, chromadb, dotenv, uuid

#### [NEW] backend/server.js
Express server with CORS, JSON parsing, routes mounting, static file serving for uploads.

#### [NEW] backend/routes/upload.js
- `POST /api/upload` — Accept ZIP via multer, extract with unzipper, parse all files recursively, chunk them, generate embeddings, store in ChromaDB. Returns file tree.

#### [NEW] backend/routes/files.js
- `GET /api/files` — Return cached file tree JSON
- `GET /api/file?path=` — Return file content + metadata

#### [NEW] backend/routes/query.js
- `POST /api/query` — RAG query: embed question → retrieve top-k chunks → expand with dependency chunks → send to LLM with citation instructions → return structured answer
- `POST /api/explain-file` — Identify file + dependencies → retrieve all related chunks → prompt LLM for structured explanation

#### [NEW] backend/services/fileParser.js
- Recursively walks extracted directory
- Ignores: node_modules, .git, dist, __pycache__, .env, binary files
- Classifies files as code/doc/config
- Returns file tree structure + flat file list with metadata

#### [NEW] backend/services/chunker.js
- **Smart chunking**: Uses regex to detect function/class boundaries for Python, JS/TS, Java, C/C++
- **Fallback**: Fixed-size chunks of ~200 lines with 20-line overlap
- Each chunk stores: `{ content, file_path, start_line, end_line, language, chunk_id }`

#### [NEW] backend/services/embeddings.js
- Wraps OpenAI `text-embedding-3-small` API
- Batch embedding with rate limiting
- Fallback support for Ollama local embeddings

#### [NEW] backend/services/vectorStore.js
- ChromaDB client wrapper
- Create/delete collections per project
- Add documents with metadata
- Query with filters (file_path, language)

#### [NEW] backend/services/dependencyParser.js
- Parse Python imports: `import x`, `from x import y`
- Parse JS/TS imports: `import ... from`, `require(...)`
- Resolve relative paths to actual project file paths
- Build dependency graph (depth limited to 2)

#### [NEW] backend/services/ragPipeline.js
- Full RAG orchestration:
  1. Embed user query
  2. Retrieve top-10 chunks from ChromaDB
  3. Expand context with same-file chunks
  4. Expand with dependency file chunks (depth 2)
  5. Construct system prompt with strict citation rules
  6. Call OpenAI GPT-4 / GPT-4o-mini
  7. Parse response to extract citations
  8. Return structured response with sources

---

### Frontend — Next.js Application

#### [NEW] frontend/package.json
Dependencies: next, react, tailwindcss, @monaco-editor/react, zustand, react-icons, react-markdown, react-syntax-highlighter, framer-motion

#### [NEW] frontend/src/app/globals.css
- Full design system: dark theme colors, custom scrollbars, animations, glassmorphism effects
- Color palette: bg #0f172a, panels #111827/#1f2937, accent #6366f1/#22c55e
- Smooth transitions, hover effects, glow effects

#### [NEW] frontend/src/app/layout.js
- Root layout with Inter/JetBrains Mono fonts, meta tags, dark theme

#### [NEW] frontend/src/app/page.js
- Main 3-panel layout with resizable panels
- Orchestrates FileExplorer, CodeEditor, ChatPanel
- Handles upload state

#### [NEW] frontend/src/components/Header.jsx
- Sticky header with project name, upload button, theme toggle
- Glass effect background

#### [NEW] frontend/src/components/UploadModal.jsx
- Drag-and-drop ZIP upload with progress bar
- Animated modal with backdrop blur

#### [NEW] frontend/src/components/FileExplorer.jsx
- Recursive tree with expand/collapse animations
- File type icons (color-coded by extension)
- Hover highlights, active file indicator
- Search/filter functionality

#### [NEW] frontend/src/components/CodeEditor.jsx
- Monaco Editor with VS Code dark theme
- File tabs with close buttons, active tab highlight
- "Explain This File" button
- Line highlighting for citations
- JetBrains Mono font

#### [NEW] frontend/src/components/ChatPanel.jsx
- Chat bubbles (user right, AI left)
- Markdown rendering with syntax-highlighted code blocks
- Typing animation for AI responses
- Citation badges in responses
- Input with Ctrl+Enter send

#### [NEW] frontend/src/components/CitationBadge.jsx
- Pill-shaped clickable citation badges
- Shows file path + line range
- On click: opens file in editor, scrolls to line, highlights range

#### [NEW] frontend/src/components/ResizablePanel.jsx
- Draggable dividers between panels
- Smooth resize with min/max constraints

#### [NEW] frontend/src/stores/useAppStore.js
- Zustand store: file tree, open tabs, active file, chat messages, loading states, project info

#### [NEW] frontend/src/lib/api.js
- Axios/fetch wrapper for all backend API calls

---

## User Review Required

> [!IMPORTANT]
> **OpenAI API Key Required**: The backend needs an `OPENAI_API_KEY` environment variable. Do you have one available, or should I configure for Ollama (local) as fallback?

> [!IMPORTANT]
> **ChromaDB**: The plan uses ChromaDB's JavaScript client which runs an in-memory store by default. For persistence, a ChromaDB server would need to be running separately. Is the in-memory approach acceptable for now?

## Open Questions

1. **API Provider**: OpenAI (requires API key) or Ollama (free, local)? I'll code support for both with OpenAI as default.
2. **ChromaDB Mode**: In-memory (simpler setup) or persistent server? I'll default to in-memory with chromadb JS client.

## Verification Plan

### Automated Tests
- Start backend server and verify all API endpoints respond
- Start frontend dev server and verify it loads
- Test file upload flow end-to-end in browser

### Manual Verification
- Upload a sample ZIP project
- Verify file tree renders correctly
- Open files in Monaco editor
- Ask questions and verify citations appear
- Click citations and verify navigation works
