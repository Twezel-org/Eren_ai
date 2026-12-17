import React, { useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Loader2,
  Mic,
  MicOff,
  Play,
  Square,
  Volume2,
  X,
} from "lucide-react";
import type {
  RegionalVoiceProfile,
  VoiceCommandAction,
  WorkspaceDocument,
} from "../types";
import { RegionalVoiceModule } from "./RegionalVoiceModule";

interface VoiceCommandCenterViewProps {
  activeDoc: WorkspaceDocument | null;
  regionalVoice: RegionalVoiceProfile;
  onUpdateRegionalVoice: (next: RegionalVoiceProfile) => void;
  onExecuteVoiceAction: (action: VoiceCommandAction) => void;
  onSpeakText: (text: string, localeOverride?: string) => Promise<void>;
  onInsertRegionalText: (htmlSnippet: string, label: string) => void;
  isSpeaking: boolean;
  onStopSpeaking: () => void;
}

const EXAMPLE_COMMANDS = [
  "Summarize this document.",
  "Rewrite this paragraph professionally.",
  "Make this explanation easier.",
  "Generate 30 difficult questions.",
  "Explain the selected section.",
  "Translate this document into Hindi.",
  "Find all grammar mistakes.",
  "Read this document aloud.",
  "Remove the background from this image.",
];

