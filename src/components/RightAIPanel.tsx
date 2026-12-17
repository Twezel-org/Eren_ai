import React, { useEffect, useRef, useState } from "react";
import {
  Brain,
  Check,
  ChevronRight,
  ClipboardCopy,
  FileCheck2,
  GraduationCap,
  Languages,
  Loader2,
  MessageSquare,
  Printer,
  RotateCcw,
  ScanText,
  Send,
  Sparkles,
  Volume2,
  Wand2,
} from "lucide-react";
import { jsPDF } from "jspdf";
import type {
  ChatMessage,
  DocumentAnalysis,
  EditSuggestionResult,
  GeneratedExam,
  QuizAttempt,
  UserSettings,
  WorkspaceDocument,
} from "../types";
import { htmlToPlainText, markdownToHtml } from "../services/documentParser";

export type RightPanelTab = "chat" | "intel" | "edit" | "summary" | "exam" | "tools";

interface RightAIPanelProps {
  doc: WorkspaceDocument;
  selectedText: string;
  activePageNumber: number;
  settings: UserSettings;
  activeTab: RightPanelTab;
  onTabChange: (tab: RightPanelTab) => void;
  onProposeEdit: (result: EditSuggestionResult) => void;
  onInsertHtmlToDoc: (html: string) => void;
  onReplaceDocHtml: (html: string, label: string) => void;
  onSpeakText: (text: string) => Promise<void>;
  onSaveAnalysisSummary: (analysis: DocumentAnalysis) => void;
  quizAttempts: QuizAttempt[];
  onRecordQuizAttempt: (attempt: Omit<QuizAttempt, "id" | "ownerId" | "createdAt">) => void;
  externalTrigger?: {
    type: "summarize" | "edit" | "exam" | "translate" | "explain" | "chat";
    payload?: Record<string, unknown>;
    nonce: number;
  } | null;
}

const SUMMARY_MODES = [
  { id: "one-paragraph", label: "One-Paragraph" },
  { id: "short", label: "Short Summary" },
  { id: "detailed", label: "Detailed Summary" },
  { id: "chapter-wise", label: "Chapter-Wise" },
  { id: "page-wise", label: "Page-Wise" },
  { id: "executive", label: "Executive Brief" },
  { id: "bullet-notes", label: "Bullet Notes" },
  { id: "key-takeaways", label: "Key Takeaways" },
  { id: "definitions", label: "Definitions" },
  { id: "dates", label: "Important Dates" },
  { id: "conclusions", label: "Conclusions" },
];

const QUESTION_TYPE_OPTIONS = [
  { id: "mcq", label: "Multiple Choice" },
  { id: "true-false", label: "True / False" },
  { id: "fill-blank", label: "Fill in Blanks" },
  { id: "short-answer", label: "Short Answer" },
  { id: "long-answer", label: "Long Answer" },
  { id: "comprehension", label: "Comprehension" },
  { id: "critical-thinking", label: "Critical Thinking" },
  { id: "difficult-exam", label: "Difficult Exam" },
  { id: "case-based", label: "Case-Based" },
];

