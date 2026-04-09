"use client";

export default function CitationBadge({ source, onClick }) {
    return (
        <button
            type="button"
            className="citation-pill"
            title={`${source.file_path} (Lines ${source.start_line}-${source.end_line})`}
            onClick={() => onClick(source)}
        >
            {source.file_path} (Lines {source.start_line}-{source.end_line})
        </button>
    );
}
