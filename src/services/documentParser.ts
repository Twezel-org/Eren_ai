import mammoth from "mammoth";
import JSZip from "jszip";
import { jsPDF } from "jspdf";
import { Document as DocxDocument, Packer, Paragraph, HeadingLevel, TextRun } from "docx";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { DocumentFileType, DocumentPage, WorkspaceDocument } from "../types";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export function countWordsFromHtml(html: string): number {
  const plain = html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .trim();
  if (!plain) return 0;
  return plain.split(/\s+/).filter(Boolean).length;
}

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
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

export function markdownToHtml(md: string): string {
  const lines = md.split(/\r?\n/);
  const htmlParts: string[] = [];
  let inList = false;

  const formatInline = (text: string) =>
    text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>")
      .replace(/`(.+?)`/g, "<code>$1</code>");

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (inList) {
        htmlParts.push("</ul>");
        inList = false;
      }
      continue;
    }
    if (line.startsWith("### ")) {
      if (inList) { htmlParts.push("</ul>"); inList = false; }
      htmlParts.push(`<h3>${formatInline(line.slice(4))}</h3>`);
    } else if (line.startsWith("## ")) {
      if (inList) { htmlParts.push("</ul>"); inList = false; }
      htmlParts.push(`<h2>${formatInline(line.slice(3))}</h2>`);
    } else if (line.startsWith("# ")) {
      if (inList) { htmlParts.push("</ul>"); inList = false; }
      htmlParts.push(`<h1>${formatInline(line.slice(2))}</h1>`);
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      if (!inList) {
        htmlParts.push("<ul>");
        inList = true;
      }
      htmlParts.push(`<li>${formatInline(line.slice(2))}</li>`);
    } else if (/^---\s*Page\s+\d+\s*---$/i.test(line)) {
      if (inList) { htmlParts.push("</ul>"); inList = false; }
      htmlParts.push(`<hr data-eren-page="true" />`);
    } else {
      if (inList) { htmlParts.push("</ul>"); inList = false; }
      htmlParts.push(`<p>${formatInline(line)}</p>`);
    }
  }
  if (inList) htmlParts.push("</ul>");
  return htmlParts.join("\n");
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export async function parseUploadedFile(
  file: File,
  onProgress?: (status: string) => void
): Promise<{
  title: string;
  fileType: DocumentFileType;
  content: string;
  pages: DocumentPage[];
  ocrUsed?: boolean;
}> {
  const name = file.name;
  const ext = name.split(".").pop()?.toLowerCase() || "";
  const baseTitle = name.replace(/\.[^.]+$/, "");

  // 1. PDF Parsing + Page Thumbnail Rendering + Automatic Gemini OCR Fallback for Scanned PDFs
  if (ext === "pdf" || file.type === "application/pdf") {
    onProgress?.("Reading PDF pages...");
    const buffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
    const pages: DocumentPage[] = [];
    let totalExtractedChars = 0;

    for (let i = 1; i <= pdf.numPages; i++) {
      onProgress?.(`Extracting page ${i} of ${pdf.numPages}...`);
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();
      const strings = textContent.items.map((item) => ("str" in item ? item.str : ""));
      const pageText = strings.join(" ").replace(/\s+/g, " ").trim();
      totalExtractedChars += pageText.length;

      // Render thumbnail
      let thumbnailDataUrl: string | undefined;
      try {
        const viewport = page.getViewport({ scale: 0.32 });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          await page.render({ canvasContext: ctx, viewport, canvas }).promise;
          thumbnailDataUrl = canvas.toDataURL("image/jpeg", 0.72);
        }
      } catch {
        // Skip thumbnail on failure
      }

      const htmlChunk = pageText
        ? `<h2>Page ${i}</h2><p>${pageText.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`
        : `<h2>Page ${i}</h2><p><em>(Scanned or image-based page)</em></p>`;

      pages.push({
        pageNumber: i,
        title: `Page ${i}`,
        content: htmlChunk,
        thumbnailDataUrl,
      });
    }

    // If scanned PDF (very little selectable text), invoke EREN AI Multimodal OCR
    if (totalExtractedChars < 40 * Math.max(1, pdf.numPages)) {
      onProgress?.("Scanned PDF detected — running Gemini Multimodal OCR...");
      const base64Data = await fileToBase64(file);
      const ocrRes = await fetch("/api/ai/ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Data,
          mimeType: "application/pdf",
          fileName: name,
        }),
      });
      if (ocrRes.ok) {
        const data = (await ocrRes.json()) as { extractedText?: string };
        if (data.extractedText) {
          const ocrHtml = markdownToHtml(data.extractedText);
          const segments = ocrHtml.split(/<hr[^>]*data-eren-page[^>]*>/i).filter(Boolean);
          const ocrPages: DocumentPage[] = segments.map((seg, idx) => ({
            pageNumber: idx + 1,
            title: `Page ${idx + 1} (OCR)`,
            content: seg,
            thumbnailDataUrl: pages[idx]?.thumbnailDataUrl,
          }));
          return {
            title: baseTitle,
            fileType: "pdf",
            content: ocrPages.map((p) => p.content).join('\n<hr data-eren-page="true" />\n'),
            pages: ocrPages.length > 0 ? ocrPages : [{ pageNumber: 1, title: "Page 1 (OCR)", content: ocrHtml }],
            ocrUsed: true,
          };
        }
      }
    }

    return {
      title: baseTitle,
      fileType: "pdf",
      content: pages.map((p) => p.content).join('\n<hr data-eren-page="true" />\n'),
      pages,
    };
  }

  // 2. DOCX Parsing via Mammoth
  if (ext === "docx" || file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    onProgress?.("Parsing DOCX structure...");
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.convertToHtml({ arrayBuffer });
    const html = result.value || `<p>${baseTitle}</p>`;
    return {
      title: baseTitle,
      fileType: "docx",
      content: html,
      pages: [{ pageNumber: 1, title: baseTitle, content: html }],
    };
  }

  // 3. PPTX Parsing via JSZip slide XML extraction
  if (ext === "pptx" || file.type === "application/vnd.openxmlformats-officedocument.presentationml.presentation") {
    onProgress?.("Extracting PPTX slides...");
    const arrayBuffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(arrayBuffer);
    const slideFiles = Object.keys(zip.files)
      .filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
      .sort((a, b) => {
        const na = Number(a.match(/slide(\d+)\.xml/)?.[1] || 0);
        const nb = Number(b.match(/slide(\d+)\.xml/)?.[1] || 0);
        return na - nb;
      });

    const pages: DocumentPage[] = [];
    for (let i = 0; i < slideFiles.length; i++) {
      const xml = await zip.files[slideFiles[i]].async("string");
      const matches = Array.from(xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)).map((m) => m[1]);
      const slideTitle = matches[0] || `Slide ${i + 1}`;
      const bodyLines = matches.slice(1).filter(Boolean);
      const html = `<h2>Slide ${i + 1}: ${slideTitle.replace(/</g, "&lt;")}</h2><ul>${bodyLines
        .map((line) => `<li>${line.replace(/</g, "&lt;")}</li>`)
        .join("")}</ul>`;
      pages.push({
        pageNumber: i + 1,
        title: `Slide ${i + 1}`,
        content: html,
      });
    }

    return {
      title: baseTitle,
      fileType: "pptx",
      content: pages.map((p) => p.content).join('\n<hr data-eren-page="true" />\n'),
      pages: pages.length > 0 ? pages : [{ pageNumber: 1, title: baseTitle, content: "<p>Empty presentation</p>" }],
    };
  }

  // 4. Image OCR + Embedded Visual
  if (file.type.startsWith("image/") || ["png", "jpg", "jpeg", "webp"].includes(ext)) {
    onProgress?.("Running Gemini Vision OCR on image...");
    const base64Data = await fileToBase64(file);
    const dataUrl = `data:${file.type || "image/png"};base64,${base64Data}`;
    let extractedHtml = "";
    const ocrRes = await fetch("/api/ai/ocr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        base64Data,
        mimeType: file.type || "image/png",
        fileName: name,
      }),
    });
    if (ocrRes.ok) {
      const data = (await ocrRes.json()) as { extractedText?: string };
      if (data.extractedText) {
        extractedHtml = markdownToHtml(data.extractedText);
      }
    }
    const content = `<h1>${baseTitle}</h1><figure><img src="${dataUrl}" alt="${baseTitle}" /></figure><h2>Extracted Text (OCR)</h2>${extractedHtml || "<p>No readable text detected in image.</p>"}`;
    return {
      title: baseTitle,
      fileType: "image",
      content,
      pages: [{ pageNumber: 1, title: baseTitle, content, thumbnailDataUrl: dataUrl }],
      ocrUsed: true,
    };
  }

  // 5. Markdown / TXT
  onProgress?.("Loading text document...");
  const text = await file.text();
  const isMd = ext === "md" || ext === "markdown";
  const html = isMd
    ? markdownToHtml(text)
    : text
        .split(/\n{2,}/)
        .filter(Boolean)
        .map((p) => `<p>${p.replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br/>")}</p>`)
        .join("\n");

  return {
    title: baseTitle,
    fileType: isMd ? "md" : "txt",
    content: html || `<p>${text}</p>`,
    pages: [{ pageNumber: 1, title: baseTitle, content: html || `<p>${text}</p>` }],
  };
}

