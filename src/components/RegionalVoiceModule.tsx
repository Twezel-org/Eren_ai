import React, { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  FilePlus2,
  Globe2,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  Sparkles,
  Volume2,
  Wand2,
} from "lucide-react";
import type {
  RegionalDetectionResult,
  RegionalVoiceProfile,
  VoiceCommandAction,
  WorkspaceDocument,
} from "../types";

interface RegionalVoiceModuleProps {
  activeDoc: WorkspaceDocument | null;
  regionalVoice: RegionalVoiceProfile;
  onUpdateRegionalVoice: (next: RegionalVoiceProfile) => void;
  onExecuteVoiceAction: (action: VoiceCommandAction) => void;
  onSpeakText: (text: string, localeOverride?: string) => Promise<void>;
  onInsertRegionalText: (htmlSnippet: string, label: string) => void;
}

interface RegionalPreset {
  language: string;
  nativeName: string;
  bcp47Locale: string;
  samplePhrase: string;
}

const REGIONAL_PRESETS: RegionalPreset[] = [
  {
    language: "Hindi",
    nativeName: "हिन्दी",
    bcp47Locale: "hi-IN",
    samplePhrase: "नमस्ते, इस दस्तावेज़ का सारांश हिंदी में तैयार करो।",
  },
  {
    language: "Marathi",
    nativeName: "मराठी",
    bcp47Locale: "mr-IN",
    samplePhrase: "नमस्कार, या दस्तऐवजाचा मुख्य सारांश मराठीत सांगा.",
  },
  {
    language: "Tamil",
    nativeName: "தமிழ்",
    bcp47Locale: "ta-IN",
    samplePhrase: "வணக்கம், இந்த ஆவணத்தின் முக்கிய கருத்துகளைத் தமிழில் சுருக்கமாகக் கூறவும்.",
  },
  {
    language: "Telugu",
    nativeName: "తెలుగు",
    bcp47Locale: "te-IN",
    samplePhrase: "నమస్కారం, ఈ డాక్యుమెంట్ సారాంశాన్ని తెలుగులో చెప్పండి.",
  },
  {
    language: "Bengali",
    nativeName: "বাংলা",
    bcp47Locale: "bn-IN",
    samplePhrase: "নমস্কার, এই নথির মূল সারসংক্ষেপ বাংলায় তৈরি করুন।",
  },
  {
    language: "Gujarati",
    nativeName: "ગુજરાતી",
    bcp47Locale: "gu-IN",
    samplePhrase: "નમસ્તે, આ દસ્તાવેજનો સારાંશ ગુજરાતીમાં આપો.",
  },
  {
    language: "Punjabi",
    nativeName: "ਪੰਜਾਬੀ",
    bcp47Locale: "pa-IN",
    samplePhrase: "ਸਤ ਸ੍ਰੀ ਅਕਾਲ, ਇਸ ਦਸਤਾਵੇਜ਼ ਦਾ ਸਾਰ ਪੰਜਾਬੀ ਵਿੱਚ ਦੱਸੋ।",
  },
  {
    language: "Kannada",
    nativeName: "ಕನ್ನಡ",
    bcp47Locale: "kn-IN",
    samplePhrase: "ನಮಸ್ಕಾರ, ಈ ದಾಖಲೆಯ ಸಾರಾಂಶವನ್ನು ಕನ್ನಡದಲ್ಲಿ ನೀಡಿ.",
  },
  {
    language: "Malayalam",
    nativeName: "മലയാളം",
    bcp47Locale: "ml-IN",
    samplePhrase: "നമസ്കാരം, ഈ രേഖയുടെ സംഗ്രഹം മലയാളത്തിൽ തയ്യാറാക്കൂ.",
  },
  {
    language: "Spanish",
    nativeName: "Español",
    bcp47Locale: "es-ES",
    samplePhrase: "Hola, resume este documento en español con tono profesional.",
  },
];

type TransformMode =
  | "formal_regional"
  | "conversational"
  | "bilingual_bridge"
  | "translate_document_excerpt";

