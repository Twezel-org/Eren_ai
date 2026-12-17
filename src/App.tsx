import { useEffect, useRef, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import {
  FileEdit,
  FolderOpen,
  Home,
  Image as ImageIcon,
  Mic,
} from "lucide-react";
import { auth, signInWithGoogle, signOutUser } from "./firebase";
import {
  createCloudDocument,
  createDocumentVersion,
  createQuizAttempt,
  deleteCloudDocument,
  fetchUserProfile,
  listDocumentVersions,
  listQuizAttempts,
  listUserDocuments,
  saveUserProfile,
  splitContentIntoPages,
  updateCloudDocument,
} from "./services/firestoreService";
import { countWordsFromHtml, parseUploadedFile } from "./services/documentParser";
import { SAMPLE_DOCUMENTS } from "./data/sampleDocuments";
import type {
  DocumentVersion,
  QuizAttempt,
  RegionalVoiceProfile,
  UserSettings,
  VoiceCommandAction,
  WorkspaceDocument,
  WorkspaceView,
} from "./types";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { DashboardView } from "./components/DashboardView";
import { DocumentLibraryView } from "./components/DocumentLibraryView";
import { WorkspaceEditorView } from "./components/WorkspaceEditorView";
import { ImageStudioView } from "./components/ImageStudioView";
import { DocumentCreationStudioView } from "./components/DocumentCreationStudioView";
import { VoiceCommandCenterView } from "./components/VoiceCommandCenterView";
import { SettingsView } from "./components/SettingsView";
import { PWAInstallButton } from "./components/PWAInstallButton";
import { OfflineIndicator } from "./components/OfflineIndicator";
import type { RightPanelTab } from "./components/RightAIPanel";

const STORAGE_DOCS_KEY = "eren_ai_docs_v1";
const STORAGE_VERSIONS_KEY = "eren_ai_versions_v1";
const STORAGE_QUIZZES_KEY = "eren_ai_quizzes_v1";
const STORAGE_SETTINGS_KEY = "eren_ai_settings_v1";
const STORAGE_REGIONAL_VOICE_KEY = "eren_ai_regional_voice_v1";

const DEFAULT_REGIONAL_VOICE: RegionalVoiceProfile = {
  language: "English",
  nativeName: "English",
  bcp47Locale: "en-US",
  dialectNote: "Standard Studio English",
  autoMorph: true,
};

const DEFAULT_SETTINGS: UserSettings = {
  displayName: "Workspace Member",
  defaultTone: "Professional",
  defaultSummaryLength: "medium",
  ttsVoice: "Kore",
  autoSaveEnabled: true,
};

function loadLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveLocal<T>(key: string, value: T) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function ErenWorkspaceApp() {
  const [view, setView] = useState<WorkspaceView>("dashboard");
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileExistsInCloud, setProfileExistsInCloud] = useState(false);

  const [documents, setDocuments] = useState<WorkspaceDocument[]>(() =>
    loadLocal<WorkspaceDocument[]>(STORAGE_DOCS_KEY, SAMPLE_DOCUMENTS)
  );
  const [activeDocId, setActiveDocId] = useState<string>(
    () => loadLocal<WorkspaceDocument[]>(STORAGE_DOCS_KEY, SAMPLE_DOCUMENTS)[0]?.id || SAMPLE_DOCUMENTS[0].id
  );
  const [versionsByDoc, setVersionsByDoc] = useState<Record<string, DocumentVersion[]>>(() =>
    loadLocal<Record<string, DocumentVersion[]>>(STORAGE_VERSIONS_KEY, {})
  );
  const [quizzesByDoc, setQuizzesByDoc] = useState<Record<string, QuizAttempt[]>>(() =>
    loadLocal<Record<string, QuizAttempt[]>>(STORAGE_QUIZZES_KEY, {})
  );
  const [settings, setSettings] = useState<UserSettings>(() =>
    loadLocal<UserSettings>(STORAGE_SETTINGS_KEY, DEFAULT_SETTINGS)
  );
  const [regionalVoice, setRegionalVoice] = useState<RegionalVoiceProfile>(() =>
    loadLocal<RegionalVoiceProfile>(STORAGE_REGIONAL_VOICE_KEY, DEFAULT_REGIONAL_VOICE)
  );

  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [rightPanelTab, setRightPanelTab] = useState<RightPanelTab>("chat");
  const [editorAiTrigger, setEditorAiTrigger] = useState<{
    type: "summarize" | "edit" | "exam" | "translate" | "explain" | "chat";
    payload?: Record<string, unknown>;
    nonce: number;
  } | null>(null);
  const [imageAiTrigger, setImageAiTrigger] = useState<{
    type: "remove_bg";
    nonce: number;
  } | null>(null);

  // Audio TTS state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const activeDoc =
    documents.find((d) => d.id === activeDocId) || documents[0] || SAMPLE_DOCUMENTS[0];

  // Persist local copies continuously
  useEffect(() => {
    saveLocal(STORAGE_DOCS_KEY, documents);
  }, [documents]);

  useEffect(() => {
    saveLocal(STORAGE_VERSIONS_KEY, versionsByDoc);
  }, [versionsByDoc]);

  useEffect(() => {
    saveLocal(STORAGE_QUIZZES_KEY, quizzesByDoc);
  }, [quizzesByDoc]);

  useEffect(() => {
    saveLocal(STORAGE_SETTINGS_KEY, settings);
  }, [settings]);

  useEffect(() => {
    saveLocal(STORAGE_REGIONAL_VOICE_KEY, regionalVoice);
  }, [regionalVoice]);

  // Firebase Auth listener + Cloud Hydration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfileExistsInCloud(false);
        return;
      }

      try {
        const profile = await fetchUserProfile(nextUser.uid);
        if (profile) {
          setSettings(profile);
          setProfileExistsInCloud(true);
        } else {
          const initial: UserSettings = {
            ...settings,
            displayName: nextUser.displayName || settings.displayName,
          };
          await saveUserProfile(nextUser.uid, initial, false);
          setSettings(initial);
          setProfileExistsInCloud(true);
        }

        const cloudDocs = await listUserDocuments(nextUser.uid);
        if (cloudDocs.length > 0) {
          setDocuments(cloudDocs);
          setActiveDocId(cloudDocs[0].id);
        }
      } catch (err) {
        console.error("Cloud sync bootstrap error:", err);
      }
    });
    return unsub;
  }, []);

  // Load versions & quiz attempts when switching active doc while signed in
  useEffect(() => {
    if (!authReady || !user || !activeDocId) return;
    const targetDoc = documents.find((d) => d.id === activeDocId);
    if (!targetDoc || targetDoc.ownerId !== user.uid) return;

    (async () => {
      try {
        const [vers, qzs] = await Promise.all([
          listDocumentVersions(user.uid, activeDocId),
          listQuizAttempts(user.uid, activeDocId),
        ]);
        if (vers.length > 0) {
          setVersionsByDoc((prev) => ({ ...prev, [activeDocId]: vers }));
        }
        if (qzs.length > 0) {
          setQuizzesByDoc((prev) => ({ ...prev, [activeDocId]: qzs }));
        }
      } catch (err) {
        console.error("Failed loading subcollections:", err);
      }
    })();
  }, [authReady, user, activeDocId]);

  const handleStopSpeaking = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  const handleSpeakText = async (text: string, localeOverride?: string) => {
    handleStopSpeaking();
    const clean = text.trim();
    if (!clean) return;
    const targetLocale = localeOverride || regionalVoice.bcp47Locale || "en-US";
    setIsSpeaking(true);

    try {
      const res = await fetch("/api/ai/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: clean,
          voice: settings.ttsVoice,
          language: targetLocale,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
        if (data.audioBase64) {
          const audio = new Audio(`data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`);
          audioRef.current = audio;
          audio.onended = () => setIsSpeaking(false);
          audio.onerror = () => setIsSpeaking(false);
          await audio.play();
          return;
        }
      }
    } catch {
      // Fallback to browser SpeechSynthesis below
    }

    if ("speechSynthesis" in window) {
      const utter = new SpeechSynthesisUtterance(clean.slice(0, 2500));
      utter.lang = targetLocale;
      utter.onend = () => setIsSpeaking(false);
      utter.onerror = () => setIsSpeaking(false);
      window.speechSynthesis.speak(utter);
    } else {
      setIsSpeaking(false);
    }
  };

  const handleCreateDocument = async (params?: {
    title?: string;
    htmlContent?: string;
    fileType?: WorkspaceDocument["fileType"];
    folder?: string;
    tags?: string[];
    pages?: WorkspaceDocument["pages"];
  }) => {
    const now = new Date().toISOString();
    const id = `doc_${Date.now()}`;
    const title = params?.title || "Untitled Document";
    const content =
      params?.htmlContent ||
      `<h1>${title}</h1><p>Begin drafting here, or use the right AI Intelligence panel to generate structured sections, analyze content, or rewrite across four editorial tiers.</p>`;
    const pages = params?.pages || splitContentIntoPages(content, title);

    const newDoc: WorkspaceDocument = {
      id,
      ownerId: user?.uid || "local",
      title,
      fileType: params?.fileType || "doc",
      folder: params?.folder || "General",
      content,
      originalContent: content,
      pages,
      wordCount: countWordsFromHtml(content),
      pageCount: pages.length,
      tags: params?.tags || [],
      createdAt: now,
      updatedAt: now,
    };

    setDocuments((prev) => [newDoc, ...prev]);
    setActiveDocId(id);
    setView("editor");

    if (user) {
      try {
        await createCloudDocument(user.uid, newDoc);
      } catch (err) {
        console.error("Failed to create cloud doc:", err);
      }
    }
  };

  const handleUploadFile = async (file: File) => {
    try {
      setUploadStatus(`Processing ${file.name}...`);
      const parsed = await parseUploadedFile(file, (msg) => setUploadStatus(msg));
      await handleCreateDocument({
        title: parsed.title,
        htmlContent: parsed.content,
        fileType: parsed.fileType,
        folder: parsed.ocrUsed ? "OCR Imports" : "Uploaded Documents",
        tags: [parsed.fileType.toUpperCase(), ...(parsed.ocrUsed ? ["OCR"] : [])],
        pages: parsed.pages,
      });
    } catch (err) {
      setUploadStatus(
        `Upload error: ${err instanceof Error ? err.message : "Could not parse file"}`
      );
      setTimeout(() => setUploadStatus(null), 4000);
      return;
    }
    setUploadStatus(null);
  };

  const handleCreateSnapshot = async (docId: string, label: string, content: string) => {
    const version: DocumentVersion = {
      id: `ver_${Date.now()}`,
      ownerId: user?.uid || "local",
      docId,
      label,
      content,
      wordCount: countWordsFromHtml(content),
      createdAt: new Date().toISOString(),
    };
    setVersionsByDoc((prev) => ({
      ...prev,
      [docId]: [version, ...(prev[docId] || [])].slice(0, 30),
    }));

    if (user) {
      const targetDoc = documents.find((d) => d.id === docId);
      if (targetDoc && targetDoc.ownerId === user.uid) {
        try {
          await createDocumentVersion(user.uid, version);
        } catch (err) {
          console.error("Failed saving cloud version:", err);
        }
      }
    }
  };

  const handleUpdateDocument = async (
    docId: string,
    patch: Partial<WorkspaceDocument>,
    snapshotLabel?: string
  ) => {
    const now = new Date().toISOString();
    setDocuments((prev) =>
      prev.map((d) => {
        if (d.id !== docId) return d;
        const nextTitle = patch.title ?? d.title;
        const nextContent = patch.content ?? d.content;
        const nextPages =
          patch.content !== undefined
            ? splitContentIntoPages(nextContent, nextTitle)
            : d.pages;
        return {
          ...d,
          ...patch,
          pages: nextPages,
          pageCount: patch.pageCount ?? nextPages.length,
          updatedAt: now,
        };
      })
    );

    if (snapshotLabel && patch.content) {
      await handleCreateSnapshot(docId, snapshotLabel, patch.content);
    }

    if (user) {
      const existing = documents.find((d) => d.id === docId);
      if (existing && existing.ownerId === user.uid) {
        try {
          await updateCloudDocument(user.uid, docId, {
            title: patch.title,
            content: patch.content,
            wordCount: patch.wordCount,
            pageCount: patch.pageCount,
            folder: patch.folder,
            tags: patch.tags,
            analysisSummary: patch.analysisSummary,
          });
        } catch (err) {
          console.error("Failed updating cloud doc:", err);
        }
      }
    }
  };

  const handleDeleteDocument = async (docId: string) => {
    setDocuments((prev) => {
      const remaining = prev.filter((d) => d.id !== docId);
      if (activeDocId === docId && remaining.length > 0) {
        setActiveDocId(remaining[0].id);
      }
      return remaining;
    });
    if (user) {
      const existing = documents.find((d) => d.id === docId);
      if (existing && existing.ownerId === user.uid) {
        try {
          await deleteCloudDocument(docId);
        } catch (err) {
          console.error("Failed deleting cloud doc:", err);
        }
      }
    }
  };

  const handleRecordQuizAttempt = async (
    attempt: Omit<QuizAttempt, "id" | "ownerId" | "createdAt">
  ) => {
    const fullAttempt: QuizAttempt = {
      ...attempt,
      id: `quiz_${Date.now()}`,
      ownerId: user?.uid || "local",
      createdAt: new Date().toISOString(),
    };
    setQuizzesByDoc((prev) => ({
      ...prev,
      [attempt.docId]: [fullAttempt, ...(prev[attempt.docId] || [])].slice(0, 25),
    }));

    if (user) {
      const existing = documents.find((d) => d.id === attempt.docId);
      if (existing && existing.ownerId === user.uid) {
        try {
          await createQuizAttempt(user.uid, fullAttempt);
        } catch (err) {
          console.error("Failed saving quiz attempt:", err);
        }
      }
    }
  };

  const handleExecuteVoiceAction = (action: VoiceCommandAction) => {
    const nonce = Date.now();
    switch (action.intent) {
      case "summarize":
        setView("editor");
        setRightPanelTab("summary");
        setEditorAiTrigger({ type: "summarize", nonce });
        break;
      case "edit_professional":
        setView("editor");
        setRightPanelTab("edit");
        setEditorAiTrigger({
          type: "edit",
          payload: { level: 4, action: "Rewrite professionally with executive polish" },
          nonce,
        });
        break;
      case "edit_simplify":
        setView("editor");
        setRightPanelTab("edit");
        setEditorAiTrigger({
          type: "edit",
          payload: { level: 2, action: "Make this explanation easier and clearer" },
          nonce,
        });
        break;
      case "edit_grammar":
        setView("editor");
        setRightPanelTab("edit");
        setEditorAiTrigger({
          type: "edit",
          payload: { level: 1, action: "Find and fix all grammar, spelling, and punctuation mistakes" },
          nonce,
        });
        break;
      case "generate_questions":
        setView("editor");
        setRightPanelTab("exam");
        setEditorAiTrigger({
          type: "exam",
          payload: {
            count: action.count || 30,
            difficulty: action.difficulty || "Hard",
          },
          nonce,
        });
        break;
      case "explain_selection":
        setView("editor");
        setRightPanelTab("chat");
        setEditorAiTrigger({ type: "explain", nonce });
        break;
      case "translate":
        setView("editor");
        setRightPanelTab("tools");
        setEditorAiTrigger({
          type: "translate",
          payload: { targetLanguage: action.targetLanguage || "Hindi" },
          nonce,
        });
        break;
      case "read_aloud":
        if (activeDoc) {
          handleSpeakText(activeDoc.content.replace(/<[^>]+>/g, " "));
        }
        break;
      case "image_remove_bg":
        setView("image-studio");
        setImageAiTrigger({ type: "remove_bg", nonce });
        break;
      case "create_document":
        setView("create-studio");
        break;
      case "ask_qa":
        setView("editor");
        setRightPanelTab("chat");
        setEditorAiTrigger({
          type: "chat",
          payload: { question: action.topic || action.spokenReply },
          nonce,
        });
        break;
    }
  };

  const handleSaveSettings = async (next: UserSettings) => {
    setSettings(next);
    if (user) {
      await saveUserProfile(user.uid, next, profileExistsInCloud);
      setProfileExistsInCloud(true);
    }
  };

  const navItems: Array<{ id: WorkspaceView; label: string }> = [
    { id: "dashboard", label: "Dashboard" },
    { id: "editor", label: "Workspace" },
    { id: "library", label: "Library" },
    { id: "image-studio", label: "Image Studio" },
    { id: "voice-center", label: "Voice" },
  ];

  const mobileTabItems: Array<{ id: WorkspaceView; label: string; icon: React.ReactNode }> = [
    { id: "dashboard", label: "Home", icon: <Home className="w-5 h-5" /> },
    { id: "editor", label: "Editor", icon: <FileEdit className="w-5 h-5" /> },
    { id: "library", label: "Library", icon: <FolderOpen className="w-5 h-5" /> },
    { id: "image-studio", label: "Images", icon: <ImageIcon className="w-5 h-5" /> },
    { id: "voice-center", label: "Voice", icon: <Mic className="w-5 h-5" /> },
  ];

  return (
    <div className="min-h-screen bg-[#050A18] text-slate-100 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="h-[52px] md:h-[57px] px-4 md:px-6 border-b border-slate-800/90 bg-[#070E21]/95 backdrop-blur-md flex items-center justify-between gap-4 md:gap-8 sticky top-0 z-40">
        {/* Zone 1: Brand Wordmark */}
        <button
          onClick={() => setView("dashboard")}
          className="font-display text-lg font-bold tracking-tight text-white hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] flex items-center"
        >
          EREN AI
        </button>

        {/* Zone 2: 5 Single-Line Navigation Links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setView(item.id)}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer ${
                view === item.id
                  ? "text-cyan-400 border-b-2 border-cyan-400"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Primary Action + Compact Mobile Install */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="md:hidden">
            <PWAInstallButton variant="button" />
          </div>
          <button
            onClick={() => setView("create-studio")}
            className="px-3.5 md:px-4 min-h-[40px] md:min-h-0 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Create Doc
          </button>
        </div>
      </header>

      {/* Main Viewport */}
      <div className="flex-1 pb-20 md:pb-0">
        {view === "dashboard" && (
          <DashboardView
            documents={documents}
            onOpenDocument={(id) => {
              setActiveDocId(id);
              setView("editor");
            }}
            onCreateBlankDocument={() => handleCreateDocument()}
            onUploadFile={handleUploadFile}
            onNavigate={setView}
            uploadStatus={uploadStatus}
          />
        )}

        {view === "library" && (
          <DocumentLibraryView
            documents={documents}
            onOpenDocument={(id) => {
              setActiveDocId(id);
              setView("editor");
            }}
            onCreateBlankDocument={() => handleCreateDocument()}
            onDeleteDocument={handleDeleteDocument}
            onUploadFile={handleUploadFile}
          />
        )}

        {view === "editor" && activeDoc && (
          <WorkspaceEditorView
            doc={activeDoc}
            versions={versionsByDoc[activeDoc.id] || []}
            quizAttempts={quizzesByDoc[activeDoc.id] || []}
            settings={settings}
            onUpdateDocument={handleUpdateDocument}
            onCreateSnapshot={handleCreateSnapshot}
            onRestoreVersion={(docId, content, label) => {
              handleUpdateDocument(
                docId,
                { content, wordCount: countWordsFromHtml(content) },
                label
              );
            }}
            onRecordQuizAttempt={handleRecordQuizAttempt}
            onSpeakText={handleSpeakText}
            rightTab={rightPanelTab}
            onRightTabChange={setRightPanelTab}
            externalTrigger={editorAiTrigger}
          />
        )}

        {view === "image-studio" && (
          <ImageStudioView
            onInsertIntoDocument={(dataUrl, caption) => {
              if (!activeDoc) return;
              const figHtml = `<figure><img src="${dataUrl}" alt="${caption}" /><figcaption>${caption}</figcaption></figure><p></p>`;
              handleUpdateDocument(
                activeDoc.id,
                {
                  content: `${activeDoc.content}\n${figHtml}`,
                  wordCount: countWordsFromHtml(`${activeDoc.content}\n${figHtml}`),
                },
                "Inserted Studio Image"
              );
              setView("editor");
            }}
            externalTrigger={imageAiTrigger}
          />
        )}

        {view === "create-studio" && (
          <DocumentCreationStudioView
            onCreateFromStudio={({ title, htmlContent, tags, folder }) =>
              handleCreateDocument({
                title,
                htmlContent,
                tags,
                folder,
                fileType: "doc",
              })
            }
          />
        )}

        {view === "voice-center" && (
          <VoiceCommandCenterView
            activeDoc={activeDoc}
            regionalVoice={regionalVoice}
            onUpdateRegionalVoice={setRegionalVoice}
            onExecuteVoiceAction={handleExecuteVoiceAction}
            onSpeakText={handleSpeakText}
            onInsertRegionalText={(htmlSnippet, label) => {
              if (!activeDoc) return;
              const nextContent = `${activeDoc.content}\n${htmlSnippet}`;
              handleUpdateDocument(
                activeDoc.id,
                {
                  content: nextContent,
                  wordCount: countWordsFromHtml(nextContent),
                },
                label
              );
              setView("editor");
            }}
            isSpeaking={isSpeaking}
            onStopSpeaking={handleStopSpeaking}
          />
        )}

        {view === "settings" && (
          <SettingsView
            settings={settings}
            user={user}
            onSaveSettings={handleSaveSettings}
            onSignIn={async () => {
              await signInWithGoogle();
            }}
            onSignOut={async () => {
              await signOutUser();
            }}
          />
        )}
      </div>

      {/* Fixed Thumb-Zone Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#070E21]/95 backdrop-blur-md border-t border-slate-800/90 pb-safe"
      >
        <div className="grid grid-cols-5 h-16 px-1">
          {mobileTabItems.map((tab) => {
            const active = view === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setView(tab.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active ? "text-cyan-400" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {tab.icon}
                <span className="text-[10px] font-medium leading-none">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ErenWorkspaceApp />
    </ErrorBoundary>
  );
}
