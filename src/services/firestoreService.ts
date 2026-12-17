import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../firebase";
import type {
  DocumentVersion,
  QuizAttempt,
  UserSettings,
  WorkspaceDocument,
} from "../types";

const MAX_CONTENT_LEN = 340000;
const MAX_TITLE_LEN = 240;

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

function toIsoString(val: unknown): string {
  if (val && typeof (val as Timestamp).toDate === "function") {
    return (val as Timestamp).toDate().toISOString();
  }
  if (typeof val === "string") return val;
  return new Date().toISOString();
}

export function splitContentIntoPages(content: string, title: string): WorkspaceDocument["pages"] {
  const pageMarkerSplit = content.split(/<hr[^>]*data-eren-page[^>]*>|---\s*Page\s+\d+\s*---/i);
  if (pageMarkerSplit.length > 1) {
    return pageMarkerSplit
      .map((chunk) => chunk.trim())
      .filter(Boolean)
      .map((chunk, idx) => ({
        pageNumber: idx + 1,
        title: `${title} — Page ${idx + 1}`,
        content: chunk,
      }));
  }
  return [
    {
      pageNumber: 1,
      title,
      content,
    },
  ];
}

export async function fetchUserProfile(uid: string): Promise<UserSettings | null> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}`;
  try {
    const snap = await getDoc(doc(db, "users", safeUid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      displayName: String(d.displayName || "Workspace Member"),
      defaultTone: d.defaultTone || "Professional",
      defaultSummaryLength: d.defaultSummaryLength || "balanced" === d.defaultSummaryLength ? "medium" : d.defaultSummaryLength || "medium",
      ttsVoice: d.ttsVoice || "Kore",
      autoSaveEnabled: Boolean(d.autoSaveEnabled ?? true),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveUserProfile(uid: string, settings: UserSettings, existsBefore: boolean): Promise<void> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}`;
  try {
    const ref = doc(db, "users", safeUid);
    const payload = {
      uid: safeUid,
      displayName: settings.displayName.slice(0, 120) || "EREN User",
      defaultTone: settings.defaultTone,
      defaultSummaryLength: settings.defaultSummaryLength,
      ttsVoice: settings.ttsVoice,
      autoSaveEnabled: Boolean(settings.autoSaveEnabled),
      updatedAt: serverTimestamp(),
    };
    if (!existsBefore) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, existsBefore ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function listUserDocuments(uid: string): Promise<WorkspaceDocument[]> {
  const path = "documents";
  try {
    const q = query(
      collection(db, path),
      where("ownerId", "==", uid),
      orderBy("updatedAt", "desc"),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const title = String(d.title || "Untitled");
      const content = String(d.content || "");
      return {
        id: docSnap.id,
        ownerId: String(d.ownerId),
        title,
        fileType: d.fileType || "doc",
        folder: String(d.folder || "General"),
        content,
        originalContent: String(d.originalContent || content),
        pages: splitContentIntoPages(content, title),
        wordCount: Number(d.wordCount || 0),
        pageCount: Number(d.pageCount || 1),
        tags: Array.isArray(d.tags) ? d.tags.slice(0, 10).map(String) : [],
        analysisSummary: d.analysisSummary ? String(d.analysisSummary) : undefined,
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createCloudDocument(uid: string, docData: WorkspaceDocument): Promise<void> {
  const docId = sanitizeId(docData.id);
  const path = `documents/${docId}`;
  try {
    const safeTags = (docData.tags || [])
      .filter((t) => typeof t === "string" && t.trim().length > 0)
      .slice(0, 10)
      .map((t) => t.trim().slice(0, 40));

    await setDoc(doc(db, "documents", docId), {
      id: docId,
      ownerId: uid,
      title: (docData.title || "Untitled Document").slice(0, MAX_TITLE_LEN),
      fileType: docData.fileType || "doc",
      folder: (docData.folder || "General").slice(0, 80),
      content: (docData.content || "").slice(0, MAX_CONTENT_LEN),
      originalContent: (docData.originalContent || docData.content || "").slice(0, MAX_CONTENT_LEN),
      wordCount: Math.max(0, Math.min(500000, Math.round(docData.wordCount || 0))),
      pageCount: Math.max(1, Math.min(2000, Math.round(docData.pageCount || 1))),
      tags: safeTags,
      ...(docData.analysisSummary ? { analysisSummary: docData.analysisSummary.slice(0, 8000) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCloudDocument(
  uid: string,
  docIdRaw: string,
  patch: Partial<Pick<WorkspaceDocument, "title" | "content" | "wordCount" | "pageCount" | "folder" | "tags" | "analysisSummary">>
): Promise<void> {
  const docId = sanitizeId(docIdRaw);
  const path = `documents/${docId}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.title !== undefined) payload.title = patch.title.slice(0, MAX_TITLE_LEN) || "Untitled";
    if (patch.content !== undefined) payload.content = patch.content.slice(0, MAX_CONTENT_LEN);
    if (patch.wordCount !== undefined) payload.wordCount = Math.max(0, Math.min(500000, Math.round(patch.wordCount)));
    if (patch.pageCount !== undefined) payload.pageCount = Math.max(1, Math.min(2000, Math.round(patch.pageCount)));
    if (patch.folder !== undefined) payload.folder = patch.folder.slice(0, 80) || "General";
    if (patch.tags !== undefined) {
      payload.tags = patch.tags
        .filter((t) => typeof t === "string" && t.trim().length > 0)
        .slice(0, 10)
        .map((t) => t.trim().slice(0, 40));
    }
    if (patch.analysisSummary !== undefined) {
      payload.analysisSummary = patch.analysisSummary.slice(0, 8000);
    }
    void uid;
    await updateDoc(doc(db, "documents", docId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCloudDocument(docIdRaw: string): Promise<void> {
  const docId = sanitizeId(docIdRaw);
  const path = `documents/${docId}`;
  try {
    await deleteDoc(doc(db, "documents", docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function listDocumentVersions(uid: string, docIdRaw: string): Promise<DocumentVersion[]> {
  const docId = sanitizeId(docIdRaw);
  const path = `documents/${docId}/versions`;
  try {
    const q = query(
      collection(db, "documents", docId, "versions"),
      where("ownerId", "==", uid),
      orderBy("createdAt", "desc"),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((s) => {
      const d = s.data();
      return {
        id: s.id,
        ownerId: String(d.ownerId),
        docId: String(d.docId),
        label: String(d.label || "Snapshot"),
        content: String(d.content || ""),
        wordCount: Number(d.wordCount || 0),
        createdAt: toIsoString(d.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createDocumentVersion(uid: string, version: DocumentVersion): Promise<void> {
  const docId = sanitizeId(version.docId);
  const versionId = sanitizeId(version.id);
  const path = `documents/${docId}/versions/${versionId}`;
  try {
    await setDoc(doc(db, "documents", docId, "versions", versionId), {
      id: versionId,
      ownerId: uid,
      docId,
      label: (version.label || "Auto-save").slice(0, 120),
      content: (version.content || "").slice(0, MAX_CONTENT_LEN),
      wordCount: Math.max(0, Math.min(500000, Math.round(version.wordCount || 0))),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listQuizAttempts(uid: string, docIdRaw: string): Promise<QuizAttempt[]> {
  const docId = sanitizeId(docIdRaw);
  const path = `documents/${docId}/quizzes`;
  try {
    const q = query(
      collection(db, "documents", docId, "quizzes"),
      where("ownerId", "==", uid),
      orderBy("createdAt", "desc"),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs.map((s) => {
      const d = s.data();
      return {
        id: s.id,
        ownerId: String(d.ownerId),
        docId: String(d.docId),
        title: String(d.title || "Practice Quiz"),
        difficulty: d.difficulty || "Medium",
        score: Number(d.score || 0),
        totalQuestions: Number(d.totalQuestions || 1),
        createdAt: toIsoString(d.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createQuizAttempt(uid: string, attempt: QuizAttempt): Promise<void> {
  const docId = sanitizeId(attempt.docId);
  const quizId = sanitizeId(attempt.id);
  const path = `documents/${docId}/quizzes/${quizId}`;
  try {
    await setDoc(doc(db, "documents", docId, "quizzes", quizId), {
      id: quizId,
      ownerId: uid,
      docId,
      title: (attempt.title || "Practice Quiz").slice(0, 200),
      difficulty: attempt.difficulty,
      score: Math.max(0, Math.min(200, Math.round(attempt.score))),
      totalQuestions: Math.max(1, Math.min(200, Math.round(attempt.totalQuestions))),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}
