import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Bold,
  Check,
  CheckCheck,
  Columns2,
  Download,
  FileText,
  GitCompare,
  Heading1,
  Heading2,
  Heading3,
  History,
  Italic,
  List,
  ListOrdered,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Printer,
  Quote,
  Redo2,
  RotateCcw,
  Save,
  SplitSquareHorizontal,
  Table,
  Underline,
  Undo2,
  Volume2,
  X,
} from "lucide-react";
import type {
  DocumentAnalysis,
  DocumentVersion,
  EditSuggestionResult,
  QuizAttempt,
  UserSettings,
  WorkspaceDocument,
} from "../types";
import {
  countWordsFromHtml,
  exportDocumentAsDOCX,
  exportDocumentAsPDF,
  exportDocumentAsText,
  htmlToPlainText,
  markdownToHtml,
} from "../services/documentParser";
import { RightAIPanel, type RightPanelTab } from "./RightAIPanel";

interface WorkspaceEditorViewProps {
  doc: WorkspaceDocument;
  versions: DocumentVersion[];
  quizAttempts: QuizAttempt[];
  settings: UserSettings;
  onUpdateDocument: (
    docId: string,
    patch: Partial<WorkspaceDocument>,
    createSnapshotLabel?: string
  ) => void;
  onCreateSnapshot: (docId: string, label: string, content: string) => void;
  onRestoreVersion: (docId: string, content: string, label: string) => void;
  onRecordQuizAttempt: (attempt: Omit<QuizAttempt, "id" | "ownerId" | "createdAt">) => void;
  onSpeakText: (text: string) => Promise<void>;
  rightTab: RightPanelTab;
  onRightTabChange: (tab: RightPanelTab) => void;
  externalTrigger?: {
    type: "summarize" | "edit" | "exam" | "translate" | "explain" | "chat";
    payload?: Record<string, unknown>;
    nonce: number;
  } | null;
}