export function exportDocumentAsPDF(doc: WorkspaceDocument) {
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const margin = 48;
  const maxWidth = pageWidth - margin * 2;
  let y = 56;

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(18);
  const titleLines = pdf.splitTextToSize(doc.title, maxWidth);
  pdf.text(titleLines, margin, y);
  y += titleLines.length * 22 + 12;

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(11);
  const plain = htmlToPlainText(doc.content);
  const paragraphs = plain.split(/\n+/);

  for (const para of paragraphs) {
    const lines = pdf.splitTextToSize(para, maxWidth);
    if (y + lines.length * 15 > pdf.internal.pageSize.getHeight() - 48) {
      pdf.addPage();
      y = 56;
    }
    pdf.text(lines, margin, y);
    y += lines.length * 15 + 8;
  }

  pdf.save(`${doc.title.replace(/[^a-z0-9_-]+/gi, "_")}.pdf`);
}

export async function exportDocumentAsDOCX(doc: WorkspaceDocument) {
  const plain = htmlToPlainText(doc.content);
  const lines = plain.split(/\n+/).filter(Boolean);
  const docx = new DocxDocument({
    sections: [
      {
        children: [
          new Paragraph({
            text: doc.title,
            heading: HeadingLevel.HEADING_1,
          }),
          ...lines.map(
            (line) =>
              new Paragraph({
                children: [new TextRun({ text: line, size: 22 })],
                spacing: { after: 140 },
              })
          ),
        ],
      },
    ],
  });
  const blob = await Packer.toBlob(docx);
  triggerBlobDownload(blob, `${doc.title.replace(/[^a-z0-9_-]+/gi, "_")}.docx`);
}

export function exportDocumentAsText(doc: WorkspaceDocument, format: "txt" | "md") {
  const plain = htmlToPlainText(doc.content);
  const content = format === "md" ? `# ${doc.title}\n\n${plain}` : `${doc.title}\n${"=".repeat(doc.title.length)}\n\n${plain}`;
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  triggerBlobDownload(blob, `${doc.title.replace(/[^a-z0-9_-]+/gi, "_")}.${format}`);
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
