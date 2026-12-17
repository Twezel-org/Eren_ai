import React, { useState } from "react";
import { ArrowRight, CheckSquare, FileText, Loader2, Sparkles, Wand2 } from "lucide-react";

interface DocumentCreationStudioViewProps {
  onCreateFromStudio: (payload: {
    title: string;
    htmlContent: string;
    tags: string[];
    folder: string;
  }) => void;
}

const TEMPLATES = [
  { id: "School Assignment", label: "School Assignment", folder: "Assignments" },
  { id: "Study Notes", label: "Study Notes", folder: "Study Notes" },
  { id: "Research Paper", label: "Research Paper", folder: "Research" },
  { id: "Business Report", label: "Business Report", folder: "Business Reports" },
  { id: "Resume", label: "Resume / CV", folder: "Career" },
  { id: "Project Proposal", label: "Project Proposal", folder: "Proposals" },
  { id: "Formal Letter", label: "Formal Letter", folder: "Correspondence" },
  { id: "Worksheet", label: "Worksheet", folder: "Education" },
  { id: "Question Paper", label: "Question Paper", folder: "Assessments" },
  { id: "Meeting Notes", label: "Meeting Notes", folder: "Operations" },
];

export const DocumentCreationStudioView: React.FC<DocumentCreationStudioViewProps> = ({
  onCreateFromStudio,
}) => {
  const [selectedTemplate, setSelectedTemplate] = useState(TEMPLATES[0].id);
  const [topic, setTopic] = useState("");
  const [instructions, setInstructions] = useState("");
  const [tone, setTone] = useState("Professional");
  const [includeTables, setIncludeTables] = useState(true);
  const [includeDiagram, setIncludeDiagram] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    title: string;
    htmlContent: string;
    tags: string[];
  } | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/create-doc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template: selectedTemplate,
          topic,
          instructions,
          tone,
          includeTables,
          includeDiagram,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Document generation failed");
      setPreview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to generate document");
    } finally {
      setLoading(false);
    }
  };

  const activeFolder =
    TEMPLATES.find((t) => t.id === selectedTemplate)?.folder || "Generated Documents";

  return (
    <div className="max-w-7xl mx-auto px-6 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Document Creation Studio</h1>
        <p className="text-sm text-slate-400 mt-1">
          Generate structured manuscripts with headings, tables, lists, and conceptual diagrams from natural instructions.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Configuration Column */}
        <form
          onSubmit={handleGenerate}
          className="lg:col-span-5 rounded-2xl eren-surface p-6 space-y-5"
        >
          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-300 block">
              Select Document Template
            </label>
            <div className="grid grid-cols-2 gap-2">
              {TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTemplate(t.id)}
                  className={`text-left px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                    selectedTemplate === t.id
                      ? "bg-blue-600/20 border-cyan-500 text-white font-medium"
                      : "bg-[#050A18] border-slate-800 text-slate-300 hover:border-slate-700"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300 block">
              Subject / Topic
            </label>
            <input
              type="text"
              required
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={`e.g., ${
                selectedTemplate === "Resume"
                  ? "Senior Full-Stack AI Engineer CV"
                  : selectedTemplate === "Research Paper"
                  ? "Solid-State Battery Thermal Runaway Mitigation"
                  : "Renewable Microgrid Architecture for Rural Campuses"
              }`}
              className="w-full px-3 py-2 rounded-lg bg-[#050A18] border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300 block">
              Detailed Instructions &amp; Sections
            </label>
            <textarea
              rows={3}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Specify audience, length, required sections, metrics, or citations..."
              className="w-full px-3 py-2 rounded-lg bg-[#050A18] border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-300 block mb-1">Tone</label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#050A18] border border-slate-700 text-xs text-white"
              >
                <option>Professional</option>
                <option>Academic</option>
                <option>Executive</option>
                <option>Concise</option>
                <option>Instructional</option>
              </select>
            </div>
            <div className="flex flex-col justify-end space-y-2 text-xs text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeTables}
                  onChange={(e) => setIncludeTables(e.target.checked)}
                />
                <span>Include tables</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeDiagram}
                  onChange={(e) => setIncludeDiagram(e.target.checked)}
                />
                <span>Include SVG diagram</span>
              </label>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-950/50 border border-red-700/50 text-xs text-red-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !topic.trim()}
            className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
            Generate Structured Document
          </button>
        </form>

        {/* Live Document Preview Column */}
        <div className="lg:col-span-7 rounded-2xl eren-surface overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <FileText className="w-4 h-4 text-cyan-400" />
              {preview ? preview.title : "Live Document Preview"}
            </div>
            {preview && (
              <button
                onClick={() =>
                  onCreateFromStudio({
                    title: preview.title,
                    htmlContent: preview.htmlContent,
                    tags: preview.tags,
                    folder: activeFolder,
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open in Workspace Editor
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="p-6 bg-[#060C1D] min-h-[540px] max-h-[75vh] overflow-y-auto">
            {!preview && !loading && (
              <div className="h-[460px] flex flex-col items-center justify-center text-center space-y-3">
                <Sparkles className="w-8 h-8 text-cyan-400/80" />
                <p className="text-sm text-slate-300 max-w-md">
                  Choose a template and describe your topic on the left. EREN AI will assemble a formatted document ready for editing and export.
                </p>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>10 templates · Structured headings &amp; tables</span>
                </div>
              </div>
            )}

            {loading && (
              <div className="h-[460px] flex flex-col items-center justify-center space-y-3 text-cyan-400">
                <Loader2 className="w-7 h-7 animate-spin" />
                <p className="text-sm">Composing structured {selectedTemplate}...</p>
              </div>
            )}

            {preview && !loading && (
              <div
                className="eren-doc-paper rounded-xl p-8 sm:p-10 shadow-xl"
                dangerouslySetInnerHTML={{ __html: preview.htmlContent }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
