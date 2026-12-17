import express from "express";
import http from "http";
import path from "path";
import fs from "fs";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";
import { createServer as createViteServer } from "vite";

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    timeout: 120_000,
    headers: { "User-Agent": "aistudio-build" },
  },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    timeout: 120_000,
    headers: { "User-Agent": "aistudio-build" },
  },
});

const TEXT_MODEL = "gemini-4-hydrogen";
const TRANSCRIBE_MODEL = "gemini-3.5-transcribe";
const TTS_MODEL = "gemini-3.8-flash-lite-tts";

function ensureApiKey() {
  if (!process.env.GEMINI_API_KEY) {
    const err = new Error("GEMINI_API_KEY is not configured in server environment.");
    (err as Error & { status?: number }).status = 500;
    throw err;
  }
}

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes("429") ||
        msg.includes("503") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("ECONNRESET") ||
        msg.includes("timeout");
      if (!isTransient || attempt === retries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 700 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

function sendAiError(res: express.Response, err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  let status = 500;
  if (message.includes("API_KEY_INVALID") || message.includes("400")) status = 400;
  if (message.includes("PERMISSION_DENIED") || message.includes("403")) status = 403;
  if (message.includes("NOT_FOUND") || message.includes("404")) status = 404;
  if (message.includes("RESOURCE_EXHAUSTED") || message.includes("429")) status = 429;
  console.error("[EREN AI Server Error]:", message);
  res.status(status).json({ error: message });
}

function splitIntoChunks(text: string, maxChunkChars = 28000): string[] {
  const normalized = text.trim();
  if (normalized.length <= maxChunkChars) return [normalized];
  const paragraphs = normalized.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = "";
  for (const para of paragraphs) {
    if (current.length + para.length + 2 > maxChunkChars && current.length > 0) {
      chunks.push(current.trim());
      current = para;
    } else {
      current += (current ? "\n\n" : "") + para;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  // Handle single huge paragraph fallback
  const finalChunks: string[] = [];
  for (const c of chunks) {
    if (c.length <= maxChunkChars) {
      finalChunks.push(c);
    } else {
      for (let i = 0; i < c.length; i += maxChunkChars) {
        finalChunks.push(c.slice(i, i + maxChunkChars));
      }
    }
  }
  return finalChunks;
}

function stripHtmlForAi(htmlOrText: string): string {
  return htmlOrText
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<\/(p|div|h1|h2|h3|h4|li|tr|blockquote)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "50mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "eren-ai" });
  });

  // 1. Document Intelligence Analysis
  app.post("/api/ai/analyze", async (req, res) => {
    try {
      ensureApiKey();
      const { title, content, pages } = req.body as {
        title?: string;
        content?: string;
        pages?: Array<{ pageNumber: number; text: string }>;
      };
      const rawText =
        pages && pages.length > 0
          ? pages.map((p) => `[Page ${p.pageNumber}]\n${stripHtmlForAi(p.text)}`).join("\n\n")
          : stripHtmlForAi(content || "");

      if (!rawText) {
        return res.status(400).json({ error: "Document content is empty." });
      }

      const chunks = splitIntoChunks(rawText, 30000);
      let combinedMaterial = rawText;

      if (chunks.length > 1) {
        const partials = await Promise.all(
          chunks.map(async (chunk, idx) => {
            const inter = await withRetry(() =>
              ai.interactions.create({
                model: TEXT_MODEL,
                system_instruction:
                  "You extract exhaustive structured intelligence notes from document segments. Preserve exact page references, definitions, claims, gaps, and potential errors.",
                input: `Document Title: ${title || "Untitled"}\nSegment ${idx + 1} of ${chunks.length}:\n\n${chunk}`,
                generation_config: { thinking_level: "low" },
                store: false,
              })
            );
            return `--- Segment ${idx + 1} Notes ---\n${inter.output_text || ""}`;
          })
        );
        combinedMaterial = partials.join("\n\n");
      }

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          system_instruction:
            "You are EREN AI Document Intelligence. Analyze the entire document and identify its subject, main topics, important sections with page references, key information, definitions, main arguments, conclusions, missing information/gaps, and potential errors or contradictions.",
          input: `Analyze this document titled "${title || "Untitled Document"}":\n\n${combinedMaterial}`,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                subject: { type: "string" },
                mainTopics: { type: "array", items: { type: "string" } },
                importantSections: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      title: { type: "string" },
                      pageRef: { type: "string" },
                      summary: { type: "string" },
                    },
                    required: ["title", "pageRef", "summary"],
                  },
                },
                keyInformation: { type: "array", items: { type: "string" } },
                importantDefinitions: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      term: { type: "string" },
                      definition: { type: "string" },
                      pageRef: { type: "string" },
                    },
                    required: ["term", "definition", "pageRef"],
                  },
                },
                mainArguments: { type: "array", items: { type: "string" } },
                conclusions: { type: "array", items: { type: "string" } },
                missingInformation: { type: "array", items: { type: "string" } },
                potentialErrors: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      issue: { type: "string" },
                      suggestion: { type: "string" },
                      pageRef: { type: "string" },
                    },
                    required: ["issue", "suggestion", "pageRef"],
                  },
                },
              },
              required: [
                "subject",
                "mainTopics",
                "importantSections",
                "keyInformation",
                "importantDefinitions",
                "mainArguments",
                "conclusions",
                "missingInformation",
                "potentialErrors",
              ],
            },
          },
          store: false,
        })
      );

      const parsed = JSON.parse(interaction.output_text || "{}");
      res.json({ analysis: parsed, chunksProcessed: chunks.length });
    } catch (err) {
      sendAiError(res, err);
    }
  });

  // 2. Conversational Document-Grounded Q&A
  app.post("/api/ai/chat", async (req, res) => {
    try {
      ensureApiKey();
      const { question, title, content, pages, history } = req.body as {
        question: string;
        title?: string;
        content?: string;
        pages?: Array<{ pageNumber: number; text: string }>;
        history?: Array<{ role: "user" | "assistant"; text: string }>;
      };
      if (!question?.trim()) {
        return res.status(400).json({ error: "Question is required." });
      }

      const docContext =
        pages && pages.length > 0
          ? pages.map((p) => `[Page ${p.pageNumber}]\n${stripHtmlForAi(p.text)}`).join("\n\n")
          : stripHtmlForAi(content || "");

      const historyText = (history || [])
        .slice(-8)
        .map((m) => `${m.role === "user" ? "User" : "EREN AI"}: ${m.text}`)
        .join("\n");

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          system_instruction:
            "You are EREN AI, a rigorous document intelligence assistant. Answer the user's question strictly grounded in the provided document. Cite specific page numbers in brackets like [Page 1] or [Page 2] wherever possible. If the document does not contain the answer, state that clearly instead of fabricating facts.",
          input: `Document Title: ${title || "Untitled"}\n\nDocument Contents:\n${docContext.slice(0, 80000)}\n\n${historyText ? `Recent Conversation:\n${historyText}\n\n` : ""}User Question: ${question}`,
          store: false,
        })
      );

      res.json({ answer: interaction.output_text || "" });
    } catch (err) {
      sendAiError(res, err);
    }
  });

  // 3. 4-Level Document Editing Engine
  app.post("/api/ai/edit", async (req, res) => {
    try {
      ensureApiKey();
      const { text, level, action, tone, discipline, scopeLabel } = req.body as {
        text: string;
        level: 1 | 2 | 3 | 4;
        action: string;
        tone?: string;
        discipline?: string;
        scopeLabel?: string;
      };

      const cleanText = stripHtmlForAi(text || "");
      if (!cleanText) {
        return res.status(400).json({ error: "No text provided to edit." });
      }

      const levelGuidance: Record<number, string> = {
        1: "LEVEL 1 (BASIC): Fix grammar, spelling, punctuation, and sentence mechanics while preserving the author's exact voice and structure.",
        2: `LEVEL 2 (ADVANCED): Rewrite for elevated vocabulary, clarity, and readability. Requested action: ${action}. Target tone: ${tone || "Clear & Polished"}.`,
        3: `LEVEL 3 (DEEP): Perform structural and argumentative editing—rewrite sections for logical flow, resolve contradictions, strengthen claims, and improve organization. Focus: ${action}.`,
        4: `LEVEL 4 (PROFESSIONAL): Apply publication-grade ${discipline || "Executive / Academic"} standards for precision, terminology, formality, and authoritative polish. Focus: ${action}.`,
      };

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          system_instruction:
            "You are EREN AI's precision editorial engine. Return a polished revision of the provided text along with a concise list of specific line-level changes so the user can review before-and-after differences and accept or reject them.",
          input: `${levelGuidance[level] || levelGuidance[1]}\nScope: ${scopeLabel || "Selection"}\n\nSource Text:\n${cleanText}`,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                editedText: { type: "string" },
                summaryRationale: { type: "string" },
                changes: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      original: { type: "string" },
                      revised: { type: "string" },
                      reason: { type: "string" },
                    },
                    required: ["original", "revised", "reason"],
                  },
                },
              },
              required: ["editedText", "summaryRationale", "changes"],
            },
          },
          store: false,
        })
      );

      const parsed = JSON.parse(interaction.output_text || "{}");
      res.json(parsed);
    } catch (err) {
      sendAiError(res, err);
    }
  });

  // 4. Advanced Summary Generator (Chunked for long documents)
  app.post("/api/ai/summarize", async (req, res) => {
    try {
      ensureApiKey();
      const { title, content, pages, mode, length } = req.body as {
        title?: string;
        content?: string;
        pages?: Array<{ pageNumber: number; text: string }>;
        mode: string;
        length: "concise" | "balanced" | "comprehensive";
      };

      const rawText =
        pages && pages.length > 0
          ? pages.map((p) => `[Page ${p.pageNumber}]\n${stripHtmlForAi(p.text)}`).join("\n\n")
          : stripHtmlForAi(content || "");

      if (!rawText) {
        return res.status(400).json({ error: "Document content is empty." });
      }

      const modeInstructions: Record<string, string> = {
        "one-paragraph": "Write a cohesive single-paragraph summary capturing the core thesis, evidence, and conclusion.",
        short: "Write a crisp short summary in 3–5 clear sentences.",
        detailed: "Write a thorough, detailed multi-section summary covering every major point and supporting detail.",
        "chapter-wise": "Produce a structured chapter-by-chapter / section-by-section summary with clear headings.",
        "page-wise": "Produce a page-by-page summary referencing [Page N] for every page present in the document.",
        executive: "Write an executive briefing with Strategic Context, Key Findings, Implications, and Recommended Actions.",
        "bullet-notes": "Create structured, scannable study bullet-point notes grouped by topic.",
        "key-takeaways": "Extract the highest-impact key takeaways as numbered insights.",
        definitions: "Extract and clearly define all important terms, concepts, and acronyms from the document.",
        dates: "Extract a chronological list of all important dates, milestones, timelines, or quantitative benchmarks.",
        conclusions: "Synthesize the document's main conclusions, outcomes, and open questions.",
      };

      const lengthMap = {
        concise: "Keep the output tight and concise (roughly 120–220 words).",
        balanced: "Use a balanced, thorough length (roughly 300–550 words).",
        comprehensive: "Be comprehensive and exhaustive (650+ words where the source supports it) without omitting any page.",
      };

      const chunks = splitIntoChunks(rawText, 28000);
      let sourceForFinal = rawText;

      if (chunks.length > 1) {
        const chunkSummaries = await Promise.all(
          chunks.map(async (chunk, i) => {
            const part = await withRetry(() =>
              ai.interactions.create({
                model: TEXT_MODEL,
                system_instruction:
                  "Summarize this document chunk faithfully, preserving page numbers, dates, definitions, and conclusions so nothing is lost during combined synthesis.",
                input: `Chunk ${i + 1} of ${chunks.length} (mode: ${mode}):\n\n${chunk}`,
                generation_config: { thinking_level: "low" },
                store: false,
              })
            );
            return `=== Chunk ${i + 1}/${chunks.length} ===\n${part.output_text || ""}`;
          })
        );
        sourceForFinal = chunkSummaries.join("\n\n");
      }

      const finalInter = await withRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          system_instruction: `You are EREN AI's Summary Engine. ${modeInstructions[mode] || modeInstructions.detailed} ${lengthMap[length || "balanced"]} Format cleanly with Markdown headings and bullets.`,
          input: `Document Title: ${title || "Untitled"}\n\n${chunks.length > 1 ? "Combined Chunk Notes (all pages covered):\n" : "Document Text:\n"}${sourceForFinal}`,
          store: false,
        })
      );

      res.json({
        summary: finalInter.output_text || "",
        chunksProcessed: chunks.length,
        pagesCovered: pages?.length || 1,
      });
    } catch (err) {
      sendAiError(res, err);
    }
  });

  // 5. Question & Exam Generator
  app.post("/api/ai/questions", async (req, res) => {
    try {
      ensureApiKey();
      const { title, content, pages, questionTypes, difficulty, count } = req.body as {
        title?: string;
        content?: string;
        pages?: Array<{ pageNumber: number; text: string }>;
        questionTypes: string[];
        difficulty: "Easy" | "Medium" | "Hard" | "Advanced";
        count: number;
      };

      const rawText =
        pages && pages.length > 0
          ? pages.map((p) => `[Page ${p.pageNumber}]\n${stripHtmlForAi(p.text)}`).join("\n\n")
          : stripHtmlForAi(content || "");

      if (!rawText) {
        return res.status(400).json({ error: "Document content is empty." });
      }

      const safeCount = Math.min(Math.max(Number(count) || 5, 1), 40);
      const typesList = questionTypes?.length ? questionTypes.join(", ") : "mcq, short-answer, critical-thinking";

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          system_instruction:
            "You are EREN AI's Academic Assessment & Exam Architect. Generate rigorous, unambiguous questions grounded strictly in the provided document, with complete answer keys, explanations, marking schemes, and page references.",
          input: `Create an exam/practice set of exactly ${safeCount} questions at "${difficulty}" difficulty covering these types: ${typesList}.\nFor multiple-choice ("mcq") or "true-false", always include "options". For fill-in-the-blank, use "_____" in the question stem.\n\nDocument Title: ${title || "Untitled"}\n\nDocument Content:\n${rawText.slice(0, 75000)}`,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                examTitle: { type: "string" },
                instructions: { type: "string" },
                totalMarks: { type: "integer" },
                questions: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      id: { type: "string" },
                      type: { type: "string" },
                      difficulty: { type: "string" },
                      question: { type: "string" },
                      options: { type: "array", items: { type: "string" } },
                      correctAnswer: { type: "string" },
                      explanation: { type: "string" },
                      marks: { type: "integer" },
                      markingScheme: { type: "string" },
                      pageRef: { type: "string" },
                    },
                    required: [
                      "id",
                      "type",
                      "difficulty",
                      "question",
                      "correctAnswer",
                      "explanation",
                      "marks",
                      "markingScheme",
                    ],
                  },
                },
              },
              required: ["examTitle", "instructions", "totalMarks", "questions"],
            },
          },
          store: false,
        })
      );

      const parsed = JSON.parse(interaction.output_text || "{}");
      res.json(parsed);
    } catch (err) {
      sendAiError(res, err);
    }
  });

  // 6. Document Creation Studio
  app.post("/api/ai/create-doc", async (req, res) => {
    try {
      ensureApiKey();
      const { template, topic, instructions, tone, includeTables, includeDiagram } = req.body as {
        template: string;
        topic: string;
        instructions?: string;
        tone?: string;
        includeTables?: boolean;
        includeDiagram?: boolean;
      };

      if (!topic?.trim()) {
        return res.status(400).json({ error: "Topic or prompt is required." });
      }

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          system_instruction:
            "You are EREN AI's Document Creation Studio. Produce a clean, publication-ready HTML document body (using semantic <h1>, <h2>, <h3>, <p>, <ul>, <ol>, <table><thead><tbody><tr><th><td>, <blockquote> tags — no <html>/<head>/<body> wrapper and no inline scripts). Make it thorough, authentic, and well-structured.",
          input: `Template Type: ${template}\nTopic / Subject: ${topic}\nTone: ${tone || "Professional"}\nAdditional Instructions: ${instructions || "None"}\nInclude structured data tables: ${includeTables ? "Yes, include at least one clean HTML <table>." : "Optional"}\nInclude visual diagram SVG: ${includeDiagram ? "Also generate a clean inline <svg> conceptual diagram inside a <figure> if helpful." : "No SVG needed."}`,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                title: { type: "string" },
                htmlContent: { type: "string" },
                tags: { type: "array", items: { type: "string" } },
              },
              required: ["title", "htmlContent", "tags"],
            },
          },
          store: false,
        })
      );

      const parsed = JSON.parse(interaction.output_text || "{}");
      res.json(parsed);
    } catch (err) {
      sendAiError(res, err);
    }
  });

  // 7. Multimodal OCR for Scanned PDFs & Images
  app.post("/api/ai/ocr", async (req, res) => {
    try {
      ensureApiKey();
      const { base64Data, mimeType, fileName } = req.body as {
        base64Data: string;
        mimeType: string;
        fileName?: string;
      };

      if (!base64Data || !mimeType) {
        return res.status(400).json({ error: "File data and mimeType are required for OCR." });
      }

      const contentType = mimeType === "application/pdf" ? "document" : "image";

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          system_instruction:
            "You are EREN AI's high-precision OCR engine. Extract all visible text, headings, lists, and tables accurately. Preserve page boundaries using '--- Page N ---' markers for multi-page documents. Format tables cleanly as Markdown or clean HTML.",
          input: [
            {
              type: contentType,
              mime_type: mimeType,
              data: base64Data,
            },
            {
              type: "text",
              text: `Perform complete OCR extraction on "${fileName || "uploaded file"}". Return clean structured text preserving headings, paragraphs, and tables.`,
            },
          ],
          store: false,
        })
      );

      res.json({ extractedText: interaction.output_text || "" });
    } catch (err) {
      sendAiError(res, err);
    }
  });

  // 8. Translation
  app.post("/api/ai/translate", async (req, res) => {
    try {
      ensureApiKey();
      const { text, targetLanguage } = req.body as { text: string; targetLanguage: string };
      const clean = stripHtmlForAi(text || "");
      if (!clean) {
        return res.status(400).json({ error: "No text provided to translate." });
      }
      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          system_instruction: `Translate the provided text accurately and naturally into ${targetLanguage || "Hindi"}, preserving structure, headings, and formatting.`,
          input: clean,
          store: false,
        })
      );
      res.json({ translatedText: interaction.output_text || "", targetLanguage: targetLanguage || "Hindi" });
    } catch (err) {
      sendAiError(res, err);
    }
  });

  // 9. Voice Command Intent Processor (supports active regional language replies)
  app.post("/api/ai/voice-command", async (req, res) => {
    try {
      ensureApiKey();
      const { transcript, hasSelection, docTitle, activeView, activeLanguage } = req.body as {
        transcript: string;
        hasSelection?: boolean;
        docTitle?: string;
        activeView?: string;
        activeLanguage?: string;
      };
      if (!transcript?.trim()) {
        return res.status(400).json({ error: "Transcript is empty." });
      }

      const replyLangNote =
        activeLanguage && activeLanguage.toLowerCase() !== "english"
          ? `Write spokenReply and confirmationPrompt in natural ${activeLanguage} (matching the user's active regional voice language).`
          : "Write spokenReply and confirmationPrompt in clear English (or match the language of the command if spoken in a regional language).";

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          system_instruction:
            `You are EREN AI's Polyglot Voice Command Router. Understand commands spoken in English or any regional language/dialect. Map natural spoken commands to structured workspace actions. Mark destructive or full-document overwrite actions (like replacing the entire document or removing image background) with requiresConfirmation: true. ${replyLangNote}`,
          input: `Current Context: view="${activeView || "workspace"}", docTitle="${docTitle || "None"}", hasTextSelection=${Boolean(hasSelection)}, activeVoiceLanguage="${activeLanguage || "English"}".\nSpoken Command: "${transcript}"`,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                intent: {
                  type: "string",
                  enum: [
                    "summarize",
                    "edit_professional",
                    "edit_simplify",
                    "edit_grammar",
                    "generate_questions",
                    "explain_selection",
                    "translate",
                    "read_aloud",
                    "image_remove_bg",
                    "create_document",
                    "ask_qa",
                  ],
                },
                count: { type: "integer" },
                difficulty: { type: "string" },
                targetLanguage: { type: "string" },
                topic: { type: "string" },
                spokenReply: { type: "string" },
                requiresConfirmation: { type: "boolean" },
                confirmationPrompt: { type: "string" },
              },
              required: ["intent", "spokenReply", "requiresConfirmation"],
            },
          },
          generation_config: { thinking_level: "low" },
          store: false,
        })
      );

      res.json(JSON.parse(interaction.output_text || "{}"));
    } catch (err) {
      sendAiError(res, err);
    }
  });

  // 9b. Regional Speech Listener -> Auto-Detect Dialect & Morph Active Voice Language
  app.post("/api/ai/voice-detect-adapt", async (req, res) => {
    try {
      ensureApiKey();
      const { base64Audio, mimeType, textSample, activeDocTitle } = req.body as {
        base64Audio?: string;
        mimeType?: string;
        textSample?: string;
        activeDocTitle?: string;
      };

      if (!base64Audio && !textSample?.trim()) {
        return res.status(400).json({ error: "Provide recorded audio or a spoken text sample." });
      }

      let rawTranscript = (textSample || "").trim();

      if (base64Audio) {
        const transcribeInteraction = await withRetry(() =>
          audioAi.interactions.create({
            model: TRANSCRIBE_MODEL,
            input: [
              {
                type: "audio",
                data: base64Audio,
                mime_type: mimeType || "audio/webm",
              },
              {
                type: "text",
                text: "Transcribe this regional speech verbatim in its original spoken language and native script without translating it to English.",
              },
            ],
            store: false,
          })
        );
        rawTranscript = (transcribeInteraction.output_text || rawTranscript).trim();
      }

      if (!rawTranscript) {
        return res.status(422).json({ error: "Could not hear clear speech in the audio clip. Please speak closer to the mic and try again." });
      }

      const analysis = await withRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          system_instruction:
            "You are EREN AI's Adaptive Regional Linguistics Engine. Given a verbatim regional speech transcript, identify the exact spoken regional language (e.g., Hindi, Marathi, Tamil, Telugu, Bengali, Gujarati, Punjabi, Kannada, Malayalam, Odia, Urdu, Bhojpuri, Spanish, French, Arabic, English), its native script name, BCP-47 locale tag (e.g. hi-IN, mr-IN, ta-IN, te-IN, bn-IN, gu-IN, pa-IN, kn-IN, ml-IN, ur-PK, es-ES, en-IN, en-US), dialect/register observation, phonetic Romanization, English meaning, and a warm 1-sentence adaptedGreeting written IN that detected regional language confirming EREN AI has tuned its voice and responses to that language. Also detect if the speaker gave an actionable document/studio command (isCommand: true) and populate commandAction.",
          input: `Active Document: "${activeDocTitle || "None"}"\nSpoken Transcript: "${rawTranscript}"`,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                detectedLanguage: { type: "string" },
                nativeName: { type: "string" },
                bcp47Locale: { type: "string" },
                dialectNote: { type: "string" },
                transcriptNative: { type: "string" },
                romanized: { type: "string" },
                englishMeaning: { type: "string" },
                adaptedGreeting: { type: "string" },
                isCommand: { type: "boolean" },
                commandAction: {
                  type: "object",
                  properties: {
                    intent: {
                      type: "string",
                      enum: [
                        "summarize",
                        "edit_professional",
                        "edit_simplify",
                        "edit_grammar",
                        "generate_questions",
                        "explain_selection",
                        "translate",
                        "read_aloud",
                        "image_remove_bg",
                        "create_document",
                        "ask_qa",
                      ],
                    },
                    count: { type: "integer" },
                    difficulty: { type: "string" },
                    targetLanguage: { type: "string" },
                    topic: { type: "string" },
                    spokenReply: { type: "string" },
                    requiresConfirmation: { type: "boolean" },
                    confirmationPrompt: { type: "string" },
                  },
                  required: ["intent", "spokenReply", "requiresConfirmation"],
                },
              },
              required: [
                "detectedLanguage",
                "nativeName",
                "bcp47Locale",
                "dialectNote",
                "transcriptNative",
                "romanized",
                "englishMeaning",
                "adaptedGreeting",
                "isCommand",
              ],
            },
          },
          generation_config: { thinking_level: "low" },
          store: false,
        })
      );

      res.json(JSON.parse(analysis.output_text || "{}"));
    } catch (err) {
      sendAiError(res, err);
    }
  });

  // 9c. Transform & Modify Speech / Document Language Style Dynamically
  app.post("/api/ai/voice-modify-language", async (req, res) => {
    try {
      ensureApiKey();
      const { sourceText, sourceLanguage, targetLanguage, mode } = req.body as {
        sourceText: string;
        sourceLanguage?: string;
        targetLanguage: string;
        mode: "formal_regional" | "conversational" | "bilingual_bridge" | "translate_document_excerpt";
      };

      if (!sourceText?.trim()) {
        return res.status(400).json({ error: "Source text is required for language transformation." });
      }

      const modeInstructions: Record<string, string> = {
        formal_regional:
          "Refine and elevate the spoken regional utterance into polished, formal written prose in the target language while preserving local cultural nuance.",
        conversational:
          "Adapt the text into warm, natural spoken phrasing in the target language ideal for voice playback.",
        bilingual_bridge:
          "Create a crisp bilingual bridge combining the native regional script with clear English/Romanized explanation for study and communication.",
        translate_document_excerpt:
          "Translate and culturally adapt the document excerpt into fluent, idiomatic target regional language.",
      };

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          system_instruction: `You are EREN AI's Voice Language Modifier. Source Language: ${sourceLanguage || "Auto-detected regional speech"}. Target Language: ${targetLanguage || "Hindi"}. Mode: ${modeInstructions[mode] || modeInstructions.formal_regional}`,
          input: stripHtmlForAi(sourceText).slice(0, 6000),
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                modifiedText: { type: "string" },
                romanizedGuide: { type: "string" },
                targetLocale: { type: "string" },
                adaptationSummary: { type: "string" },
              },
              required: ["modifiedText", "romanizedGuide", "targetLocale", "adaptationSummary"],
            },
          },
          generation_config: { thinking_level: "low" },
          store: false,
        })
      );

      res.json(JSON.parse(interaction.output_text || "{}"));
    } catch (err) {
      sendAiError(res, err);
    }
  });

  // 10. Audio Transcription (for recorded voice commands if browser SpeechRecognition unavailable)
  app.post("/api/ai/transcribe", async (req, res) => {
    try {
      ensureApiKey();
      const { base64Audio, mimeType, languageHint } = req.body as {
        base64Audio: string;
        mimeType: string;
        languageHint?: string;
      };
      if (!base64Audio) {
        return res.status(400).json({ error: "Audio payload missing." });
      }
      const prompt = languageHint
        ? `Transcribe this spoken audio accurately in its original spoken language (${languageHint} or detected regional language).`
        : "Transcribe this spoken audio accurately in its original spoken language and script.";

      const interaction = await withRetry(() =>
        audioAi.interactions.create({
          model: TRANSCRIBE_MODEL,
          input: [
            {
              type: "audio",
              data: base64Audio,
              mime_type: mimeType || "audio/webm",
            },
            {
              type: "text",
              text: prompt,
            },
          ],
          store: false,
        })
      );
      res.json({ transcript: interaction.output_text || "" });
    } catch (err) {
      sendAiError(res, err);
    }
  });

  // 11. Text-to-Speech (Read document aloud / spoken AI response in active regional locale)
  app.post("/api/ai/tts", async (req, res) => {
    try {
      ensureApiKey();
      const { text, voice, language, style } = req.body as {
        text: string;
        voice?: string;
        language?: string;
        style?: string;
      };
      const clean = stripHtmlForAi(text || "").slice(0, 3500);
      if (!clean) {
        return res.status(400).json({ error: "No text provided for speech synthesis." });
      }
      const selectedVoice = ["Kore", "Puck", "Charon", "Fenrir", "Zephyr"].includes(voice || "")
        ? voice
        : "Kore";
      const safeLang =
        language && /^[a-z]{2,3}(-[A-Za-z0-9]{2,4})?$/.test(language)
          ? language
          : "en-US";

      const interaction = await withRetry(() =>
        audioAi.interactions.create({
          model: TTS_MODEL,
          input: [
            {
              type: "text",
              text: clean,
              annotations: [
                {
                  type: "speech_metadata",
                  style: style || "Clear, warm, natural studio narrator",
                },
              ],
            },
          ],
          response_format: { type: "audio" },
          generation_config: {
            speech_config: [
              {
                language: safeLang,
                voice: selectedVoice,
              },
            ],
          },
          store: false,
        })
      );

      const audio = interaction.output_audio;
      if (!audio?.data) {
        return res.status(502).json({ error: "TTS service returned no audio output." });
      }
      res.json({ audioBase64: audio.data, mimeType: audio.mime_type || "audio/wav" });
    } catch (err) {
      sendAiError(res, err);
    }
  });

  // 12. Vision-Guided AI Image Analysis & Smart Studio Directives
  app.post("/api/ai/image-analyze", async (req, res) => {
    try {
      ensureApiKey();
      const { base64Data, mimeType, instruction } = req.body as {
        base64Data: string;
        mimeType: string;
        instruction: string;
      };
      if (!base64Data || !instruction) {
        return res.status(400).json({ error: "Image data and instruction are required." });
      }

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: TEXT_MODEL,
          system_instruction:
            "You are EREN AI Image Studio's vision intelligence engine. Inspect the image and the user's editing instruction. Compute precise color-grading adjustments (brightness -50..50, contrast -50..50, saturation -100..100, warmth -50..50, sharpness 0..100), identify the foreground subject description, suggest background removal edge threshold (10..80), and optionally provide a clean transparent SVG graphic overlay if the user requested badges/annotations/callouts.",
          input: [
            {
              type: "image",
              mime_type: mimeType || "image/png",
              data: base64Data,
            },
            {
              type: "text",
              text: `Instruction: ${instruction}`,
            },
          ],
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                description: { type: "string" },
                brightness: { type: "integer" },
                contrast: { type: "integer" },
                saturation: { type: "integer" },
                warmth: { type: "integer" },
                sharpness: { type: "integer" },
                bgRemovalThreshold: { type: "integer" },
                suggestedAction: { type: "string" },
                svgOverlay: { type: "string" },
              },
              required: [
                "description",
                "brightness",
                "contrast",
                "saturation",
                "warmth",
                "sharpness",
                "bgRemovalThreshold",
                "suggestedAction",
              ],
            },
          },
          store: false,
        })
      );

      res.json(JSON.parse(interaction.output_text || "{}"));
    } catch (err) {
      sendAiError(res, err);
    }
  });

  const httpServer = http.createServer(app);

  // Vite dev middleware or static dist serving
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null,
        ws: {
          server: httpServer,
        },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`EREN AI running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start EREN AI server:", err);
  process.exit(1);
});
