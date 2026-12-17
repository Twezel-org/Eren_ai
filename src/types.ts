export type WorkspaceView =
  | "dashboard"
  | "editor"
  | "library"
  | "image-studio"
  | "create-studio"
  | "voice-center"
  | "settings";

export type DocumentFileType =
  | "doc"
  | "pdf"
  | "docx"
  | "txt"
  | "md"
  | "pptx"
  | "image";

export interface DocumentPage {
  pageNumber: number;
  title: string;
  content: string; // HTML or plain text for that page
  thumbnailDataUrl?: string;
}

export interface DocumentVersion {
  id: string;
  ownerId: string;
  docId: string;
  label: string;
  content: string;
  wordCount: number;
  createdAt: string;
}

export interface DocumentAnalysis {
  subject: string;
  mainTopics: string[];
  importantSections: Array<{ title: string; pageRef: string; summary: string }>;
  keyInformation: string[];
  importantDefinitions: Array<{ term: string; definition: string; pageRef: string }>;
  mainArguments: string[];
  conclusions: string[];
  missingInformation: string[];
  potentialErrors: Array<{ issue: string; suggestion: string; pageRef: string }>;
}

export interface WorkspaceDocument {
  id: string;
  ownerId: string;
  title: string;
  fileType: DocumentFileType;
  folder: string;
  content: string;
  originalContent: string;
  pages: DocumentPage[];
  wordCount: number;
  pageCount: number;
  tags: string[];
  analysis?: DocumentAnalysis;
  analysisSummary?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EditSuggestionChange {
  original: string;
  revised: string;
  reason: string;
  status?: "pending" | "accepted" | "rejected";
}

export interface EditSuggestionResult {
  editedText: string;
  summaryRationale: string;
  changes: EditSuggestionChange[];
  sourceText: string;
  scope: "selection" | "paragraph" | "page" | "document";
  level: 1 | 2 | 3 | 4;
}

export interface ExamQuestion {
  id: string;
  type: string;
  difficulty: string;
  question: string;
  options?: string[];
  correctAnswer: string;
  explanation: string;
  marks: number;
  markingScheme: string;
  pageRef?: string;
}

export interface GeneratedExam {
  examTitle: string;
  instructions: string;
  totalMarks: number;
  questions: ExamQuestion[];
}

export interface QuizAttempt {
  id: string;
  ownerId: string;
  docId: string;
  title: string;
  difficulty: "Easy" | "Medium" | "Hard" | "Advanced";
  score: number;
  totalQuestions: number;
  createdAt: string;
}

export interface UserSettings {
  displayName: string;
  defaultTone: "Professional" | "Academic" | "Executive" | "Concise" | "Accessible";
  defaultSummaryLength: "short" | "medium" | "detailed";
  ttsVoice: "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";
  autoSaveEnabled: boolean;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
}

export interface VoiceCommandAction {
  intent:
    | "summarize"
    | "edit_professional"
    | "edit_simplify"
    | "edit_grammar"
    | "generate_questions"
    | "explain_selection"
    | "translate"
    | "read_aloud"
    | "image_remove_bg"
    | "create_document"
    | "ask_qa";
  count?: number;
  difficulty?: string;
  targetLanguage?: string;
  topic?: string;
  spokenReply: string;
  requiresConfirmation: boolean;
  confirmationPrompt?: string;
}

export interface RegionalVoiceProfile {
  language: string;
  nativeName: string;
  bcp47Locale: string;
  dialectNote: string;
  autoMorph: boolean;
}

export interface RegionalDetectionResult {
  detectedLanguage: string;
  nativeName: string;
  bcp47Locale: string;
  dialectNote: string;
  transcriptNative: string;
  romanized: string;
  englishMeaning: string;
  adaptedGreeting: string;
  isCommand: boolean;
  commandAction?: VoiceCommandAction;
}

