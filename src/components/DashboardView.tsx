import React, { useRef, useState } from "react";
import {
  FilePlus2,
  Upload,
  Sparkles,
  FolderOpen,
  Image as ImageIcon,
  Mic,
  Settings,
  FileText,
  ArrowRight,
  Wand2,
  BookOpen,
  ShieldCheck,
} from "lucide-react";
import type { WorkspaceDocument, WorkspaceView } from "../types";
import { PWAInstallButton } from "./PWAInstallButton";

interface DashboardViewProps {
  documents: WorkspaceDocument[];
  onOpenDocument: (docId: string) => void;
  onCreateBlankDocument: () => void;
  onUploadFile: (file: File) => Promise<void>;
  onNavigate: (view: WorkspaceView) => void;
  uploadStatus: string | null;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  documents,
  onOpenDocument,
  onCreateBlankDocument,
  onUploadFile,
  onNavigate,
  uploadStatus,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    await onUploadFile(files[0]);
  };

  const recentDocs = [...documents]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 6);

  const totalWords = documents.reduce((acc, d) => acc + (d.wordCount || 0), 0);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-8 sm:space-y-10">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl eren-surface">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-5 sm:p-8 lg:p-10 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <p className="text-xs font-medium tracking-wide text-cyan-400">
                EREN AI · Document Intelligence &amp; Creative Studio
              </p>
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white leading-[1.12]">
                Understand. Create. Transform.
              </h1>
              <p className="text-slate-300 text-base max-w-xl leading-relaxed">
                Analyze multi-page PDFs and DOCX manuscripts, edit across four precision tiers, generate chunked summaries and full practice exams, command by voice, and retouch visual assets in one unified studio.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                onClick={onCreateBlankDocument}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FilePlus2 className="w-4 h-4" />
                Create New Document
              </button>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700 text-slate-100 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-4 h-4 text-cyan-400" />
                Upload PDF, DOCX, PPTX, Image
              </button>
              <PWAInstallButton variant="banner" />
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,.md,.markdown,.pptx,.png,.jpg,.jpeg,.webp"
                className="hidden"
                onChange={(e) => handleFiles(e.target.files)}
              />
            </div>

            <div className="grid grid-cols-3 gap-6 pt-4 border-t border-slate-800/80">
              <div>
                <div className="text-2xl font-semibold text-white tabular-nums font-mono">
                  {documents.length}
                </div>
                <div className="text-xs text-slate-400 mt-0.5">Workspace documents</div>
              </div>
              <div>
                <div className="text-2xl font-semibold text-white tabular-nums font-mono">
                  {totalWords.toLocaleString()}
                </div>
                <div className="text-xs text-slate-400 mt-0.5">Indexed words</div>
              </div>
              <div>
                <div className="text-2xl font-semibold text-cyan-400 tabular-nums font-mono">
                  4 Tiers
                </div>
                <div className="text-xs text-slate-400 mt-0.5">Editorial &amp; OCR engines</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[260px] lg:min-h-full bg-[#070E21]">
            <img
              src="/src/assets/images/eren_studio_backdrop_1797409467593.jpg"
              alt="EREN AI architectural workspace"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0B1328] via-[#0B1328]/40 to-transparent lg:block hidden" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B1328]/90 via-transparent to-transparent" />
          </div>
        </div>
      </section>

      {/* Drag & Drop Upload Zone */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") fileInputRef.current?.click();
        }}
        className={`rounded-xl border border-dashed p-6 transition-colors cursor-pointer flex flex-col sm:flex-row items-center justify-between gap-4 ${
          isDragging
            ? "border-cyan-400 bg-cyan-950/30"
            : "border-slate-700/80 bg-[#081024]/70 hover:border-blue-500/60 hover:bg-[#0B1530]"
        }`}
      >
        <div className="flex items-center gap-4">
          <div className="w-11 h-11 rounded-lg bg-blue-600/15 border border-blue-500/30 flex items-center justify-center shrink-0">
            <Upload className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white">
              {uploadStatus ? uploadStatus : "Drop any PDF, DOCX, PPTX, Markdown, TXT, or Scanned Image"}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Automatic text extraction, PDF page thumbnails, and Gemini Multimodal OCR for scanned files.
            </p>
          </div>
        </div>
        <span className="text-xs font-medium text-cyan-400 whitespace-nowrap shrink-0">
          Browse files
        </span>
      </section>

      {/* Studio Quick Launch */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">Workspace Studios</h2>
          <span className="text-xs text-slate-400">Select a capability to launch</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <button
            onClick={() => onNavigate("editor")}
            className="text-left p-5 rounded-xl eren-surface hover:border-cyan-500/40 transition-colors group cursor-pointer"
          >
            <div className="flex items-center justify-between mb-3">
              <Sparkles className="w-5 h-5 text-cyan-400" />
              <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-400 transition-colors" />
            </div>
            <h3 className="text-base font-semibold text-white">AI Document Workspace</h3>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Three-panel editor with 4-level rewriting, before-and-after diffs, Q&amp;A, summaries, and exams.
            </p>
          </button>

          <button
            onClick={() => onNavigate("create-studio")}
            className="text-left p-5 rounded-xl eren-surface hover:border-cyan-500/40 transition-colors group cursor-pointer"
          >
            <div className="flex items-center justify-between mb-3">
              <Wand2 className="w-5 h-5 text-blue-400" />
              <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-400 transition-colors" />
            </div>
            <h3 className="text-base font-semibold text-white">Document Creation Studio</h3>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Generate assignments, research papers, reports, resumes, worksheets, and question papers.
            </p>
          </button>

          <button
            onClick={() => onNavigate("image-studio")}
            className="text-left p-5 rounded-xl eren-surface hover:border-cyan-500/40 transition-colors group cursor-pointer"
          >
            <div className="flex items-center justify-between mb-3">
              <ImageIcon className="w-5 h-5 text-cyan-400" />
              <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-400 transition-colors" />
            </div>
            <h3 className="text-base font-semibold text-white">AI Image Editing Studio</h3>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Crop, remove &amp; replace backgrounds, heal unwanted objects, annotate, and insert into docs.
            </p>
          </button>

          <button
            onClick={() => onNavigate("voice-center")}
            className="text-left p-5 rounded-xl eren-surface hover:border-cyan-500/40 transition-colors group cursor-pointer"
          >
            <div className="flex items-center justify-between mb-3">
              <Mic className="w-5 h-5 text-blue-400" />
              <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-400 transition-colors" />
            </div>
            <h3 className="text-base font-semibold text-white">Voice Command Center</h3>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Speak commands to summarize, translate to Hindi, generate 30 questions, or read aloud.
            </p>
          </button>

          <button
            onClick={() => onNavigate("library")}
            className="text-left p-5 rounded-xl eren-surface hover:border-cyan-500/40 transition-colors group cursor-pointer"
          >
            <div className="flex items-center justify-between mb-3">
              <FolderOpen className="w-5 h-5 text-cyan-400" />
              <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-400 transition-colors" />
            </div>
            <h3 className="text-base font-semibold text-white">Document Library</h3>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Organize folders, search manuscripts, inspect version history, and export to PDF or DOCX.
            </p>
          </button>

          <button
            onClick={() => onNavigate("settings")}
            className="text-left p-5 rounded-xl eren-surface hover:border-cyan-500/40 transition-colors group cursor-pointer"
          >
            <div className="flex items-center justify-between mb-3">
              <Settings className="w-5 h-5 text-slate-300" />
              <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-400 transition-colors" />
            </div>
            <h3 className="text-base font-semibold text-white">Workspace Settings</h3>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Default editorial tone, summary depth, narrator voice selection, and cloud sync account.
            </p>
          </button>
        </div>
      </section>

      {/* Recent Documents */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">Recent Documents</h2>
          <button
            onClick={() => onNavigate("library")}
            className="text-xs font-medium text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
          >
            View all documents
          </button>
        </div>

        {recentDocs.length === 0 ? (
          <div className="rounded-xl eren-surface p-10 text-center space-y-3">
            <BookOpen className="w-8 h-8 text-slate-500 mx-auto" />
            <p className="text-sm text-slate-300">No documents in your workspace yet.</p>
            <button
              onClick={onCreateBlankDocument}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors cursor-pointer"
            >
              Create First Document
            </button>
          </div>
        ) : (
          <div className="rounded-xl eren-surface divide-y divide-slate-800/80 overflow-hidden">
            {recentDocs.map((doc) => (
              <div
                key={doc.id}
                onClick={() => onOpenDocument(doc.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") onOpenDocument(doc.id);
                }}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-800/40 transition-colors cursor-pointer"
              >
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                  <FileText className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5 sm:mt-0" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-medium text-white truncate">{doc.title}</h3>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-1">
                      <span className="uppercase font-mono">{doc.fileType}</span>
                      <span aria-hidden="true">·</span>
                      <span>{doc.folder}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums font-mono">{doc.wordCount.toLocaleString()} words</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums font-mono">{doc.pageCount} {doc.pageCount === 1 ? "page" : "pages"}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <span className="text-xs text-slate-500 tabular-nums font-mono">
                    {new Date(doc.updatedAt).toLocaleDateString()}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-cyan-400">
                    Open <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Capability Strip */}
      <section className="rounded-xl eren-surface p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <ShieldCheck className="w-5 h-5 text-cyan-400 shrink-0" />
          <p className="text-xs text-slate-300">
            Original manuscripts are preserved immutably on every import and edit—compare before and after or revert any time.
          </p>
        </div>
        <button
          onClick={() => onNavigate("editor")}
          className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Launch Editor
        </button>
      </section>
    </div>
  );
};
