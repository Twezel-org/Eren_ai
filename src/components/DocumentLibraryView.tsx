import React, { useMemo, useRef, useState } from "react";
import {
  FilePlus2,
  FileText,
  Search,
  Trash2,
  Upload,
  Download,
  FolderOpen,
  ArrowRight,
} from "lucide-react";
import type { DocumentFileType, WorkspaceDocument } from "../types";
import { exportDocumentAsDOCX, exportDocumentAsPDF } from "../services/documentParser";

interface DocumentLibraryViewProps {
  documents: WorkspaceDocument[];
  onOpenDocument: (docId: string) => void;
  onCreateBlankDocument: () => void;
  onDeleteDocument: (docId: string) => void;
  onUploadFile: (file: File) => Promise<void>;
}

export const DocumentLibraryView: React.FC<DocumentLibraryViewProps> = ({
  documents,
  onOpenDocument,
  onCreateBlankDocument,
  onDeleteDocument,
  onUploadFile,
}) => {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | DocumentFileType>("all");
  const [folderFilter, setFolderFilter] = useState<string>("all");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const folders = useMemo(() => {
    const set = new Set(documents.map((d) => d.folder || "General"));
    return ["all", ...Array.from(set)];
  }, [documents]);

  const filtered = useMemo(() => {
    return documents
      .filter((doc) => {
        if (typeFilter !== "all" && doc.fileType !== typeFilter) return false;
        if (folderFilter !== "all" && doc.folder !== folderFilter) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return (
            doc.title.toLowerCase().includes(q) ||
            doc.folder.toLowerCase().includes(q) ||
            doc.tags.some((t) => t.toLowerCase().includes(q))
          );
        }
        return true;
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [documents, search, typeFilter, folderFilter]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Document Library</h1>
          <p className="text-sm text-slate-400 mt-1">
            Browse, filter, export, and launch any manuscript in your workspace.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 shrink-0">
          <button
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[42px] rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4 text-cyan-400" />
            Upload File
          </button>
          <button
            onClick={onCreateBlankDocument}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[42px] rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4" />
            New Document
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.txt,.md,.markdown,.pptx,.png,.jpg,.jpeg,.webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadFile(file);
            }}
          />
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 rounded-xl eren-surface">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, folder, or tag..."
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-[#050A18] border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#050A18] border border-slate-800">
            {(["all", "pdf", "docx", "md", "pptx", "image"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTypeFilter(t)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  typeFilter === t
                    ? "bg-blue-600 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {t === "all" ? "All Types" : t.toUpperCase()}
              </button>
            ))}
          </div>

          <select
            value={folderFilter}
            onChange={(e) => setFolderFilter(e.target.value)}
            aria-label="Filter by folder"
            className="px-3 py-1.5 rounded-lg bg-[#050A18] border border-slate-700/80 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
          >
            {folders.map((f) => (
              <option key={f} value={f}>
                {f === "all" ? "All Folders" : f}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Document Table */}
      {filtered.length === 0 ? (
        <div className="rounded-xl eren-surface p-12 text-center space-y-3">
          <FolderOpen className="w-9 h-9 text-slate-500 mx-auto" />
          <p className="text-sm text-slate-300">No documents match your current filters.</p>
          <button
            onClick={() => {
              setSearch("");
              setTypeFilter("all");
              setFolderFilter("all");
            }}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 transition-colors cursor-pointer"
          >
            Clear Filters
          </button>
        </div>
      ) : (
        <div className="rounded-xl eren-surface overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs text-slate-400 font-medium">
                <th className="py-3 px-4">Document</th>
                <th className="py-3 px-4">Folder</th>
                <th className="py-3 px-4">Format</th>
                <th className="py-3 px-4 text-right">Words</th>
                <th className="py-3 px-4 text-right">Pages</th>
                <th className="py-3 px-4 text-right">Updated</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-sm">
              {filtered.map((doc) => (
                <tr
                  key={doc.id}
                  className="hover:bg-slate-800/35 transition-colors"
                >
                  <td className="py-3 px-4">
                    <button
                      onClick={() => onOpenDocument(doc.id)}
                      className="flex items-center gap-2.5 text-left font-medium text-white hover:text-cyan-300 transition-colors cursor-pointer"
                    >
                      <FileText className="w-4 h-4 text-cyan-400 shrink-0" />
                      <span className="truncate max-w-xs sm:max-w-sm">{doc.title}</span>
                    </button>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-400 whitespace-nowrap">{doc.folder}</td>
                  <td className="py-3 px-4 text-xs font-mono uppercase text-slate-300">{doc.fileType}</td>
                  <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-300 text-right">
                    {doc.wordCount.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-300 text-right">
                    {doc.pageCount}
                  </td>
                  <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-400 text-right whitespace-nowrap">
                    {new Date(doc.updatedAt).toLocaleDateString()}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        onClick={() => exportDocumentAsPDF(doc)}
                        title="Export PDF"
                        className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-700/60 transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => exportDocumentAsDOCX(doc)}
                        title="Export DOCX"
                        className="px-2 py-1 rounded-md text-[11px] font-mono text-slate-400 hover:text-white hover:bg-slate-700/60 transition-colors cursor-pointer"
                      >
                        DOCX
                      </button>
                      <button
                        onClick={() => onOpenDocument(doc.id)}
                        title="Open in Workspace"
                        className="p-1.5 rounded-md text-cyan-400 hover:text-cyan-300 hover:bg-cyan-950/40 transition-colors cursor-pointer"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onDeleteDocument(doc.id)}
                        title="Delete document"
                        className="p-1.5 rounded-md text-slate-500 hover:text-red-400 hover:bg-red-950/30 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