export const WorkspaceEditorView: React.FC<WorkspaceEditorViewProps> = ({
  doc,
  versions,
  quizAttempts,
  settings,
  onUpdateDocument,
  onCreateSnapshot,
  onRestoreVersion,
  onRecordQuizAttempt,
  onSpeakText,
  rightTab,
  onRightTabChange,
  externalTrigger,
}) => {
  // Panel visibility & sizing
  const [showLeft, setShowLeft] = useState(true);
  const [showRight, setShowRight] = useState(true);
  const [leftWidth, setLeftWidth] = useState(256);
  const [rightWidth, setRightWidth] = useState(390);
  const [leftTab, setLeftTab] = useState<"nav" | "tools" | "history">("nav");
  const [mobilePanel, setMobilePanel] = useState<"editor" | "left" | "right">("editor");

  useEffect(() => {
    if (externalTrigger?.nonce) {
      setMobilePanel("right");
    }
  }, [externalTrigger?.nonce]);

  // Editor state
  const editorRef = useRef<HTMLDivElement>(null);
  const [titleDraft, setTitleDraft] = useState(doc.title);
  const [selectedText, setSelectedText] = useState("");
  const [activePageNumber, setActivePageNumber] = useState(1);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [autoSaveNote, setAutoSaveNote] = useState<string>("Saved");

  // AI Edit Before-and-After comparison state
  const [pendingEdit, setPendingEdit] = useState<EditSuggestionResult | null>(null);
  const [showOriginalCompare, setShowOriginalCompare] = useState(false);

  // Sync editor DOM when switching docs or restoring versions externally
  const lastLoadedDocId = useRef<string>("");
  const lastExternalContent = useRef<string>("");

  useEffect(() => {
    setTitleDraft(doc.title);
    if (editorRef.current) {
      if (lastLoadedDocId.current !== doc.id || lastExternalContent.current !== doc.content) {
        if (document.activeElement !== editorRef.current) {
          editorRef.current.innerHTML = doc.content;
        }
        lastLoadedDocId.current = doc.id;
        lastExternalContent.current = doc.content;
      }
    }
    if (lastLoadedDocId.current !== doc.id) {
      setUndoStack([]);
      setRedoStack([]);
      setPendingEdit(null);
      setActivePageNumber(1);
    }
  }, [doc.id, doc.content, doc.title]);

  // Extract live headings outline
  const headings = useMemo(() => {
    const matches = Array.from(doc.content.matchAll(/<(h[1-3])[^>]*>([\s\S]*?)<\/\1>/gi));
    return matches.map((m, idx) => ({
      id: idx,
      tag: m[1].toLowerCase(),
      text: m[2].replace(/<[^>]+>/g, "").trim() || `Section ${idx + 1}`,
    }));
  }, [doc.content]);

  // Drag-resize handlers
  const startResizeLeft = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = leftWidth;
    const onMove = (ev: MouseEvent) => {
      setLeftWidth(Math.min(360, Math.max(200, startW + (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startResizeRight = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = rightWidth;
    const onMove = (ev: MouseEvent) => {
      setRightWidth(Math.min(540, Math.max(320, startW - (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Commit editor HTML changes with Undo stack + debounced autosave
  const saveTimerRef = useRef<number | null>(null);

  const commitContent = (nextHtml: string, immediateSnapshotLabel?: string) => {
    if (nextHtml === doc.content) return;
    setUndoStack((prev) => [...prev.slice(-24), doc.content]);
    setRedoStack([]);
    lastExternalContent.current = nextHtml;

    const words = countWordsFromHtml(nextHtml);
    const pageMarkers = (nextHtml.match(/<hr[^>]*data-eren-page[^>]*>/gi) || []).length;
    const pages = Math.max(1, pageMarkers + 1);

    setAutoSaveNote("Saving...");
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);

    if (immediateSnapshotLabel) {
      onUpdateDocument(
        doc.id,
        { content: nextHtml, wordCount: words, pageCount: pages },
        immediateSnapshotLabel
      );
      setAutoSaveNote("Snapshot saved");
    } else {
      saveTimerRef.current = window.setTimeout(() => {
        onUpdateDocument(doc.id, {
          content: nextHtml,
          wordCount: words,
          pageCount: pages,
        });
        setAutoSaveNote("Auto-saved");
      }, settings.autoSaveEnabled ? 600 : 1200);
    }
  };

  const handleEditorInput = () => {
    if (!editorRef.current) return;
    commitContent(editorRef.current.innerHTML);
  };

  const captureSelection = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      setSelectedText("");
      return;
    }
    const text = sel.toString().trim();
    if (text && editorRef.current?.contains(sel.anchorNode)) {
      setSelectedText(text);
    }
  };

  const execFormat = (command: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, value);
    if (editorRef.current) {
      commitContent(editorRef.current.innerHTML);
    }
  };

  const insertPageBreak = () => {
    execFormat("insertHTML", '<hr data-eren-page="true" /><p><br/></p>');
  };

  const insertSampleTable = () => {
    execFormat(
      "insertHTML",
      `<table><thead><tr><th>Item</th><th>Description</th><th>Metric</th></tr></thead><tbody><tr><td>Section A</td><td>Primary finding</td><td>100%</td></tr><tr><td>Section B</td><td>Supporting evidence</td><td>Verified</td></tr></tbody></table><p></p>`
    );
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, doc.content]);
    if (editorRef.current) editorRef.current.innerHTML = previous;
    lastExternalContent.current = previous;
    onUpdateDocument(doc.id, {
      content: previous,
      wordCount: countWordsFromHtml(previous),
    });
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, doc.content]);
    if (editorRef.current) editorRef.current.innerHTML = next;
    lastExternalContent.current = next;
    onUpdateDocument(doc.id, {
      content: next,
      wordCount: countWordsFromHtml(next),
    });
  };

  // Accept / Reject AI Edit Suggestions
  const applyAcceptedChanges = () => {
    if (!pendingEdit || !editorRef.current) return;
    let nextHtml = editorRef.current.innerHTML;

    const acceptedChanges = pendingEdit.changes.filter((c) => c.status === "accepted");
    const useFullEdited =
      acceptedChanges.length === 0 ||
      acceptedChanges.length === pendingEdit.changes.length;

    if (pendingEdit.scope === "selection" && selectedText) {
      const replacementText = useFullEdited
        ? pendingEdit.editedText
        : acceptedChanges.reduce(
            (acc, ch) => acc.replace(ch.original, ch.revised),
            pendingEdit.sourceText
          );
      // Replace plain occurrence or fallback insert
      if (nextHtml.includes(selectedText)) {
        nextHtml = nextHtml.replace(selectedText, replacementText);
      } else {
        nextHtml = `${nextHtml}\n<p>${replacementText}</p>`;
      }
    } else if (useFullEdited) {
      nextHtml = markdownToHtml(pendingEdit.editedText);
    } else {
      for (const ch of acceptedChanges) {
        if (ch.original && nextHtml.includes(ch.original)) {
          nextHtml = nextHtml.replace(ch.original, ch.revised);
        }
      }
    }

    editorRef.current.innerHTML = nextHtml;
    commitContent(nextHtml, `AI Level ${pendingEdit.level} Edit`);
    setPendingEdit(null);
    setMobilePanel("editor");
  };

  const scrollToHeading = (index: number) => {
    if (!editorRef.current) return;
    const els = editorRef.current.querySelectorAll("h1, h2, h3");
    const target = els[index];
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const scrollToPage = (pageNum: number) => {
    setActivePageNumber(pageNum);
    if (!editorRef.current) return;
    if (pageNum === 1) {
      editorRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const breaks = editorRef.current.querySelectorAll("hr[data-eren-page]");
    const br = breaks[pageNum - 2];
    if (br) {
      br.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <div className="h-[calc(100dvh-116px)] lg:h-[calc(100vh-57px)] flex flex-col lg:flex-row overflow-hidden bg-[#050A18]">
      {/* Mobile Segmented Panel Switcher */}
      <div className="lg:hidden grid grid-cols-3 gap-1 p-1.5 bg-[#081024] border-b border-slate-800/90 shrink-0">
        {(
          [
            { id: "editor", label: "Editor" },
            { id: "left", label: "Pages & Format" },
            { id: "right", label: "AI Assistant" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setMobilePanel(tab.id)}
            className={`min-h-[40px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              mobilePanel === tab.id
                ? "bg-blue-600 text-white"
                : "text-slate-400 hover:text-white bg-[#0C1631]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* LEFT PANEL */}
      {(showLeft || mobilePanel === "left") && (
        <>
          <aside
            style={{ ["--panel-w" as string]: `${leftWidth}px` }}
            className={`${
              mobilePanel === "left" ? "flex flex-1 min-h-0 w-full" : "hidden"
            } ${showLeft ? "lg:flex lg:flex-none" : "lg:hidden"} lg:w-[var(--panel-w)] shrink-0 lg:h-full flex-col bg-[#081024] border-r border-slate-800/90`}
          >
            <div className="p-2 border-b border-slate-800/90 grid grid-cols-3 gap-1">
              {[
                { id: "nav" as const, label: "Pages" },
                { id: "tools" as const, label: "Format" },
                { id: "history" as const, label: "History" },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setLeftTab(t.id)}
                  className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    leftTab === t.id
                      ? "bg-blue-600 text-white"
                      : "text-slate-400 hover:text-white hover:bg-slate-800/60"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-5 text-xs">
              {leftTab === "nav" && (
                <>
                  <div className="space-y-2">
                    <div className="text-slate-400 font-medium">Document Outline</div>
                    {headings.length === 0 ? (
                      <p className="text-slate-500 text-[11px]">
                        Add headings (H1–H3) to build a live outline.
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {headings.map((h) => (
                          <button
                            key={h.id}
                            onClick={() => scrollToHeading(h.id)}
                            className={`w-full text-left px-2 py-1.5 rounded hover:bg-slate-800/70 text-slate-300 hover:text-cyan-300 truncate transition-colors cursor-pointer ${
                              h.tag === "h2" ? "pl-4 text-[11px]" : h.tag === "h3" ? "pl-6 text-[11px] text-slate-400" : "font-medium"
                            }`}
                          >
                            {h.text}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 pt-3 border-t border-slate-800/80">
                    <div className="flex items-center justify-between text-slate-400 font-medium">
                      <span>Page Thumbnails</span>
                      <span className="font-mono tabular-nums">{doc.pages.length}</span>
                    </div>
                    <div className="space-y-2.5">
                      {doc.pages.map((pg) => (
                        <button
                          key={pg.pageNumber}
                          onClick={() => scrollToPage(pg.pageNumber)}
                          className={`w-full text-left p-2 rounded-lg border transition-colors cursor-pointer ${
                            activePageNumber === pg.pageNumber
                              ? "border-cyan-500/70 bg-blue-950/30"
                              : "border-slate-800 bg-[#0C1631] hover:border-slate-700"
                          }`}
                        >
                          {pg.thumbnailDataUrl ? (
                            <img
                              src={pg.thumbnailDataUrl}
                              alt={`Page ${pg.pageNumber}`}
                              className="w-full h-24 object-cover rounded border border-slate-700 mb-2 bg-white"
                            />
                          ) : (
                            <div className="w-full h-16 rounded bg-white/95 text-slate-700 p-2 text-[9px] leading-tight overflow-hidden mb-1.5">
                              {htmlToPlainText(pg.content).slice(0, 140) || "Blank page"}
                            </div>
                          )}
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-200 font-medium">Page {pg.pageNumber}</span>
                            <span className="font-mono text-slate-400 tabular-nums">
                              {countWordsFromHtml(pg.content)}w
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {leftTab === "tools" && (
                <>
                  <div className="space-y-2">
                    <div className="text-slate-400 font-medium">Formatting Tools</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button onClick={() => execFormat("bold")} className="p-2 rounded bg-[#0C1631] hover:bg-slate-800 border border-slate-800 flex items-center justify-center cursor-pointer" title="Bold">
                        <Bold className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => execFormat("italic")} className="p-2 rounded bg-[#0C1631] hover:bg-slate-800 border border-slate-800 flex items-center justify-center cursor-pointer" title="Italic">
                        <Italic className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => execFormat("underline")} className="p-2 rounded bg-[#0C1631] hover:bg-slate-800 border border-slate-800 flex items-center justify-center cursor-pointer" title="Underline">
                        <Underline className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => execFormat("formatBlock", "H1")} className="p-2 rounded bg-[#0C1631] hover:bg-slate-800 border border-slate-800 flex items-center justify-center cursor-pointer" title="Heading 1">
                        <Heading1 className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => execFormat("formatBlock", "H2")} className="p-2 rounded bg-[#0C1631] hover:bg-slate-800 border border-slate-800 flex items-center justify-center cursor-pointer" title="Heading 2">
                        <Heading2 className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => execFormat("formatBlock", "H3")} className="p-2 rounded bg-[#0C1631] hover:bg-slate-800 border border-slate-800 flex items-center justify-center cursor-pointer" title="Heading 3">
                        <Heading3 className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => execFormat("insertUnorderedList")} className="p-2 rounded bg-[#0C1631] hover:bg-slate-800 border border-slate-800 flex items-center justify-center cursor-pointer" title="Bullet List">
                        <List className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => execFormat("insertOrderedList")} className="p-2 rounded bg-[#0C1631] hover:bg-slate-800 border border-slate-800 flex items-center justify-center cursor-pointer" title="Numbered List">
                        <ListOrdered className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => execFormat("formatBlock", "BLOCKQUOTE")} className="p-2 rounded bg-[#0C1631] hover:bg-slate-800 border border-slate-800 flex items-center justify-center cursor-pointer" title="Quote">
                        <Quote className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="space-y-1.5 pt-1">
                      <button
                        onClick={insertSampleTable}
                        className="w-full px-3 py-2 rounded-lg bg-[#0C1631] hover:bg-slate-800 border border-slate-800 text-slate-200 flex items-center gap-2 cursor-pointer"
                      >
                        <Table className="w-3.5 h-3.5 text-cyan-400" />
                        Insert Data Table
                      </button>
                      <button
                        onClick={insertPageBreak}
                        className="w-full px-3 py-2 rounded-lg bg-[#0C1631] hover:bg-slate-800 border border-slate-800 text-slate-200 flex items-center gap-2 cursor-pointer"
                      >
                        <SplitSquareHorizontal className="w-3.5 h-3.5 text-cyan-400" />
                        Insert Page Break
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-3 border-t border-slate-800/80">
                    <div className="text-slate-400 font-medium mb-1">Export Document</div>
                    <button
                      onClick={() => exportDocumentAsPDF(doc)}
                      className="w-full px-3 py-2 rounded-lg bg-[#0C1631] hover:bg-slate-800 border border-slate-800 text-slate-200 flex items-center gap-2 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-cyan-400" />
                      Export as PDF
                    </button>
                    <button
                      onClick={() => exportDocumentAsDOCX(doc)}
                      className="w-full px-3 py-2 rounded-lg bg-[#0C1631] hover:bg-slate-800 border border-slate-800 text-slate-200 flex items-center gap-2 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-blue-400" />
                      Export as DOCX
                    </button>
                    <button
                      onClick={() => exportDocumentAsText(doc, "md")}
                      className="w-full px-3 py-2 rounded-lg bg-[#0C1631] hover:bg-slate-800 border border-slate-800 text-slate-200 flex items-center gap-2 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-slate-400" />
                      Export as Markdown
                    </button>
                    <button
                      onClick={() => window.print()}
                      className="w-full px-3 py-2 rounded-lg bg-[#0C1631] hover:bg-slate-800 border border-slate-800 text-slate-200 flex items-center gap-2 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-slate-400" />
                      Print Document
                    </button>
                  </div>
                </>
              )}

              {leftTab === "history" && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <button
                      onClick={() =>
                        onCreateSnapshot(
                          doc.id,
                          `Snapshot (${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})`,
                          doc.content
                        )
                      }
                      className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Save Version Snapshot
                    </button>
                    <button
                      onClick={() => setShowOriginalCompare(true)}
                      className="w-full py-2 rounded-lg bg-[#0C1631] hover:bg-slate-800 border border-slate-800 text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Columns2 className="w-3.5 h-3.5 text-cyan-400" />
                      Compare with Original
                    </button>
                    <button
                      onClick={() => {
                        if (editorRef.current) editorRef.current.innerHTML = doc.originalContent;
                        lastExternalContent.current = doc.originalContent;
                        onRestoreVersion(doc.id, doc.originalContent, "Restored Original Document");
                      }}
                      className="w-full py-2 rounded-lg bg-[#0C1631] hover:bg-red-950/30 border border-slate-800 hover:border-red-800/50 text-slate-300 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                      Revert to Original
                    </button>
                  </div>

                  <div className="space-y-2 pt-3 border-t border-slate-800/80">
                    <div className="flex items-center gap-1.5 text-slate-400 font-medium">
                      <History className="w-3.5 h-3.5" />
                      Version History ({versions.length})
                    </div>
                    {versions.length === 0 ? (
                      <p className="text-slate-500 text-[11px]">
                        No saved snapshots yet. Click Save Version Snapshot above.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {versions.map((v) => (
                          <div
                            key={v.id}
                            className="p-2.5 rounded-lg bg-[#0C1631] border border-slate-800 space-y-1.5"
                          >
                            <div className="font-medium text-white truncate">{v.label}</div>
                            <div className="flex items-center justify-between text-[11px] text-slate-400">
                              <span className="font-mono tabular-nums">{v.wordCount}w</span>
                              <button
                                onClick={() => {
                                  if (editorRef.current) editorRef.current.innerHTML = v.content;
                                  lastExternalContent.current = v.content;
                                  onRestoreVersion(doc.id, v.content, `Restored: ${v.label}`);
                                }}
                                className="text-cyan-400 hover:text-cyan-300 font-medium cursor-pointer"
                              >
                                Restore
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </aside>

          {/* Left Drag Handle */}
          {showLeft && (
            <div
              onMouseDown={startResizeLeft}
              title="Drag to resize left panel"
              className="hidden lg:block w-1 bg-slate-800/80 hover:bg-cyan-500/70 cursor-col-resize transition-colors shrink-0"
            />
          )}
        </>
      )}

      {/* CENTER PANEL (DOCUMENT WORKSPACE) */}
      <main
        className={`${
          mobilePanel === "editor" ? "flex" : "hidden lg:flex"
        } flex-1 min-w-0 min-h-0 h-full flex-col bg-[#060C1D]`}
      >
        {/* Editor Top Bar */}
        <div className="px-3 sm:px-4 py-2 sm:py-2.5 border-b border-slate-800/90 bg-[#081024] flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              onClick={() => setShowLeft((v) => !v)}
              title={showLeft ? "Hide navigation panel" : "Show navigation panel"}
              className="hidden lg:inline-flex p-1.5 rounded-md bg-slate-800/70 hover:bg-slate-700 text-slate-300 cursor-pointer shrink-0"
            >
              {showLeft ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
            </button>

            <input
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => {
                if (titleDraft.trim() && titleDraft !== doc.title) {
                  onUpdateDocument(doc.id, { title: titleDraft.trim() });
                }
              }}
              aria-label="Document title"
              className="bg-transparent text-sm font-semibold text-white focus:outline-none focus:bg-slate-900/70 px-2 py-1 rounded min-w-[180px] flex-1 truncate"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden xl:flex items-center gap-2 text-xs text-slate-400 font-mono tabular-nums mr-2">
              <span>{doc.wordCount.toLocaleString()} words</span>
              <span aria-hidden="true">·</span>
              <span>{doc.pageCount}p</span>
              <span aria-hidden="true">·</span>
              <span className="text-cyan-400">{autoSaveNote}</span>
            </div>

            <button
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              title="Undo"
              className="p-1.5 rounded-md bg-slate-800/70 hover:bg-slate-700 disabled:opacity-35 text-slate-200 cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Redo"
              className="p-1.5 rounded-md bg-slate-800/70 hover:bg-slate-700 disabled:opacity-35 text-slate-200 cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              onClick={() => onSpeakText(selectedText || htmlToPlainText(doc.content))}
              title="Read aloud"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-800/70 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer whitespace-nowrap"
            >
              <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
              Read Aloud
            </button>
            <button
              onClick={() => setShowOriginalCompare(true)}
              title="Compare with original"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-800/70 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer whitespace-nowrap"
            >
              <GitCompare className="w-3.5 h-3.5 text-blue-400" />
              Compare
            </button>

            <button
              onClick={() => setShowRight((v) => !v)}
              title={showRight ? "Hide AI panel" : "Show AI panel"}
              className="hidden lg:inline-flex p-1.5 rounded-md bg-slate-800/70 hover:bg-slate-700 text-slate-300 cursor-pointer shrink-0"
            >
              {showRight ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Pending AI Before-and-After Comparison Drawer */}
        {pendingEdit && (
          <div className="border-b border-cyan-500/40 bg-[#0A1533] p-4 max-h-[45%] overflow-y-auto space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Level {pendingEdit.level} Editorial Review ({pendingEdit.scope})
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">{pendingEdit.summaryRationale}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => setPendingEdit(null)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Reject All
                </button>
                <button
                  onClick={applyAcceptedChanges}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-xs font-medium text-white cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Apply Accepted Changes
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-[#060C1D] border border-slate-800 space-y-1">
                <div className="text-slate-400 font-medium">Before (Original)</div>
                <div className="text-slate-300 whitespace-pre-wrap max-h-36 overflow-y-auto">
                  {pendingEdit.sourceText}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#060C1D] border border-cyan-500/40 space-y-1">
                <div className="text-cyan-400 font-medium">After (Proposed Revision)</div>
                <div className="text-white whitespace-pre-wrap max-h-36 overflow-y-auto">
                  {pendingEdit.editedText}
                </div>
              </div>
            </div>

            {pendingEdit.changes.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-400">Line-Level Suggestions</div>
                {pendingEdit.changes.map((ch, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg bg-[#060C1D] border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="text-slate-400 line-through truncate">{ch.original}</div>
                      <div className="text-cyan-200">{ch.revised}</div>
                      <div className="text-[11px] text-slate-500">{ch.reason}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() =>
                          setPendingEdit((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  changes: prev.changes.map((item, i) =>
                                    i === idx ? { ...item, status: "accepted" } : item
                                  ),
                                }
                              : null
                          )
                        }
                        className={`px-2.5 py-1 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                          ch.status === "accepted"
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                        }`}
                      >
                        <Check className="w-3 h-3" /> Accept
                      </button>
                      <button
                        onClick={() =>
                          setPendingEdit((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  changes: prev.changes.map((item, i) =>
                                    i === idx ? { ...item, status: "rejected" } : item
                                  ),
                                }
                              : null
                          )
                        }
                        className={`px-2.5 py-1 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                          ch.status === "rejected"
                            ? "bg-red-700 text-white"
                            : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                        }`}
                      >
                        <X className="w-3 h-3" /> Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Document Paper Canvas */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-8 flex justify-center">
          <div className="w-full max-w-[820px]">
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              onInput={handleEditorInput}
              onMouseUp={captureSelection}
              onKeyUp={captureSelection}
              className="eren-doc-paper min-h-[680px] sm:min-h-[920px] rounded-xl shadow-2xl px-4 sm:px-14 py-6 sm:py-12 focus:outline-none ring-1 ring-slate-300/20"
            />
          </div>
        </div>
      </main>

      {/* RIGHT PANEL */}
      {(showRight || mobilePanel === "right") && (
        <>
          {showRight && (
            <div
              onMouseDown={startResizeRight}
              title="Drag to resize AI panel"
              className="hidden lg:block w-1 bg-slate-800/80 hover:bg-cyan-500/70 cursor-col-resize transition-colors shrink-0"
            />
          )}
          <aside
            style={{ ["--panel-w" as string]: `${rightWidth}px` }}
            className={`${
              mobilePanel === "right" ? "block flex-1 min-h-0 w-full" : "hidden"
            } ${showRight ? "lg:block lg:flex-none" : "lg:hidden"} lg:w-[var(--panel-w)] shrink-0 lg:h-full`}
          >
            <RightAIPanel
              doc={doc}
              selectedText={selectedText}
              activePageNumber={activePageNumber}
              settings={settings}
              activeTab={rightTab}
              onTabChange={onRightTabChange}
              onProposeEdit={(res) => {
                setPendingEdit(res);
                setMobilePanel("editor");
              }}
              onInsertHtmlToDoc={(html) => {
                if (!editorRef.current) return;
                const next = `${editorRef.current.innerHTML}\n${html}`;
                editorRef.current.innerHTML = next;
                commitContent(next, "Inserted AI Content");
                setMobilePanel("editor");
              }}
              onReplaceDocHtml={(html, label) => {
                if (!editorRef.current) return;
                editorRef.current.innerHTML = html;
                commitContent(html, label);
                setMobilePanel("editor");
              }}
              onSpeakText={onSpeakText}
              onSaveAnalysisSummary={(intel: DocumentAnalysis) => {
                onUpdateDocument(doc.id, {
                  analysis: intel,
                  analysisSummary: `${intel.subject} — ${intel.mainTopics.slice(0, 4).join(", ")}`,
                });
              }}
              quizAttempts={quizAttempts}
              onRecordQuizAttempt={onRecordQuizAttempt}
              externalTrigger={externalTrigger}
            />
          </aside>
        </>
      )}

      {/* Original vs Current Comparison Modal */}
      {showOriginalCompare && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-5xl w-full max-h-[85vh] rounded-2xl eren-surface flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-white">Original vs. Current Comparison</h2>
                <p className="text-xs text-slate-400">
                  Your original imported manuscript is preserved independently of current edits.
                </p>
              </div>
              <button
                onClick={() => setShowOriginalCompare(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-800">
              <div className="p-5 space-y-2">
                <div className="text-xs font-medium text-slate-400">Original Preserved Manuscript</div>
                <div className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
                  {htmlToPlainText(doc.originalContent)}
                </div>
              </div>
              <div className="p-5 space-y-2">
                <div className="text-xs font-medium text-cyan-400">Current Workspace Version</div>
                <div className="text-xs text-white whitespace-pre-wrap leading-relaxed">
                  {htmlToPlainText(doc.content)}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