export const RegionalVoiceModule: React.FC<RegionalVoiceModuleProps> = ({
  activeDoc,
  regionalVoice,
  onUpdateRegionalVoice,
  onExecuteVoiceAction,
  onSpeakText,
  onInsertRegionalText,
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sampleInput, setSampleInput] = useState("");
  const [detection, setDetection] = useState<RegionalDetectionResult | null>(null);

  const [transformMode, setTransformMode] = useState<TransformMode>("formal_regional");
  const [targetLang, setTargetLang] = useState(regionalVoice.language);
  const [transforming, setTransforming] = useState(false);
  const [transformedResult, setTransformedResult] = useState<{
    modifiedText: string;
    romanizedGuide: string;
    targetLocale: string;
    adaptationSummary: string;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    setTargetLang(regionalVoice.language);
  }, [regionalVoice.language]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const drawIdleWave = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const bars = 36;
    const barW = canvas.width / bars;
    for (let i = 0; i < bars; i++) {
      const h = 6 + Math.sin(i * 0.45) * 4;
      ctx.fillStyle = "rgba(34, 211, 238, 0.25)";
      ctx.fillRect(i * barW + 2, (canvas.height - h) / 2, Math.max(2, barW - 4), h);
    }
  };

  useEffect(() => {
    if (!isRecording) drawIdleWave();
  }, [isRecording]);

  const startLiveVisualizer = (stream: MediaStream) => {
    try {
      const AudioContextCtor =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioContextCtor();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const render = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const c = canvas.getContext("2d");
        if (!c) return;
        analyser.getByteFrequencyData(dataArray);
        c.clearRect(0, 0, canvas.width, canvas.height);

        const bars = dataArray.length;
        const barW = canvas.width / bars;
        for (let i = 0; i < bars; i++) {
          const val = dataArray[i] / 255;
          const h = Math.max(6, val * (canvas.height - 8));
          c.fillStyle = val > 0.55 ? "#22D3EE" : "#3B82F6";
          c.fillRect(i * barW + 2, (canvas.height - h) / 2, Math.max(3, barW - 4), h);
        }
        rafRef.current = requestAnimationFrame(render);
      };
      render();
    } catch {
      // Waveform visualization optional if WebAudio blocked
    }
  };

  const applyDetectedLanguage = async (result: RegionalDetectionResult) => {
    setDetection(result);
    setSampleInput(result.transcriptNative || sampleInput);
    if (regionalVoice.autoMorph) {
      onUpdateRegionalVoice({
        language: result.detectedLanguage,
        nativeName: result.nativeName,
        bcp47Locale: result.bcp47Locale,
        dialectNote: result.dialectNote,
        autoMorph: true,
      });
      setTargetLang(result.detectedLanguage);
    }
    if (result.adaptedGreeting) {
      await onSpeakText(result.adaptedGreeting, result.bcp47Locale);
    }
  };

  const analyzeRegionalPayload = async (payload: {
    base64Audio?: string;
    mimeType?: string;
    textSample?: string;
  }) => {
    setAnalyzing(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/voice-detect-adapt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          activeDocTitle: activeDoc?.title || "Active Document",
        }),
      });
      const data = (await res.json()) as RegionalDetectionResult & { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not analyze regional speech");
      await applyDetectedLanguage(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to adapt regional language.");
    } finally {
      setAnalyzing(false);
    }
  };

  const startRegionalListening = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      startLiveVisualizer(stream);
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
          audioCtxRef.current.close().catch(() => {});
        }
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        const reader = new FileReader();
        reader.onload = async () => {
          const dataUrl = String(reader.result || "");
          const base64Audio = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
          if (!base64Audio) return;
          await analyzeRegionalPayload({
            base64Audio,
            mimeType: blob.type || "audio/webm",
          });
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setError(
        "Microphone unavailable or denied. You can still type or tap a regional dialect sample below to morph the voice module."
      );
    }
  };

  const stopRegionalListening = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current = null;
    }
    setIsRecording(false);
  };

  const handleTransformLanguage = async () => {
    const source =
      transformMode === "translate_document_excerpt" && activeDoc
        ? activeDoc.content
        : detection?.transcriptNative || sampleInput;
    if (!source.trim()) {
      setError("Speak or enter a regional sample first, or open a document to adapt.");
      return;
    }

    setTransforming(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/voice-modify-language", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceText: source,
          sourceLanguage: detection?.detectedLanguage || regionalVoice.language,
          targetLanguage: targetLang,
          mode: transformMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Language transformation failed");
      setTransformedResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to transform language");
    } finally {
      setTransforming(false);
    }
  };

  return (
    <section className="rounded-2xl eren-surface p-4 sm:p-6 space-y-6 border border-cyan-500/25">
      {/* Module Header & Active Language Morph Status */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-cyan-400 text-xs font-semibold tracking-wide uppercase">
            <AudioLines className="w-4 h-4" />
            Adaptive Regional Voice Resonance
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-white">
            Speak in Any Regional Language — EREN Morphs to Match
          </h2>
          <p className="text-xs text-slate-400 max-w-2xl">
            Listen to regional speech (Hindi, Marathi, Tamil, Telugu, Bengali, Gujarati, Punjabi, Kannada, Malayalam, Spanish, or local dialects). EREN detects the tongue automatically, shifts its voice &amp; replies into that language, and lets you reshape speech or documents across languages.
          </p>
        </div>

        {/* Active Persona Language Badge */}
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[#071128] border border-cyan-500/35 shrink-0">
          <Globe2 className="w-5 h-5 text-cyan-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-[11px] text-slate-400">Active Voice Language</div>
            <div className="text-sm font-semibold text-white truncate">
              {regionalVoice.nativeName} ({regionalVoice.language})
            </div>
            <div className="text-[10px] font-mono text-cyan-300">
              {regionalVoice.bcp47Locale} · {regionalVoice.dialectNote}
            </div>
          </div>
          {regionalVoice.language !== "English" && (
            <button
              onClick={() =>
                onUpdateRegionalVoice({
                  language: "English",
                  nativeName: "English",
                  bcp47Locale: "en-US",
                  dialectNote: "Standard Studio English",
                  autoMorph: regionalVoice.autoMorph,
                })
              }
              title="Reset voice language to English"
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Live Regional Audio Listener & Waveform */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-5 rounded-xl bg-[#060E22] border border-slate-800 p-4 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-200">
              1. Listen &amp; Calibrate Language
            </span>
            <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={regionalVoice.autoMorph}
                onChange={(e) =>
                  onUpdateRegionalVoice({
                    ...regionalVoice,
                    autoMorph: e.target.checked,
                  })
                }
                className="accent-cyan-400 w-3.5 h-3.5"
              />
              Auto-morph on listen
            </label>
          </div>

          <canvas
            ref={canvasRef}
            width={360}
            height={68}
            className="w-full h-[68px] rounded-lg bg-[#040916] border border-slate-800/90"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={isRecording ? stopRegionalListening : startRegionalListening}
              disabled={analyzing}
              className={`flex-1 min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                isRecording
                  ? "bg-red-600 hover:bg-red-500 text-white"
                  : "bg-cyan-600 hover:bg-cyan-500 text-white"
              }`}
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Detecting Regional Voice...
                </>
              ) : isRecording ? (
                <>
                  <MicOff className="w-4 h-4" />
                  Stop &amp; Morph Language
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4" />
                  Listen Regional Speech
                </>
              )}
            </button>
          </div>
        </div>

        {/* Regional Sample Input + Presets */}
        <div className="lg:col-span-7 rounded-xl bg-[#060E22] border border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-200">
              Spoken Regional Input or Quick Dialect Calibration
            </span>
            <button
              onClick={() => analyzeRegionalPayload({ textSample: sampleInput })}
              disabled={analyzing || !sampleInput.trim()}
              className="px-3 py-1.5 min-h-[36px] rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Detect &amp; Adapt
            </button>
          </div>

          <textarea
            rows={2}
            value={sampleInput}
            onChange={(e) => setSampleInput(e.target.value)}
            placeholder="Record regional speech with the mic, or paste/tap any regional phrase to calibrate..."
            className="w-full px-3 py-2 rounded-lg bg-[#040916] border border-slate-700 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
          />

          <div className="flex flex-wrap gap-1.5">
            {REGIONAL_PRESETS.map((preset) => {
              const isCurrent = regionalVoice.language === preset.language;
              return (
                <button
                  key={preset.bcp47Locale}
                  onClick={() => {
                    setSampleInput(preset.samplePhrase);
                    analyzeRegionalPayload({ textSample: preset.samplePhrase });
                  }}
                  disabled={analyzing}
                  className={`px-2.5 py-1.5 min-h-[34px] rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                    isCurrent
                      ? "bg-cyan-600/20 border-cyan-500 text-cyan-200"
                      : "bg-[#0B1632] border-slate-800 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  {preset.nativeName} · {preset.language}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-950/50 border border-red-700/50 text-xs text-red-200">
          {error}
        </div>
      )}

      {/* Detected Regional Analysis + Language Modifier Bridge */}
      {detection && (
        <div className="rounded-xl bg-[#071128] border border-cyan-500/30 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[11px] text-cyan-400 font-medium">
                Detected Regional Speech ({detection.nativeName} · {detection.bcp47Locale})
              </span>
              <p className="text-xs text-slate-300 mt-0.5">{detection.dialectNote}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => onSpeakText(detection.adaptedGreeting, detection.bcp47Locale)}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-cyan-300 cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" />
                Hear Regional Reply
              </button>
              {detection.isCommand && detection.commandAction && (
                <button
                  onClick={() => onExecuteVoiceAction(detection.commandAction!)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Run Command ({detection.commandAction.intent})
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-[#050A18] border border-slate-800 space-y-1">
              <div className="text-[11px] text-slate-400">Native Script Heard</div>
              <div className="text-white font-medium leading-relaxed">{detection.transcriptNative}</div>
            </div>
            <div className="p-3 rounded-lg bg-[#050A18] border border-slate-800 space-y-1">
              <div className="text-[11px] text-slate-400">Phonetic Romanization</div>
              <div className="text-cyan-200 leading-relaxed">{detection.romanized}</div>
            </div>
            <div className="p-3 rounded-lg bg-[#050A18] border border-slate-800 space-y-1">
              <div className="text-[11px] text-slate-400">English Meaning</div>
              <div className="text-slate-200 leading-relaxed">{detection.englishMeaning}</div>
            </div>
          </div>
        </div>
      )}

      {/* Voice Language Modifier & Document Bridge */}
      <div className="rounded-xl bg-[#060E22] border border-slate-800 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-semibold text-white">
              2. Modify &amp; Reshape Language Style
            </h3>
            <p className="text-[11px] text-slate-400">
              Transform your regional speech or active document excerpt into formal prose, natural audio phrasing, or a bilingual bridge.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={transformMode}
              onChange={(e) => setTransformMode(e.target.value as TransformMode)}
              aria-label="Language modification mode"
              className="px-3 py-2 min-h-[40px] rounded-lg bg-[#040916] border border-slate-700 text-xs text-slate-200"
            >
              <option value="formal_regional">Formal Regional Writing</option>
              <option value="conversational">Natural Spoken Voice</option>
              <option value="bilingual_bridge">Bilingual Study Bridge</option>
              <option value="translate_document_excerpt">Adapt Active Document Excerpt</option>
            </select>
            <input
              type="text"
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              placeholder="Target language..."
              aria-label="Target regional language"
              className="w-32 px-3 py-2 min-h-[40px] rounded-lg bg-[#040916] border border-slate-700 text-xs text-white"
            />
            <button
              onClick={handleTransformLanguage}
              disabled={transforming}
              className="px-4 py-2 min-h-[40px] rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              {transforming ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
              Modify Language
            </button>
          </div>
        </div>

        {transformedResult && (
          <div className="p-3.5 rounded-lg bg-[#040916] border border-cyan-500/35 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-cyan-300 font-medium">{transformedResult.adaptationSummary}</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() =>
                    onSpeakText(transformedResult.modifiedText, transformedResult.targetLocale || regionalVoice.bcp47Locale)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-200 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Speak Result
                </button>
                {activeDoc && (
                  <button
                    onClick={() =>
                      onInsertRegionalText(
                        `<blockquote><p>${transformedResult.modifiedText}</p><footer><em>Adapted to ${targetLang} (${transformedResult.romanizedGuide})</em></footer></blockquote><p></p>`,
                        `Inserted ${targetLang} Voice Adaptation`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-medium cursor-pointer"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    Insert into Document
                  </button>
                )}
              </div>
            </div>
            <div className="text-white text-sm leading-relaxed whitespace-pre-wrap">
              {transformedResult.modifiedText}
            </div>
            {transformedResult.romanizedGuide && (
              <div className="text-[11px] text-slate-400">
                Pronunciation guide: {transformedResult.romanizedGuide}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