export const VoiceCommandCenterView: React.FC<VoiceCommandCenterViewProps> = ({
  activeDoc,
  regionalVoice,
  onUpdateRegionalVoice,
  onExecuteVoiceAction,
  onSpeakText,
  onInsertRegionalText,
  isSpeaking,
  onStopSpeaking,
}) => {
  const [voiceMode, setVoiceMode] = useState<"regional" | "commands">("regional");
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<
    Array<{ id: string; command: string; reply: string; intent: string }>
  >([]);
  const [pendingConfirm, setPendingConfirm] = useState<VoiceCommandAction | null>(null);

  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const startListening = async () => {
    setError(null);
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: (e: { error: string }) => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: (e: { error: string }) => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };

    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;

    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.lang = regionalVoice.bcp47Locale || "en-US";
        rec.interimResults = true;
        rec.continuous = true;
        rec.onresult = (event) => {
          let text = "";
          for (let i = 0; i < event.results.length; i++) {
            text += event.results[i][0].transcript + " ";
          }
          setTranscript(text.trim());
        };
        rec.onerror = (ev) => {
          setError(`Speech recognition error: ${ev.error}`);
          setIsListening(false);
        };
        rec.onend = () => {
          setIsListening(false);
        };
        recognitionRef.current = rec;
        rec.start();
        setIsListening(true);
        return;
      } catch {
        // Fallback to MediaRecorder + Gemini Transcribe
      }
    }

    // Fallback: record audio and transcribe via Gemini 3.5 Transcribe
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        const reader = new FileReader();
        reader.onload = async () => {
          const dataUrl = String(reader.result || "");
          const base64Audio = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
          setProcessing(true);
          try {
            const res = await fetch("/api/ai/transcribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                base64Audio,
                mimeType: "audio/webm",
                languageHint: regionalVoice.language,
              }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Transcription failed");
            setTranscript(data.transcript || "");
          } catch (err) {
            setError(err instanceof Error ? err.message : "Audio transcription failed");
          } finally {
            setProcessing(false);
          }
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsListening(true);
    } catch {
      setError("Microphone permission denied or unavailable in this browser.");
    }
  };

  const stopListening = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current = null;
    }
    setIsListening(false);
  };

  const runVoiceCommand = async (cmdOverride?: string) => {
    const cmdText = (cmdOverride ?? transcript).trim();
    if (!cmdText) return;
    if (cmdOverride) setTranscript(cmdOverride);
    setProcessing(true);
    setError(null);

    try {
      const res = await fetch("/api/ai/voice-command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: cmdText,
          hasSelection: false,
          docTitle: activeDoc?.title || "Active Document",
          activeView: "voice-center",
          activeLanguage: regionalVoice.language,
        }),
      });
      const action = (await res.json()) as VoiceCommandAction & { error?: string };
      if (!res.ok) throw new Error(action.error || "Voice command routing failed");

      setHistory((prev) => [
        {
          id: `vc_${Date.now()}`,
          command: cmdText,
          reply: action.spokenReply,
          intent: action.intent,
        },
        ...prev,
      ]);

      await onSpeakText(action.spokenReply, regionalVoice.bcp47Locale);

      if (action.requiresConfirmation) {
        setPendingConfirm(action);
      } else {
        onExecuteVoiceAction(action);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process voice command");
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-6 sm:space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Voice Studio &amp; Command Center</h1>
          <p className="text-sm text-slate-400 mt-1">
            Listen to any regional language to morph EREN&apos;s voice, or issue multilingual workspace commands.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-[#081024] border border-slate-800 p-1">
            <button
              onClick={() => setVoiceMode("regional")}
              className={`px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                voiceMode === "regional"
                  ? "bg-cyan-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Regional Language Morph
            </button>
            <button
              onClick={() => setVoiceMode("commands")}
              className={`px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                voiceMode === "commands"
                  ? "bg-blue-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Voice Commands ({regionalVoice.nativeName})
            </button>
          </div>
          {isSpeaking && (
            <button
              onClick={onStopSpeaking}
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-red-600/20 border border-red-500/50 text-red-200 text-xs font-medium cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Stop Audio
            </button>
          )}
        </div>
      </div>

      {voiceMode === "regional" ? (
        <RegionalVoiceModule
          activeDoc={activeDoc}
          regionalVoice={regionalVoice}
          onUpdateRegionalVoice={onUpdateRegionalVoice}
          onExecuteVoiceAction={onExecuteVoiceAction}
          onSpeakText={onSpeakText}
          onInsertRegionalText={onInsertRegionalText}
        />
      ) : (
        <>
          {/* Microphone & Editable Transcription Card */}
      <section className="rounded-2xl eren-surface p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <button
            onClick={isListening ? stopListening : startListening}
            className={`w-20 h-20 rounded-full flex items-center justify-center transition-all shrink-0 cursor-pointer ${
              isListening
                ? "bg-red-600 hover:bg-red-500 ring-4 ring-red-500/30 text-white"
                : "bg-blue-600 hover:bg-blue-500 ring-4 ring-cyan-500/20 text-white"
            }`}
            aria-label={isListening ? "Stop microphone" : "Start microphone"}
          >
            {isListening ? <MicOff className="w-8 h-8" /> : <Mic className="w-8 h-8" />}
          </button>

          <div className="flex-1 w-full space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-cyan-400">
                {isListening
                  ? "Listening — speak your command naturally..."
                  : "Editable Command Transcript"}
              </span>
              {activeDoc && (
                <span className="text-slate-400 truncate max-w-xs">
                  Context: <strong className="text-slate-200">{activeDoc.title}</strong>
                </span>
              )}
            </div>

            <textarea
              rows={2}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder='Click the microphone to speak, or type/edit a command such as "Summarize this document."'
              className="w-full px-4 py-2.5 rounded-xl bg-[#050A18] border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => runVoiceCommand()}
                  disabled={processing || !transcript.trim()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-xs font-medium text-white cursor-pointer"
                >
                  {processing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  Execute Command
                </button>
                {transcript && (
                  <button
                    onClick={() => setTranscript("")}
                    className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <span className="text-[11px] text-slate-400">
                Destructive edits ask for confirmation before modifying content.
              </span>
            </div>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-950/50 border border-red-700/50 text-xs text-red-200">
            {error}
          </div>
        )}
      </section>

      {/* Confirmation Gate */}
      {pendingConfirm && (
        <section className="rounded-xl bg-amber-950/30 border border-amber-500/50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-white">Confirm Workspace Action</h2>
              <p className="text-xs text-amber-100/90 mt-1">
                {pendingConfirm.confirmationPrompt ||
                  `Proceed with "${pendingConfirm.intent}" on the active workspace?`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setPendingConfirm(null)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" /> Cancel
            </button>
            <button
              onClick={() => {
                onExecuteVoiceAction(pendingConfirm);
                setPendingConfirm(null);
              }}
              className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" /> Confirm &amp; Run
            </button>
          </div>
        </section>
      )}

      {/* Quick Spoken Command Library */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-white">Quick Voice Commands</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {EXAMPLE_COMMANDS.map((cmd) => (
            <button
              key={cmd}
              onClick={() => runVoiceCommand(cmd)}
              disabled={processing}
              className="text-left p-4 rounded-xl eren-surface hover:border-cyan-500/50 transition-colors flex items-center justify-between gap-3 cursor-pointer"
            >
              <span className="text-xs font-medium text-slate-200">&ldquo;{cmd}&rdquo;</span>
              <Volume2 className="w-4 h-4 text-cyan-400 shrink-0" />
            </button>
          ))}
        </div>
      </section>

      {/* Command Log */}
      {history.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-white">Recent Voice Interactions</h2>
          <div className="rounded-xl eren-surface divide-y divide-slate-800/80">
            {history.map((item) => (
              <div key={item.id} className="p-4 flex items-start justify-between gap-4 text-xs">
                <div className="space-y-1">
                  <div className="font-medium text-white">&ldquo;{item.command}&rdquo;</div>
                  <div className="text-cyan-300">{item.reply}</div>
                </div>
                <button
                  onClick={() => onSpeakText(item.reply, regionalVoice.bcp47Locale)}
                  className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 shrink-0 cursor-pointer"
                  title="Replay spoken response"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
        </>
      )}
    </div>
  );
};