export const RightAIPanel: React.FC<RightAIPanelProps> = ({
  doc,
  selectedText,
  activePageNumber,
  settings,
  activeTab,
  onTabChange,
  onProposeEdit,
  onInsertHtmlToDoc,
  onReplaceDocHtml,
  onSpeakText,
  onSaveAnalysisSummary,
  quizAttempts,
  onRecordQuizAttempt,
  externalTrigger,
}) => {
  // Chat state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);

  // Intelligence state
  const [analysis, setAnalysis] = useState<DocumentAnalysis | null>(doc.analysis || null);
  const [intelLoading, setIntelLoading] = useState(false);
  const [intelError, setIntelError] = useState<string | null>(null);

  // Edit L1-L4 state
  const [editLevel, setEditLevel] = useState<1 | 2 | 3 | 4>(1);
  const [editScope, setEditScope] = useState<"selection" | "page" | "document">("document");
  const [editTone, setEditTone] = useState<string>(settings.defaultTone);
  const [editDiscipline, setEditDiscipline] = useState<string>("Academic Research Paper");
  const [editAction, setEditAction] = useState<string>("Fix grammar, spelling, and punctuation");
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Summary state
  const [summaryMode, setSummaryMode] = useState("detailed");
  const [summaryLength, setSummaryLength] = useState<"concise" | "balanced" | "comprehensive">(
    settings.defaultSummaryLength === "short"
      ? "concise"
      : settings.defaultSummaryLength === "detailed"
      ? "comprehensive"
      : "balanced"
  );
  const [summaryOutput, setSummaryOutput] = useState("");
  const [summaryMeta, setSummaryMeta] = useState<{ chunksProcessed: number; pagesCovered: number } | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  // Exam state
  const [selectedQTypes, setSelectedQTypes] = useState<string[]>(["mcq", "short-answer", "critical-thinking"]);
  const [examDifficulty, setExamDifficulty] = useState<"Easy" | "Medium" | "Hard" | "Advanced">("Medium");
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [generatedExam, setGeneratedExam] = useState<GeneratedExam | null>(null);
  const [examViewMode, setExamViewMode] = useState<"quiz" | "paper" | "key">("quiz");
  const [userAnswers, setUserAnswers] = useState<Record<string, string>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [examLoading, setExamLoading] = useState(false);
  const [examError, setExamError] = useState<string | null>(null);

  // Translate & OCR state
  const [targetLang, setTargetLang] = useState("Hindi");
  const [translatedOutput, setTranslatedOutput] = useState("");
  const [toolsLoading, setToolsLoading] = useState(false);
  const [toolsError, setToolsError] = useState<string | null>(null);
  const ocrInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setAnalysis(doc.analysis || null);
    setMessages([]);
    setSummaryOutput("");
    setGeneratedExam(null);
    setTranslatedOutput("");
  }, [doc.id]);

  useEffect(() => {
    if (selectedText.trim().length > 0) {
      setEditScope("selection");
    }
  }, [selectedText]);

  const getDocumentPagesPayload = () =>
    doc.pages.map((p) => ({
      pageNumber: p.pageNumber,
      text: htmlToPlainText(p.content),
    }));

  // Chat handler
  const handleSendChat = async (customQuestion?: string) => {
    const q = (customQuestion ?? chatInput).trim();
    if (!q || chatLoading) return;
    if (!customQuestion) setChatInput("");

    const userMsg: ChatMessage = {
      id: `msg_${Date.now()}`,
      role: "user",
      text: q,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setChatLoading(true);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          title: doc.title,
          content: doc.content,
          pages: getDocumentPagesPayload(),
          history: nextHistory.map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Chat request failed");
      setMessages((prev) => [
        ...prev,
        {
          id: `msg_${Date.now()}_ai`,
          role: "assistant",
          text: data.answer,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `msg_${Date.now()}_err`,
          role: "assistant",
          text: `Error: ${err instanceof Error ? err.message : "Unable to answer right now."}`,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  // Document Intelligence handler
  const runDocumentAnalysis = async () => {
    setIntelLoading(true);
    setIntelError(null);
    try {
      const res = await fetch("/api/ai/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: doc.title,
          content: doc.content,
          pages: getDocumentPagesPayload(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Analysis failed");
      setAnalysis(data.analysis);
      onSaveAnalysisSummary(data.analysis);
    } catch (err) {
      setIntelError(err instanceof Error ? err.message : "Analysis failed");
    } finally {
      setIntelLoading(false);
    }
  };

  // 4-Level Edit handler
  const runEditLevel = async (
    lvl: 1 | 2 | 3 | 4 = editLevel,
    customAction: string = editAction,
    forcedScope?: "selection" | "page" | "document"
  ) => {
    const scopeToUse = forcedScope || editScope;
    let sourceText = "";
    if (scopeToUse === "selection" && selectedText.trim()) {
      sourceText = selectedText.trim();
    } else if (scopeToUse === "page") {
      const pg = doc.pages.find((p) => p.pageNumber === activePageNumber) || doc.pages[0];
      sourceText = htmlToPlainText(pg?.content || doc.content);
    } else {
      sourceText = htmlToPlainText(doc.content);
    }

    if (!sourceText) {
      setEditError("No text found in the selected scope.");
      return;
    }

    setEditLoading(true);
    setEditError(null);
    try {
      const res = await fetch("/api/ai/edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: sourceText,
          level: lvl,
          action: customAction,
          tone: editTone,
          discipline: editDiscipline,
          scopeLabel: scopeToUse,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Edit processing failed");

      onProposeEdit({
        editedText: data.editedText,
        summaryRationale: data.summaryRationale,
        changes: (data.changes || []).map((c: { original: string; revised: string; reason: string }) => ({
          ...c,
          status: "pending",
        })),
        sourceText,
        scope: scopeToUse,
        level: lvl,
      });
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Failed to generate edits");
    } finally {
      setEditLoading(false);
    }
  };

  // Summary handler
  const runSummary = async (modeOverride?: string) => {
    const modeToUse = modeOverride || summaryMode;
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const res = await fetch("/api/ai/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: doc.title,
          content: doc.content,
          pages: getDocumentPagesPayload(),
          mode: modeToUse,
          length: summaryLength,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Summary failed");
      setSummaryOutput(data.summary || "");
      setSummaryMeta({
        chunksProcessed: data.chunksProcessed || 1,
        pagesCovered: data.pagesCovered || 1,
      });
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : "Failed to summarize");
    } finally {
      setSummaryLoading(false);
    }
  };

  // Exam handler
  const runExamGenerator = async (
    countOverride?: number,
    diffOverride?: "Easy" | "Medium" | "Hard" | "Advanced"
  ) => {
    setExamLoading(true);
    setExamError(null);
    setQuizSubmitted(false);
    setUserAnswers({});
    const countToUse = countOverride ?? questionCount;
    const diffToUse = diffOverride ?? examDifficulty;

    try {
      const res = await fetch("/api/ai/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: doc.title,
          content: doc.content,
          pages: getDocumentPagesPayload(),
          questionTypes: selectedQTypes,
          difficulty: diffToUse,
          count: countToUse,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Exam generation failed");
      setGeneratedExam(data);
      setExamViewMode("quiz");
    } catch (err) {
      setExamError(err instanceof Error ? err.message : "Failed to generate exam");
    } finally {
      setExamLoading(false);
    }
  };

  const handleSubmitQuiz = () => {
    if (!generatedExam) return;
    let correct = 0;
    for (const q of generatedExam.questions) {
      const ans = (userAnswers[q.id] || "").trim().toLowerCase();
      const target = (q.correctAnswer || "").trim().toLowerCase();
      if (!ans) continue;
      if (ans === target || (target.length > 2 && target.includes(ans)) || ans.includes(target)) {
        correct += 1;
      }
    }
    setQuizSubmitted(true);
    onRecordQuizAttempt({
      docId: doc.id,
      title: generatedExam.examTitle || `${doc.title} Quiz`,
      difficulty: examDifficulty,
      score: correct,
      totalQuestions: generatedExam.questions.length,
    });
  };

  const exportExamPaperPDF = () => {
    if (!generatedExam) return;
    const pdf = new jsPDF({ unit: "pt", format: "a4" });
    const maxWidth = pdf.internal.pageSize.getWidth() - 80;
    let y = 52;
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(16);
    pdf.text(generatedExam.examTitle, 40, y);
    y += 22;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);
    const instr = pdf.splitTextToSize(
      `${generatedExam.instructions} (Total Marks: ${generatedExam.totalMarks})`,
      maxWidth
    );
    pdf.text(instr, 40, y);
    y += instr.length * 14 + 14;

    generatedExam.questions.forEach((q, idx) => {
      const qLines = pdf.splitTextToSize(
        `${idx + 1}. [${q.marks}m · ${q.type}] ${q.question}`,
        maxWidth
      );
      if (y + qLines.length * 14 > 770) {
        pdf.addPage();
        y = 52;
      }
      pdf.setFont("helvetica", "bold");
      pdf.text(qLines, 40, y);
      y += qLines.length * 14 + 4;
      if (q.options && q.options.length > 0) {
        pdf.setFont("helvetica", "normal");
        q.options.forEach((opt, oi) => {
          const oLines = pdf.splitTextToSize(`   ${String.fromCharCode(65 + oi)}) ${opt}`, maxWidth);
          pdf.text(oLines, 40, y);
          y += oLines.length * 13;
        });
      }
      y += 10;
    });

    pdf.addPage();
    y = 52;
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(14);
    pdf.text("Answer Key & Marking Scheme", 40, y);
    y += 22;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);
    generatedExam.questions.forEach((q, idx) => {
      const ansLines = pdf.splitTextToSize(
        `${idx + 1}. Answer: ${q.correctAnswer} | Marking: ${q.markingScheme} | Explanation: ${q.explanation}`,
        maxWidth
      );
      if (y + ansLines.length * 13 > 770) {
        pdf.addPage();
        y = 52;
      }
      pdf.text(ansLines, 40, y);
      y += ansLines.length * 13 + 8;
    });

    pdf.save(`${generatedExam.examTitle.replace(/[^a-z0-9_-]+/gi, "_")}.pdf`);
  };

  // Translation handler
  const runTranslation = async (langOverride?: string) => {
    const lang = langOverride || targetLang;
    setToolsLoading(true);
    setToolsError(null);
    const source = selectedText.trim() || htmlToPlainText(doc.content);
    try {
      const res = await fetch("/api/ai/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: source, targetLanguage: lang }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Translation failed");
      setTranslatedOutput(data.translatedText || "");
    } catch (err) {
      setToolsError(err instanceof Error ? err.message : "Translation failed");
    } finally {
      setToolsLoading(false);
    }
  };

  // Inline OCR Upload handler
  const handleQuickOcrFile = async (file: File) => {
    setToolsLoading(true);
    setToolsError(null);
    try {
      const reader = new FileReader();
      const base64: string = await new Promise((resolve, reject) => {
        reader.onload = () => {
          const s = String(reader.result || "");
          resolve(s.includes(",") ? s.split(",")[1] : s);
        };
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      const res = await fetch("/api/ai/ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Data: base64,
          mimeType: file.type || "image/png",
          fileName: file.name,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "OCR failed");
      const html = markdownToHtml(data.extractedText || "");
      onInsertHtmlToDoc(html);
    } catch (err) {
      setToolsError(err instanceof Error ? err.message : "OCR failed");
    } finally {
      setToolsLoading(false);
    }
  };

  // React to external voice command triggers
  useEffect(() => {
    if (!externalTrigger) return;
    if (externalTrigger.type === "summarize") {
      onTabChange("summary");
      runSummary("detailed");
    } else if (externalTrigger.type === "edit") {
      onTabChange("edit");
      const lvl = (externalTrigger.payload?.level as 1 | 2 | 3 | 4) || 2;
      const action = String(externalTrigger.payload?.action || "Rewrite professionally");
      setEditLevel(lvl);
      setEditAction(action);
      runEditLevel(lvl, action);
    } else if (externalTrigger.type === "exam") {
      onTabChange("exam");
      const cnt = Number(externalTrigger.payload?.count || 30);
      const diff = (externalTrigger.payload?.difficulty as "Easy" | "Medium" | "Hard" | "Advanced") || "Hard";
      setQuestionCount(cnt);
      setExamDifficulty(diff);
      runExamGenerator(cnt, diff);
    } else if (externalTrigger.type === "translate") {
      onTabChange("tools");
      const lang = String(externalTrigger.payload?.targetLanguage || "Hindi");
      setTargetLang(lang);
      runTranslation(lang);
    } else if (externalTrigger.type === "explain") {
      onTabChange("chat");
      const snippet = selectedText.trim() || `Page ${activePageNumber}`;
      handleSendChat(`Explain this section clearly: "${snippet.slice(0, 600)}"`);
    } else if (externalTrigger.type === "chat") {
      onTabChange("chat");
      const q = String(externalTrigger.payload?.question || "");
      if (q) handleSendChat(q);
    }
  }, [externalTrigger?.nonce]);

  const tabs: Array<{ id: RightPanelTab; label: string; icon: React.ReactNode }> = [
    { id: "chat", label: "AI Chat", icon: <MessageSquare className="w-3.5 h-3.5" /> },
    { id: "intel", label: "Intel", icon: <Brain className="w-3.5 h-3.5" /> },
    { id: "edit", label: "Edit L1-4", icon: <Wand2 className="w-3.5 h-3.5" /> },
    { id: "summary", label: "Summary", icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: "exam", label: "Exams", icon: <GraduationCap className="w-3.5 h-3.5" /> },
    { id: "tools", label: "OCR/Trans", icon: <Languages className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="h-full flex flex-col bg-[#081024] border-l border-slate-800/90">
      {/* Right Panel Tabs */}
      <div className="p-2 border-b border-slate-800/90 flex items-center gap-1 overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => onTabChange(t.id)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === t.id
                ? "bg-blue-600 text-white"
                : "text-slate-400 hover:text-white hover:bg-slate-800/70"
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* 1. AI CHAT TAB */}
        {activeTab === "chat" && (
          <div className="h-full flex flex-col justify-between space-y-3">
            <div className="space-y-3 flex-1 overflow-y-auto pr-1">
              {messages.length === 0 && (
                <div className="p-4 rounded-xl bg-[#0C1631] border border-slate-800 space-y-3">
                  <p className="text-xs font-medium text-cyan-400">Document-Grounded Assistant</p>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Ask any question about <span className="text-white font-medium">{doc.title}</span>. Answers include page references where available.
                  </p>
                  <div className="space-y-1.5 pt-1">
                    {[
                      "What are the core arguments and conclusions?",
                      "Explain the key technical concepts simply.",
                      "Are there any missing details or contradictions?",
                    ].map((prompt) => (
                      <button
                        key={prompt}
                        onClick={() => handleSendChat(prompt)}
                        className="w-full text-left px-3 py-2 rounded-lg bg-[#070D1E] hover:bg-slate-800/80 border border-slate-800 text-xs text-slate-300 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                      >
                        <span className="truncate">{prompt}</span>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`p-3 rounded-xl text-xs leading-relaxed ${
                    m.role === "user"
                      ? "bg-blue-600/20 border border-blue-500/30 text-white ml-6"
                      : "bg-[#0C1631] border border-slate-800 text-slate-200 mr-2"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-medium text-[11px] text-cyan-400">
                      {m.role === "user" ? "You" : "EREN AI"}
                    </span>
                    {m.role === "assistant" && (
                      <button
                        onClick={() => onSpeakText(m.text)}
                        title="Read response aloud"
                        className="text-slate-400 hover:text-cyan-300 cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="whitespace-pre-wrap">{m.text}</div>
                </div>
              ))}

              {chatLoading && (
                <div className="p-3 rounded-xl bg-[#0C1631] border border-slate-800 flex items-center gap-2 text-xs text-cyan-400">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Analyzing document pages...
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendChat();
              }}
              className="pt-2 border-t border-slate-800/80 flex items-center gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={selectedText ? "Ask about selection or doc..." : "Ask about this document..."}
                className="flex-1 px-3 py-2 rounded-lg bg-[#050A18] border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatInput.trim()}
                className="p-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white transition-colors cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}

        {/* 2. DOCUMENT INTELLIGENCE TAB */}
        {activeTab === "intel" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">Document Intelligence</h3>
                <p className="text-xs text-slate-400">Full structural &amp; logical audit</p>
              </div>
              <button
                onClick={runDocumentAnalysis}
                disabled={intelLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {intelLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Brain className="w-3.5 h-3.5" />}
                {analysis ? "Re-Analyze" : "Analyze Document"}
              </button>
            </div>

            {intelError && (
              <div className="p-3 rounded-lg bg-red-950/50 border border-red-700/50 text-xs text-red-200">
                {intelError}
              </div>
            )}

            {!analysis && !intelLoading && (
              <div className="p-5 rounded-xl bg-[#0C1631] border border-slate-800 text-center space-y-3">
                <Brain className="w-7 h-7 text-cyan-400 mx-auto" />
                <p className="text-xs text-slate-300 leading-relaxed">
                  Automatically extract subject, topics, sections with page refs, definitions, arguments, conclusions, missing gaps, and potential errors.
                </p>
                <button
                  onClick={runDocumentAnalysis}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white transition-colors cursor-pointer"
                >
                  Run Full Intelligence Scan
                </button>
              </div>
            )}

            {analysis && (
              <div className="space-y-4 text-xs">
                <div className="p-3.5 rounded-xl bg-[#0C1631] border border-slate-800 space-y-1.5">
                  <div className="text-cyan-400 font-medium">Subject</div>
                  <div className="text-white font-medium leading-relaxed">{analysis.subject}</div>
                </div>

                <div className="p-3.5 rounded-xl bg-[#0C1631] border border-slate-800 space-y-2">
                  <div className="text-cyan-400 font-medium">Main Topics</div>
                  <ul className="space-y-1 text-slate-300 list-disc list-inside">
                    {analysis.mainTopics.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-3.5 rounded-xl bg-[#0C1631] border border-slate-800 space-y-2">
                  <div className="text-cyan-400 font-medium">Important Sections</div>
                  <div className="space-y-2 divide-y divide-slate-800">
                    {analysis.importantSections.map((sec, i) => (
                      <div key={i} className={i > 0 ? "pt-2" : ""}>
                        <div className="flex items-center justify-between gap-2 text-white font-medium">
                          <span>{sec.title}</span>
                          <span className="font-mono text-[11px] text-cyan-400 shrink-0">{sec.pageRef}</span>
                        </div>
                        <p className="text-slate-400 mt-0.5 leading-relaxed">{sec.summary}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-[#0C1631] border border-slate-800 space-y-2">
                  <div className="text-cyan-400 font-medium">Key Definitions</div>
                  <div className="space-y-2">
                    {analysis.importantDefinitions.map((def, i) => (
                      <div key={i}>
                        <span className="font-semibold text-white">{def.term}</span>{" "}
                        <span className="text-slate-400 font-mono text-[11px]">({def.pageRef})</span>:{" "}
                        <span className="text-slate-300">{def.definition}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-[#0C1631] border border-slate-800 space-y-2">
                  <div className="text-cyan-400 font-medium">Main Arguments &amp; Conclusions</div>
                  <ul className="space-y-1 text-slate-300 list-disc list-inside">
                    {analysis.mainArguments.map((a, i) => (
                      <li key={`arg-${i}`}>{a}</li>
                    ))}
                    {analysis.conclusions.map((c, i) => (
                      <li key={`con-${i}`} className="text-cyan-100">{c}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-3.5 rounded-xl bg-[#0C1631] border border-amber-700/40 space-y-2">
                  <div className="text-amber-300 font-medium">Missing Information &amp; Potential Errors</div>
                  <ul className="space-y-1.5 text-slate-300 list-disc list-inside">
                    {analysis.missingInformation.map((m, i) => (
                      <li key={`miss-${i}`}>{m}</li>
                    ))}
                  </ul>
                  {analysis.potentialErrors.map((err, i) => (
                    <div key={`err-${i}`} className="pt-1.5 border-t border-slate-800">
                      <div className="text-amber-200 font-medium">
                        {err.issue} <span className="font-mono text-[11px]">({err.pageRef})</span>
                      </div>
                      <div className="text-slate-400 mt-0.5">Fix: {err.suggestion}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 3. 4-LEVEL EDITING TAB */}
        {activeTab === "edit" && (
          <div className="space-y-4 text-xs">
            <div>
              <h3 className="text-sm font-semibold text-white">4-Level Editorial Engine</h3>
              <p className="text-slate-400 mt-0.5">
                Propose revisions with Before/After diff and Accept/Reject controls.
              </p>
            </div>

            {/* Scope Selector */}
            <div className="space-y-1.5">
              <label className="text-slate-300 font-medium block">Target Scope</label>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#050A18] border border-slate-800">
                <button
                  onClick={() => setEditScope("selection")}
                  disabled={!selectedText.trim()}
                  className={`py-1.5 rounded-md font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                    editScope === "selection" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white"
                  }`}
                >
                  Selection
                </button>
                <button
                  onClick={() => setEditScope("page")}
                  className={`py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                    editScope === "page" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white"
                  }`}
                >
                  Page {activePageNumber}
                </button>
                <button
                  onClick={() => setEditScope("document")}
                  className={`py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                    editScope === "document" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white"
                  }`}
                >
                  Full Doc
                </button>
              </div>
              {selectedText.trim() && (
                <p className="text-[11px] text-cyan-400 truncate">
                  Selected: &ldquo;{selectedText.trim()}&rdquo;
                </p>
              )}
            </div>

            {/* Level Selector */}
            <div className="space-y-1.5">
              <label className="text-slate-300 font-medium block">Editing Level</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { lvl: 1 as const, title: "Level 1 — Basic", sub: "Grammar, spelling, punctuation" },
                  { lvl: 2 as const, title: "Level 2 — Advanced", sub: "Rewrite, tone, readability" },
                  { lvl: 3 as const, title: "Level 3 — Deep", sub: "Restructure, flow, logic" },
                  { lvl: 4 as const, title: "Level 4 — Pro", sub: "Academic, research, business" },
                ].map((item) => (
                  <button
                    key={item.lvl}
                    onClick={() => {
                      setEditLevel(item.lvl);
                      if (item.lvl === 1) setEditAction("Grammar, spelling, punctuation, and sentence correction");
                      if (item.lvl === 2) setEditAction("Rewrite paragraphs and improve vocabulary and readability");
                      if (item.lvl === 3) setEditAction("Restructure sections, improve arguments, and detect contradictions");
                      if (item.lvl === 4) setEditAction("Publication-grade professional editing");
                    }}
                    className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      editLevel === item.lvl
                        ? "bg-blue-600/20 border-cyan-500/60 text-white"
                        : "bg-[#0C1631] border-slate-800 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <div className="font-semibold">{item.title}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{item.sub}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Level-specific options */}
            {editLevel === 2 && (
              <div className="space-y-2 p-3 rounded-lg bg-[#0C1631] border border-slate-800">
                <label className="text-slate-300 font-medium block">Target Tone</label>
                <select
                  value={editTone}
                  onChange={(e) => setEditTone(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md bg-[#050A18] border border-slate-700 text-white"
                >
                  <option>Professional</option>
                  <option>Academic</option>
                  <option>Executive</option>
                  <option>Concise</option>
                  <option>Accessible</option>
                  <option>Persuasive</option>
                </select>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {["Shorten content", "Expand with clarity", "Improve vocabulary", "Make simpler"].map((act) => (
                    <button
                      key={act}
                      onClick={() => setEditAction(act)}
                      className={`px-2 py-1 rounded text-[11px] border cursor-pointer ${
                        editAction === act
                          ? "bg-cyan-600/20 border-cyan-500 text-cyan-200"
                          : "bg-[#050A18] border-slate-700 text-slate-300"
                      }`}
                    >
                      {act}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {editLevel === 3 && (
              <div className="space-y-2 p-3 rounded-lg bg-[#0C1631] border border-slate-800">
                <label className="text-slate-300 font-medium block">Deep Restructuring Goal</label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "Restructure document flow",
                    "Strengthen arguments & evidence",
                    "Detect & resolve contradictions",
                    "Rewrite section cohesively",
                  ].map((act) => (
                    <button
                      key={act}
                      onClick={() => setEditAction(act)}
                      className={`px-2 py-1 rounded text-[11px] border cursor-pointer ${
                        editAction === act
                          ? "bg-cyan-600/20 border-cyan-500 text-cyan-200"
                          : "bg-[#050A18] border-slate-700 text-slate-300"
                      }`}
                    >
                      {act}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {editLevel === 4 && (
              <div className="space-y-2 p-3 rounded-lg bg-[#0C1631] border border-slate-800">
                <label className="text-slate-300 font-medium block">Professional Standard</label>
                <select
                  value={editDiscipline}
                  onChange={(e) => setEditDiscipline(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md bg-[#050A18] border border-slate-700 text-white"
                >
                  <option>Academic Research Paper</option>
                  <option>Executive Business Report</option>
                  <option>Technical Engineering Specification</option>
                  <option>Legal &amp; Compliance Brief</option>
                </select>
              </div>
            )}

            {editError && (
              <div className="p-2.5 rounded-lg bg-red-950/50 border border-red-700/50 text-red-200">
                {editError}
              </div>
            )}

            <button
              onClick={() => runEditLevel()}
              disabled={editLoading}
              className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {editLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              Run Level {editLevel} Comparison
            </button>
          </div>
        )}

        {/* 4. ADVANCED SUMMARY GENERATOR TAB */}
        {activeTab === "summary" && (
          <div className="space-y-4 text-xs">
            <div>
              <h3 className="text-sm font-semibold text-white">Summary Generator</h3>
              <p className="text-slate-400 mt-0.5">
                Chunked full-document processing covers every page without truncation.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-slate-300 font-medium block">Summary Format</label>
              <div className="grid grid-cols-2 gap-1.5">
                {SUMMARY_MODES.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setSummaryMode(m.id)}
                    className={`px-2.5 py-1.5 rounded-md text-left border transition-colors cursor-pointer ${
                      summaryMode === m.id
                        ? "bg-blue-600/20 border-cyan-500/60 text-white font-medium"
                        : "bg-[#0C1631] border-slate-800 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-slate-300 font-medium block">Summary Length</label>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#050A18] border border-slate-800">
                {(["concise", "balanced", "comprehensive"] as const).map((len) => (
                  <button
                    key={len}
                    onClick={() => setSummaryLength(len)}
                    className={`py-1.5 rounded-md capitalize font-medium transition-colors cursor-pointer ${
                      summaryLength === len ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {len}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={() => runSummary()}
              disabled={summaryLoading}
              className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {summaryLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              Generate Summary
            </button>

            {summaryError && (
              <div className="p-2.5 rounded-lg bg-red-950/50 border border-red-700/50 text-red-200">
                {summaryError}
              </div>
            )}

            {summaryOutput && (
              <div className="p-3.5 rounded-xl bg-[#0C1631] border border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
                  <span className="text-cyan-400 font-mono text-[11px]">
                    {summaryMeta
                      ? `${summaryMeta.pagesCovered} pages · ${summaryMeta.chunksProcessed} chunk(s)`
                      : "Summary Ready"}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => onSpeakText(summaryOutput)}
                      title="Read aloud"
                      className="text-slate-400 hover:text-cyan-300 cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => navigator.clipboard.writeText(summaryOutput)}
                      title="Copy summary"
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      <ClipboardCopy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => onInsertHtmlToDoc(markdownToHtml(summaryOutput))}
                      className="text-[11px] font-medium text-cyan-400 hover:text-cyan-300 cursor-pointer"
                    >
                      Insert
                    </button>
                  </div>
                </div>
                <div className="whitespace-pre-wrap text-slate-200 leading-relaxed">{summaryOutput}</div>
              </div>
            )}
          </div>
        )}

        {/* 5. QUESTION & EXAM GENERATOR TAB */}
        {activeTab === "exam" && (
          <div className="space-y-4 text-xs">
            <div>
              <h3 className="text-sm font-semibold text-white">Question &amp; Exam Engine</h3>
              <p className="text-slate-400 mt-0.5">
                Interactive quizzes, printable exam papers, answer keys &amp; marking schemes.
              </p>
            </div>

            {/* Config */}
            <div className="space-y-2.5 p-3 rounded-xl bg-[#0C1631] border border-slate-800">
              <label className="text-slate-300 font-medium block">Question Types</label>
              <div className="flex flex-wrap gap-1.5">
                {QUESTION_TYPE_OPTIONS.map((qt) => {
                  const active = selectedQTypes.includes(qt.id);
                  return (
                    <button
                      key={qt.id}
                      onClick={() =>
                        setSelectedQTypes((prev) =>
                          active && prev.length > 1
                            ? prev.filter((x) => x !== qt.id)
                            : active
                            ? prev
                            : [...prev, qt.id]
                        )
                      }
                      className={`px-2 py-1 rounded border text-[11px] transition-colors cursor-pointer ${
                        active
                          ? "bg-blue-600/25 border-cyan-500 text-cyan-100"
                          : "bg-[#050A18] border-slate-700 text-slate-400"
                      }`}
                    >
                      {qt.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label className="text-slate-300 font-medium block mb-1">Difficulty</label>
                  <select
                    value={examDifficulty}
                    onChange={(e) =>
                      setExamDifficulty(e.target.value as "Easy" | "Medium" | "Hard" | "Advanced")
                    }
                    className="w-full px-2.5 py-1.5 rounded-md bg-[#050A18] border border-slate-700 text-white"
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                    <option value="Advanced">Advanced</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-300 font-medium block mb-1">
                    Count ({questionCount})
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    value={questionCount}
                    onChange={(e) => setQuestionCount(Math.min(40, Math.max(1, Number(e.target.value) || 5)))}
                    className="w-full px-2.5 py-1.5 rounded-md bg-[#050A18] border border-slate-700 text-white font-mono tabular-nums"
                  />
                </div>
              </div>

              <button
                onClick={() => runExamGenerator()}
                disabled={examLoading}
                className="w-full mt-1 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {examLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <GraduationCap className="w-4 h-4" />
                )}
                Generate {questionCount} Questions
              </button>
            </div>

            {examError && (
              <div className="p-2.5 rounded-lg bg-red-950/50 border border-red-700/50 text-red-200">
                {examError}
              </div>
            )}

            {generatedExam && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-[#050A18] border border-slate-800">
                    {(["quiz", "paper", "key"] as const).map((vm) => (
                      <button
                        key={vm}
                        onClick={() => setExamViewMode(vm)}
                        className={`px-2 py-1 rounded text-[11px] capitalize font-medium cursor-pointer ${
                          examViewMode === vm ? "bg-blue-600 text-white" : "text-slate-400"
                        }`}
                      >
                        {vm === "quiz" ? "Interactive" : vm === "paper" ? "Paper" : "Answer Key"}
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={exportExamPaperPDF}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-cyan-400" />
                    Export PDF
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-[#0C1631] border border-slate-800 space-y-3">
                  <div className="border-b border-slate-800 pb-2">
                    <div className="font-semibold text-white">{generatedExam.examTitle}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {generatedExam.questions.length} questions · {generatedExam.totalMarks} marks
                    </div>
                  </div>

                  {generatedExam.questions.map((q, idx) => (
                    <div key={q.id || idx} className="p-3 rounded-lg bg-[#070D1E] border border-slate-800/80 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-medium text-white">
                          {idx + 1}. {q.question}
                        </span>
                        <span className="font-mono text-[10px] text-cyan-400 shrink-0">
                          {q.marks}m
                        </span>
                      </div>

                      {examViewMode === "quiz" && (
                        <>
                          {q.options && q.options.length > 0 ? (
                            <div className="space-y-1">
                              {q.options.map((opt, oi) => (
                                <label
                                  key={oi}
                                  className={`flex items-center gap-2 p-2 rounded border cursor-pointer transition-colors ${
                                    userAnswers[q.id] === opt
                                      ? "bg-blue-600/20 border-cyan-500 text-white"
                                      : "bg-[#0B1328] border-slate-800 text-slate-300"
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name={`q_${q.id}`}
                                    checked={userAnswers[q.id] === opt}
                                    onChange={() =>
                                      setUserAnswers((prev) => ({ ...prev, [q.id]: opt }))
                                    }
                                  />
                                  <span>{opt}</span>
                                </label>
                              ))}
                            </div>
                          ) : (
                            <textarea
                              rows={2}
                              value={userAnswers[q.id] || ""}
                              onChange={(e) =>
                                setUserAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                              }
                              placeholder="Type your answer..."
                              className="w-full px-2.5 py-1.5 rounded bg-[#050A18] border border-slate-700 text-white"
                            />
                          )}

                          {quizSubmitted && (
                            <div className="p-2 rounded bg-slate-900/90 border border-slate-700 space-y-1">
                              <div className="text-cyan-300 font-medium">
                                Answer: {q.correctAnswer}
                              </div>
                              <div className="text-slate-300">{q.explanation}</div>
                              <div className="text-[11px] text-slate-400">
                                Marking: {q.markingScheme} {q.pageRef ? `· ${q.pageRef}` : ""}
                              </div>
                            </div>
                          )}
                        </>
                      )}

                      {examViewMode === "paper" && q.options && q.options.length > 0 && (
                        <ul className="space-y-0.5 text-slate-300 pl-3">
                          {q.options.map((opt, oi) => (
                            <li key={oi}>
                              {String.fromCharCode(65 + oi)}) {opt}
                            </li>
                          ))}
                        </ul>
                      )}

                      {examViewMode === "key" && (
                        <div className="space-y-1 text-slate-300 pt-1 border-t border-slate-800">
                          <div className="text-cyan-300 font-medium">Answer: {q.correctAnswer}</div>
                          <div>{q.explanation}</div>
                          <div className="text-[11px] text-slate-400">
                            Marking Scheme: {q.markingScheme} {q.pageRef ? `· ${q.pageRef}` : ""}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}

                  {examViewMode === "quiz" && (
                    <div className="flex items-center justify-between gap-2 pt-2">
                      {!quizSubmitted ? (
                        <button
                          onClick={handleSubmitQuiz}
                          className="w-full py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Check className="w-4 h-4" />
                          Submit Quiz &amp; Record Score
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            setQuizSubmitted(false);
                            setUserAnswers({});
                          }}
                          className="w-full py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Retake Practice Quiz
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Score History */}
            {quizAttempts.length > 0 && (
              <div className="p-3 rounded-xl bg-[#0C1631] border border-slate-800 space-y-2">
                <div className="font-medium text-cyan-400">Recent Quiz Progress</div>
                <div className="space-y-1.5">
                  {quizAttempts.slice(0, 5).map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center justify-between text-[11px] text-slate-300 border-b border-slate-800/70 pb-1 last:border-0"
                    >
                      <span className="truncate max-w-[160px]">{att.title}</span>
                      <span className="font-mono tabular-nums text-cyan-300">
                        {att.score}/{att.totalQuestions} ({att.difficulty})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 6. TRANSLATE & OCR TOOLS TAB */}
        {activeTab === "tools" && (
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-[#0C1631] border border-slate-800 space-y-3">
              <div className="flex items-center gap-2 font-semibold text-white">
                <Languages className="w-4 h-4 text-cyan-400" />
                Document Translation
              </div>
              <select
                value={targetLang}
                onChange={(e) => setTargetLang(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg bg-[#050A18] border border-slate-700 text-white"
              >
                <option>Hindi</option>
                <option>Spanish</option>
                <option>French</option>
                <option>German</option>
                <option>Japanese</option>
                <option>Arabic</option>
                <option>Mandarin Chinese</option>
                <option>Portuguese</option>
              </select>
              <button
                onClick={() => runTranslation()}
                disabled={toolsLoading}
                className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium cursor-pointer"
              >
                {toolsLoading ? "Translating..." : `Translate ${selectedText.trim() ? "Selection" : "Document"} to ${targetLang}`}
              </button>
              {translatedOutput && (
                <div className="space-y-2 pt-2 border-t border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="text-cyan-400 font-medium">{targetLang} Output</span>
                    <button
                      onClick={() =>
                        onReplaceDocHtml(markdownToHtml(translatedOutput), `Translated to ${targetLang}`)
                      }
                      className="text-cyan-400 hover:text-cyan-300 font-medium cursor-pointer"
                    >
                      Apply to Document
                    </button>
                  </div>
                  <div className="max-h-60 overflow-y-auto whitespace-pre-wrap text-slate-200 bg-[#050A18] p-2.5 rounded-lg border border-slate-800">
                    {translatedOutput}
                  </div>
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-[#0C1631] border border-slate-800 space-y-3">
              <div className="flex items-center gap-2 font-semibold text-white">
                <ScanText className="w-4 h-4 text-cyan-400" />
                OCR Attachment Extractor
              </div>
              <p className="text-slate-400 leading-relaxed">
                Upload a scanned image or PDF page to extract its text and insert it directly into the active manuscript.
              </p>
              <button
                onClick={() => ocrInputRef.current?.click()}
                disabled={toolsLoading}
                className="w-full py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-medium flex items-center justify-center gap-2 cursor-pointer"
              >
                <FileCheck2 className="w-4 h-4 text-cyan-400" />
                Select Scanned Image or PDF
              </button>
              <input
                ref={ocrInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,.pdf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleQuickOcrFile(f);
                }}
              />
            </div>

            {toolsError && (
              <div className="p-2.5 rounded-lg bg-red-950/50 border border-red-700/50 text-red-200">
                {toolsError}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
