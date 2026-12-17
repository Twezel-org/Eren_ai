import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Brush,
  Check,
  Columns2,
  Crop,
  Download,
  Eraser,
  FilePlus2,
  Loader2,
  MousePointer,
  PenTool,
  Redo2,
  RotateCcw,
  Scissors,
  Sliders,
  Sparkles,
  Square,
  Type,
  Undo2,
  Upload,
  Wand2,
} from "lucide-react";

interface ImageStudioViewProps {
  onInsertIntoDocument: (dataUrl: string, caption: string) => void;
  externalTrigger?: { type: "remove_bg"; nonce: number } | null;
}

type StudioTool =
  | "select"
  | "crop"
  | "heal"
  | "draw"
  | "arrow"
  | "rect"
  | "text";

interface Adjustments {
  brightness: number; // -50..50
  contrast: number;   // -50..50
  saturation: number; // -100..100
  warmth: number;     // -50..50
}

const DEFAULT_ADJ: Adjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
};

export const ImageStudioView: React.FC<ImageStudioViewProps> = ({
  onInsertIntoDocument,
  externalTrigger,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bgUploadRef = useRef<HTMLInputElement>(null);

  const [imageName, setImageName] = useState("studio_chronograph_sample");
  const [originalDataUrl, setOriginalDataUrl] = useState<string>("");
  const [currentDataUrl, setCurrentDataUrl] = useState<string>("");
  const [dimensions, setDimensions] = useState({ w: 800, h: 600 });
  const [resizeInputs, setResizeInputs] = useState({ w: 800, h: 600 });

  const [history, setHistory] = useState<string[]>([]);
  const [redoHistory, setRedoHistory] = useState<string[]>([]);

  const [activeTool, setActiveTool] = useState<StudioTool>("select");
  const [adjustments, setAdjustments] = useState<Adjustments>(DEFAULT_ADJ);
  const [bgThreshold, setBgThreshold] = useState(38);
  const [brushSize, setBrushSize] = useState(22);
  const [strokeColor, setStrokeColor] = useState("#06B6D4");
  const [textInput, setTextInput] = useState("EREN Studio Annotation");
  const [textSize, setTextSize] = useState(28);

  const [compareMode, setCompareMode] = useState(false);
  const [compareSplit, setCompareSplit] = useState(50);

  const [aiPrompt, setAiPrompt] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [insertedNotice, setInsertedNotice] = useState(false);
  const [mobileStudioTab, setMobileStudioTab] = useState<"canvas" | "tools">("canvas");

  // Interactive pointer drawing / crop / heal mask state
  const isDrawingRef = useRef(false);
  const startPtRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const cropRectRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const healPointsRef = useRef<Array<{ x: number; y: number }>>([]);
  const [hasCropRect, setHasCropRect] = useState(false);

  const drawDataUrlToCanvas = (dataUrl: string, pushHistory = false, setAsOriginal = false) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const canvas = canvasRef.current;
      const overlay = overlayCanvasRef.current;
      if (!canvas || !overlay) return;

      // Cap canvas working size to 1400px max dimension for snappy pixel ops
      let w = img.naturalWidth;
      let h = img.naturalHeight;
      const maxDim = 1400;
      if (w > maxDim || h > maxDim) {
        const scale = maxDim / Math.max(w, h);
        w = Math.round(w * scale);
        h = Math.round(h * scale);
      }

      canvas.width = w;
      canvas.height = h;
      overlay.width = w;
      overlay.height = h;
      setDimensions({ w, h });
      setResizeInputs({ w, h });

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      const exported = canvas.toDataURL("image/png");
      if (pushHistory && currentDataUrl) {
        setHistory((prev) => [...prev.slice(-19), currentDataUrl]);
        setRedoHistory([]);
      }
      if (setAsOriginal) {
        setOriginalDataUrl(exported);
        setHistory([]);
        setRedoHistory([]);
      }
      setCurrentDataUrl(exported);
      setAdjustments(DEFAULT_ADJ);
    };
    img.src = dataUrl;
  };

  // Load starter sample on first mount
  useEffect(() => {
    drawDataUrlToCanvas("/src/assets/images/eren_sample_photo_1797409467677.jpg", false, true);
  }, []);

  const commitCanvasChange = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const nextUrl = canvas.toDataURL("image/png");
    if (currentDataUrl) {
      setHistory((prev) => [...prev.slice(-19), currentDataUrl]);
      setRedoHistory([]);
    }
    setCurrentDataUrl(nextUrl);
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    if (currentDataUrl) setRedoHistory((r) => [...r, currentDataUrl]);
    drawDataUrlToCanvas(prev, false, false);
  };

  const handleRedo = () => {
    if (redoHistory.length === 0) return;
    const next = redoHistory[redoHistory.length - 1];
    setRedoHistory((r) => r.slice(0, -1));
    if (currentDataUrl) setHistory((h) => [...h, currentDataUrl]);
    drawDataUrlToCanvas(next, false, false);
  };

  const handleResetToOriginal = () => {
    if (!originalDataUrl) return;
    drawDataUrlToCanvas(originalDataUrl, true, false);
    setAiNote("Restored original preserved image.");
  };

  const handleFileUpload = (file: File) => {
    setImageName(file.name.replace(/\.[^.]+$/, ""));
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        drawDataUrlToCanvas(reader.result, false, true);
        setAiNote(null);
      }
    };
    reader.readAsDataURL(file);
  };

  // Real Pixel Adjustment Bake
  const applyColorAdjustments = (adj: Adjustments = adjustments) => {
    const canvas = canvasRef.current;
    if (!canvas || !currentDataUrl) return;
    const img = new Image();
    img.onload = () => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const b = 100 + adj.brightness;
      const c = 100 + adj.contrast;
      const s = 100 + adj.saturation;
      ctx.filter = `brightness(${b}%) contrast(${c}%) saturate(${s}%)`;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      ctx.filter = "none";

      if (adj.warmth !== 0) {
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imgData.data;
        const wDelta = adj.warmth * 0.9;
        for (let i = 0; i < d.length; i += 4) {
          d[i] = Math.min(255, Math.max(0, d[i] + wDelta));
          d[i + 2] = Math.min(255, Math.max(0, d[i + 2] - wDelta));
        }
        ctx.putImageData(imgData, 0, 0);
      }
      commitCanvasChange();
    };
    img.src = currentDataUrl;
  };

  // Real 3x3 Unsharp Mask + Contrast Stretch Quality Enhancement
  const handleEnhanceQuality = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const src = ctx.getImageData(0, 0, w, h);
    const dst = ctx.createImageData(w, h);
    const s = src.data;
    const d = dst.data;

    // 3x3 sharpen kernel: [0, -0.35, 0, -0.35, 2.4, -0.35, 0, -0.35, 0]
    const k = -0.32;
    const center = 1 - 4 * k;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
          d[idx] = s[idx];
          d[idx + 1] = s[idx + 1];
          d[idx + 2] = s[idx + 2];
          d[idx + 3] = s[idx + 3];
          continue;
        }
        const top = ((y - 1) * w + x) * 4;
        const bot = ((y + 1) * w + x) * 4;
        const lft = (y * w + (x - 1)) * 4;
        const rgt = (y * w + (x + 1)) * 4;

        for (let c = 0; c < 3; c++) {
          const val =
            s[idx + c] * center +
            (s[top + c] + s[bot + c] + s[lft + c] + s[rgt + c]) * k;
          // Gentle contrast boost around midpoint 128
          const boosted = (val - 128) * 1.07 + 128;
          d[idx + c] = Math.min(255, Math.max(0, Math.round(boosted)));
        }
        d[idx + 3] = s[idx + 3];
      }
    }

    ctx.putImageData(dst, 0, 0);
    commitCanvasChange();
    setAiNote("Applied 3x3 unsharp-mask sharpening and contrast enhancement.");
  };

  // Real Edge-Flooding Color-Distance Background Removal (Transparent PNG Cutout)
  const handleRemoveBackground = (thresholdOverride?: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const thr = thresholdOverride ?? bgThreshold;

    // Sample average corner colors as backdrop reference
    const corners = [
      0,
      (w - 1) * 4,
      ((h - 1) * w) * 4,
      ((h - 1) * w + (w - 1)) * 4,
    ];
    let bgR = 0, bgG = 0, bgB = 0;
    for (const cIdx of corners) {
      bgR += data[cIdx];
      bgG += data[cIdx + 1];
      bgB += data[cIdx + 2];
    }
    bgR /= 4;
    bgG /= 4;
    bgB /= 4;

    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const colorDist = (pIdx: number) => {
      const i = pIdx * 4;
      const dr = data[i] - bgR;
      const dg = data[i + 1] - bgG;
      const db = data[i + 2] - bgB;
      return Math.sqrt(dr * dr + dg * dg + db * db);
    };

    // Seed flood fill from all 4 image borders
    for (let x = 0; x < w; x++) {
      queue[tail++] = x;
      queue[tail++] = (h - 1) * w + x;
    }
    for (let y = 1; y < h - 1; y++) {
      queue[tail++] = y * w;
      queue[tail++] = y * w + (w - 1);
    }

    while (head < tail) {
      const p = queue[head++];
      if (visited[p]) continue;
      const dist = colorDist(p);
      if (dist <= thr * 1.65) {
        visited[p] = 1;
        // Soft edge alpha feathering near threshold boundary
        if (dist > thr) {
          const ratio = (dist - thr) / (thr * 0.65);
          data[p * 4 + 3] = Math.min(data[p * 4 + 3], Math.round(ratio * 255));
        } else {
          data[p * 4 + 3] = 0;
        }

        const x = p % w;
        const y = (p - x) / w;
        if (x > 0 && !visited[p - 1]) queue[tail++] = p - 1;
        if (x < w - 1 && !visited[p + 1]) queue[tail++] = p + 1;
        if (y > 0 && !visited[p - w]) queue[tail++] = p - w;
        if (y < h - 1 && !visited[p + w]) queue[tail++] = p + w;
      }
    }

    ctx.putImageData(imgData, 0, 0);
    commitCanvasChange();
    setAiNote(`Background removed (sensitivity ${thr}). Export as PNG to preserve transparency.`);
  };

  // Replace Background with Studio Color, Gradient, or Custom Image
  const handleReplaceBackground = (mode: "navy" | "slate" | "white" | "cyan-gradient", customImgUrl?: string) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = canvas.width;
    const h = canvas.height;
    const fgImg = new Image();
    fgImg.onload = () => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const drawForeground = () => {
        ctx.drawImage(fgImg, 0, 0, w, h);
        commitCanvasChange();
        setAiNote("Background replaced cleanly behind subject cutout.");
      };

      if (customImgUrl) {
        const bgImg = new Image();
        bgImg.onload = () => {
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(bgImg, 0, 0, w, h);
          drawForeground();
        };
        bgImg.src = customImgUrl;
        return;
      }

      ctx.clearRect(0, 0, w, h);
      if (mode === "navy") {
        ctx.fillStyle = "#081229";
        ctx.fillRect(0, 0, w, h);
      } else if (mode === "slate") {
        ctx.fillStyle = "#1E293B";
        ctx.fillRect(0, 0, w, h);
      } else if (mode === "white") {
        ctx.fillStyle = "#F8FAFC";
        ctx.fillRect(0, 0, w, h);
      } else {
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, "#050A18");
        grad.addColorStop(0.55, "#0F2654");
        grad.addColorStop(1, "#0891B2");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }
      drawForeground();
    };
    fgImg.src = currentDataUrl;
  };

  // Real Concentric Neighborhood-Diffusion Inpainting for Object Removal
  const healMaskedPoints = (points: Array<{ x: number; y: number }>) => {
    const canvas = canvasRef.current;
    if (!canvas || points.length === 0) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    // Build binary mask of pixels covered by brush strokes
    const mask = new Uint8Array(w * h);
    const r = Math.max(4, Math.round(brushSize / 2));
    const r2 = r * r;
    let minX = w, maxX = 0, minY = h, maxY = 0;

    for (const pt of points) {
      const cx = Math.round(pt.x);
      const cy = Math.round(pt.y);
      const x0 = Math.max(0, cx - r);
      const x1 = Math.min(w - 1, cx + r);
      const y0 = Math.max(0, cy - r);
      const y1 = Math.min(h - 1, cy + r);
      minX = Math.min(minX, x0);
      maxX = Math.max(maxX, x1);
      minY = Math.min(minY, y0);
      maxY = Math.max(maxY, y1);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r2) {
            mask[y * w + x] = 1;
          }
        }
      }
    }

    // Iterative inward diffusion from valid boundary neighbors
    const maxIters = r * 3 + 12;
    for (let iter = 0; iter < maxIters; iter++) {
      let remaining = 0;
      const toFill: Array<{ p: number; r: number; g: number; b: number; a: number }> = [];
      for (let y = Math.max(1, minY - 1); y <= Math.min(h - 2, maxY + 1); y++) {
        for (let x = Math.max(1, minX - 1); x <= Math.min(w - 2, maxX + 1); x++) {
          const p = y * w + x;
          if (!mask[p]) continue;
          remaining++;
          const neighbors = [p - 1, p + 1, p - w, p + w, p - w - 1, p - w + 1, p + w - 1, p + w + 1];
          let sr = 0, sg = 0, sb = 0, sa = 0, cnt = 0;
          for (const n of neighbors) {
            if (!mask[n]) {
              const ni = n * 4;
              sr += data[ni];
              sg += data[ni + 1];
              sb += data[ni + 2];
              sa += data[ni + 3];
              cnt++;
            }
          }
          if (cnt > 0) {
            toFill.push({
              p,
              r: Math.round(sr / cnt),
              g: Math.round(sg / cnt),
              b: Math.round(sb / cnt),
              a: Math.round(sa / cnt),
            });
          }
        }
      }
      if (toFill.length === 0 || remaining === 0) break;
      for (const item of toFill) {
        const idx = item.p * 4;
        data[idx] = item.r;
        data[idx + 1] = item.g;
        data[idx + 2] = item.b;
        data[idx + 3] = item.a;
        mask[item.p] = 0;
      }
    }

    ctx.putImageData(imgData, 0, 0);
    commitCanvasChange();
    setAiNote("Object removal inpainting applied to brushed region.");
  };

  // Crop & Resize
  const applyCrop = () => {
    const canvas = canvasRef.current;
    const overlay = overlayCanvasRef.current;
    const rect = cropRectRef.current;
    if (!canvas || !overlay || !rect || rect.w < 10 || rect.h < 10) return;

    const tmp = document.createElement("canvas");
    tmp.width = Math.round(rect.w);
    tmp.height = Math.round(rect.h);
    const tCtx = tmp.getContext("2d");
    if (!tCtx) return;
    tCtx.drawImage(canvas, rect.x, rect.y, rect.w, rect.h, 0, 0, tmp.width, tmp.height);

    overlay.getContext("2d")?.clearRect(0, 0, overlay.width, overlay.height);
    cropRectRef.current = null;
    setHasCropRect(false);
    setActiveTool("select");
    drawDataUrlToCanvas(tmp.toDataURL("image/png"), true, false);
  };

  const applyResize = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const newW = Math.min(2400, Math.max(64, Math.round(resizeInputs.w)));
    const newH = Math.min(2400, Math.max(64, Math.round(resizeInputs.h)));
    const tmp = document.createElement("canvas");
    tmp.width = newW;
    tmp.height = newH;
    const tCtx = tmp.getContext("2d");
    if (!tCtx) return;
    tCtx.imageSmoothingEnabled = true;
    tCtx.imageSmoothingQuality = "high";
    tCtx.drawImage(canvas, 0, 0, newW, newH);
    drawDataUrlToCanvas(tmp.toDataURL("image/png"), true, false);
  };

  // Canvas pointer & touch interactions (Crop, Heal Brush, Draw, Arrow, Rect, Text)
  const getCanvasCoords = (clientX: number, clientY: number) => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const startPointerAt = (clientX: number, clientY: number) => {
    if (activeTool === "select") return;
    const pt = getCanvasCoords(clientX, clientY);

    if (activeTool === "text") {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (canvas && ctx && textInput.trim()) {
        ctx.font = `600 ${textSize}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillStyle = strokeColor;
        ctx.shadowColor = "rgba(0,0,0,0.45)";
        ctx.shadowBlur = 4;
        ctx.fillText(textInput, pt.x, pt.y);
        ctx.shadowBlur = 0;
        commitCanvasChange();
      }
      return;
    }

    isDrawingRef.current = true;
    startPtRef.current = pt;

    if (activeTool === "heal") {
      healPointsRef.current = [pt];
    } else if (activeTool === "draw") {
      const ctx = canvasRef.current?.getContext("2d");
      if (ctx) {
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = Math.max(2, brushSize / 4);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
      }
    }
  };

  const movePointerAt = (clientX: number, clientY: number) => {
    if (!isDrawingRef.current) return;
    const pt = getCanvasCoords(clientX, clientY);
    const overlay = overlayCanvasRef.current;
    const oCtx = overlay?.getContext("2d");

    if (activeTool === "draw") {
      const ctx = canvasRef.current?.getContext("2d");
      if (ctx) {
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
      }
      return;
    }

    if (activeTool === "heal" && oCtx && overlay) {
      healPointsRef.current.push(pt);
      oCtx.fillStyle = "rgba(239, 68, 68, 0.45)";
      oCtx.beginPath();
      oCtx.arc(pt.x, pt.y, brushSize / 2, 0, Math.PI * 2);
      oCtx.fill();
      return;
    }

    if (!oCtx || !overlay) return;
    oCtx.clearRect(0, 0, overlay.width, overlay.height);
    const x = Math.min(startPtRef.current.x, pt.x);
    const y = Math.min(startPtRef.current.y, pt.y);
    const w = Math.abs(pt.x - startPtRef.current.x);
    const h = Math.abs(pt.y - startPtRef.current.y);

    if (activeTool === "crop") {
      cropRectRef.current = { x, y, w, h };
      setHasCropRect(w > 10 && h > 10);
      oCtx.fillStyle = "rgba(5, 10, 24, 0.55)";
      oCtx.fillRect(0, 0, overlay.width, overlay.height);
      oCtx.clearRect(x, y, w, h);
      oCtx.strokeStyle = "#06B6D4";
      oCtx.lineWidth = 2;
      oCtx.setLineDash([6, 4]);
      oCtx.strokeRect(x, y, w, h);
      oCtx.setLineDash([]);
    } else if (activeTool === "rect") {
      oCtx.strokeStyle = strokeColor;
      oCtx.lineWidth = 3;
      oCtx.strokeRect(x, y, w, h);
    } else if (activeTool === "arrow") {
      oCtx.strokeStyle = strokeColor;
      oCtx.lineWidth = 3;
      oCtx.beginPath();
      oCtx.moveTo(startPtRef.current.x, startPtRef.current.y);
      oCtx.lineTo(pt.x, pt.y);
      oCtx.stroke();
    }
  };

  const endPointerAt = (clientX: number, clientY: number) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const pt = getCanvasCoords(clientX, clientY);
    const overlay = overlayCanvasRef.current;
    const oCtx = overlay?.getContext("2d");

    if (activeTool === "draw") {
      commitCanvasChange();
    } else if (activeTool === "heal") {
      if (oCtx && overlay) oCtx.clearRect(0, 0, overlay.width, overlay.height);
      healMaskedPoints(healPointsRef.current);
      healPointsRef.current = [];
    } else if (activeTool === "rect") {
      if (oCtx && overlay) oCtx.clearRect(0, 0, overlay.width, overlay.height);
      const ctx = canvasRef.current?.getContext("2d");
      if (ctx) {
        const x = Math.min(startPtRef.current.x, pt.x);
        const y = Math.min(startPtRef.current.y, pt.y);
        const w = Math.abs(pt.x - startPtRef.current.x);
        const h = Math.abs(pt.y - startPtRef.current.y);
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 4;
        ctx.strokeRect(x, y, w, h);
        commitCanvasChange();
      }
    } else if (activeTool === "arrow") {
      if (oCtx && overlay) oCtx.clearRect(0, 0, overlay.width, overlay.height);
      const ctx = canvasRef.current?.getContext("2d");
      if (ctx) {
        const x1 = startPtRef.current.x;
        const y1 = startPtRef.current.y;
        const x2 = pt.x;
        const y2 = pt.y;
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const head = 16;
        ctx.strokeStyle = strokeColor;
        ctx.fillStyle = strokeColor;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6));
        ctx.closePath();
        ctx.fill();
        commitCanvasChange();
      }
    }
  };

  // Vision-guided AI Modification via Gemini 4 Hydrogen
  const handleAiModification = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !aiPrompt.trim()) return;
    setAiLoading(true);
    setAiNote(null);
    try {
      const dataUrl = canvas.toDataURL("image/png");
      const base64Data = dataUrl.split(",")[1];
      const res = await fetch("/api/ai/image-analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Data,
          mimeType: "image/png",
          instruction: aiPrompt,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Vision analysis failed");

      const nextAdj: Adjustments = {
        brightness: Math.max(-50, Math.min(50, Number(data.brightness) || 0)),
        contrast: Math.max(-50, Math.min(50, Number(data.contrast) || 0)),
        saturation: Math.max(-100, Math.min(100, Number(data.saturation) || 0)),
        warmth: Math.max(-50, Math.min(50, Number(data.warmth) || 0)),
      };
      setAdjustments(nextAdj);
      if (data.bgRemovalThreshold) {
        setBgThreshold(Math.max(10, Math.min(80, Number(data.bgRemovalThreshold))));
      }

      if (String(data.suggestedAction || "").toLowerCase().includes("remove background") ||
          aiPrompt.toLowerCase().includes("remove background")) {
        handleRemoveBackground(Number(data.bgRemovalThreshold) || bgThreshold);
      } else {
        applyColorAdjustments(nextAdj);
      }

      // If Gemini generated a clean SVG overlay graphic, composite it
      if (data.svgOverlay && String(data.svgOverlay).includes("<svg")) {
        const svgBlob = new Blob([data.svgOverlay], { type: "image/svg+xml;charset=utf-8" });
        const svgUrl = URL.createObjectURL(svgBlob);
        const svgImg = new Image();
        svgImg.onload = () => {
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(svgImg, 0, 0, canvas.width, canvas.height);
            commitCanvasChange();
          }
          URL.revokeObjectURL(svgUrl);
        };
        svgImg.src = svgUrl;
      }

      setAiNote(data.description || "AI vision modification applied.");
    } catch (err) {
      setAiNote(err instanceof Error ? err.message : "AI modification failed");
    } finally {
      setAiLoading(false);
    }
  };

  // External Voice Command trigger (e.g., "Remove the background from this image.")
  useEffect(() => {
    if (externalTrigger?.type === "remove_bg") {
      handleRemoveBackground();
    }
  }, [externalTrigger?.nonce]);

  const handleExportImage = (format: "png" | "jpeg" | "webp") => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const mime = format === "png" ? "image/png" : format === "webp" ? "image/webp" : "image/jpeg";
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${imageName}_edited.${format}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      },
      mime,
      0.92
    );
  };

  const handlePointerDown = (e: React.MouseEvent<HTMLCanvasElement>) =>
    startPointerAt(e.clientX, e.clientY);
  const handlePointerMove = (e: React.MouseEvent<HTMLCanvasElement>) =>
    movePointerAt(e.clientX, e.clientY);
  const handlePointerUp = (e: React.MouseEvent<HTMLCanvasElement>) =>
    endPointerAt(e.clientX, e.clientY);

  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (activeTool === "select" || e.touches.length === 0) return;
    e.preventDefault();
    const t = e.touches[0];
    startPointerAt(t.clientX, t.clientY);
  };
  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || e.touches.length === 0) return;
    e.preventDefault();
    const t = e.touches[0];
    movePointerAt(t.clientX, t.clientY);
  };
  const handleTouchEnd = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    e.preventDefault();
    const t = e.changedTouches[0];
    if (t) endPointerAt(t.clientX, t.clientY);
  };

  return (
    <div className="h-[calc(100dvh-116px)] lg:h-[calc(100vh-57px)] flex flex-col lg:flex-row bg-[#050A18] overflow-hidden">
      {/* Mobile Studio Mode Switcher */}
      <div className="lg:hidden grid grid-cols-2 gap-1.5 p-1.5 bg-[#081024] border-b border-slate-800/90 shrink-0">
        <button
          onClick={() => setMobileStudioTab("canvas")}
          className={`min-h-[40px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
            mobileStudioTab === "canvas"
              ? "bg-blue-600 text-white"
              : "bg-[#0C1631] text-slate-400 hover:text-white"
          }`}
        >
          Canvas Stage
        </button>
        <button
          onClick={() => setMobileStudioTab("tools")}
          className={`min-h-[40px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
            mobileStudioTab === "tools"
              ? "bg-blue-600 text-white"
              : "bg-[#0C1631] text-slate-400 hover:text-white"
          }`}
        >
          Tools &amp; AI Edit
        </button>
      </div>

      {/* Left Studio Tools Sidebar */}
      <aside
        className={`${
          mobileStudioTab === "tools" ? "block flex-1 min-h-0" : "hidden lg:block"
        } w-full lg:w-80 lg:flex-none shrink-0 bg-[#081024] border-r border-slate-800/90 overflow-y-auto p-4 space-y-5 text-xs`}
      >
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-base font-semibold text-white">AI Image Studio</h1>
            <p className="text-[11px] text-slate-400 tabular-nums font-mono">
              {dimensions.w} × {dimensions.h} px
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={handleUndo}
              disabled={history.length === 0}
              title="Undo"
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              onClick={handleRedo}
              disabled={redoHistory.length === 0}
              title="Redo"
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Source & Samples */}
        <div className="space-y-2">
          <button
            onClick={() => fileInputRef.current?.click()}
            className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium flex items-center justify-center gap-2 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Image
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFileUpload(f);
            }}
          />
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() => {
                setImageName("chronograph_studio");
                drawDataUrlToCanvas("/src/assets/images/eren_sample_photo_1797409467677.jpg", false, true);
              }}
              className="py-1.5 px-2 rounded bg-[#0C1631] hover:bg-slate-800 border border-slate-800 text-slate-300 truncate cursor-pointer"
            >
              Sample: Watch
            </button>
            <button
              onClick={() => {
                setImageName("pavilion_schematic");
                drawDataUrlToCanvas("/src/assets/images/eren_sample_architecture_1797409468509.jpg", false, true);
              }}
              className="py-1.5 px-2 rounded bg-[#0C1631] hover:bg-slate-800 border border-slate-800 text-slate-300 truncate cursor-pointer"
            >
              Sample: Pavilion
            </button>
          </div>
        </div>

        {/* Canvas Tools */}
        <div className="space-y-2 pt-3 border-t border-slate-800/80">
          <div className="text-slate-400 font-medium">Canvas &amp; Annotation Tools</div>
          <div className="grid grid-cols-4 gap-1.5">
            {[
              { id: "select" as const, label: "View", icon: <MousePointer className="w-3.5 h-3.5" /> },
              { id: "crop" as const, label: "Crop", icon: <Crop className="w-3.5 h-3.5" /> },
              { id: "heal" as const, label: "Erase Obj", icon: <Eraser className="w-3.5 h-3.5" /> },
              { id: "draw" as const, label: "Draw", icon: <PenTool className="w-3.5 h-3.5" /> },
              { id: "arrow" as const, label: "Arrow", icon: <ArrowUpRight className="w-3.5 h-3.5" /> },
              { id: "rect" as const, label: "Box", icon: <Square className="w-3.5 h-3.5" /> },
              { id: "text" as const, label: "Text", icon: <Type className="w-3.5 h-3.5" /> },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setActiveTool(t.id)}
                className={`p-2 rounded-lg border flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                  activeTool === t.id
                    ? "bg-blue-600/25 border-cyan-500 text-white"
                    : "bg-[#0C1631] border-slate-800 text-slate-300 hover:border-slate-700"
                }`}
              >
                {t.icon}
                <span className="text-[10px]">{t.label}</span>
              </button>
            ))}
          </div>

          {activeTool === "crop" && hasCropRect && (
            <button
              onClick={applyCrop}
              className="w-full py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-medium flex items-center justify-center gap-1 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" /> Apply Crop Selection
            </button>
          )}

          {activeTool === "heal" && (
            <div className="p-2.5 rounded-lg bg-[#0C1631] border border-slate-800 space-y-1.5">
              <div className="text-cyan-300 font-medium">Object Removal Brush</div>
              <p className="text-[11px] text-slate-400">
                Paint directly over any unwanted object on the image to inpaint and heal it.
              </p>
              <label className="flex items-center justify-between text-[11px] text-slate-300">
                <span>Brush Size ({brushSize}px)</span>
              </label>
              <input
                type="range"
                min={8}
                max={64}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="w-full accent-cyan-400"
              />
            </div>
          )}

          {(activeTool === "draw" || activeTool === "arrow" || activeTool === "rect" || activeTool === "text") && (
            <div className="p-2.5 rounded-lg bg-[#0C1631] border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-slate-300">Color</span>
                <input
                  type="color"
                  value={strokeColor}
                  onChange={(e) => setStrokeColor(e.target.value)}
                  className="w-7 h-6 rounded bg-transparent cursor-pointer"
                />
              </div>
              {activeTool === "text" && (
                <>
                  <input
                    type="text"
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value)}
                    placeholder="Text to place on click..."
                    className="w-full px-2 py-1 rounded bg-[#050A18] border border-slate-700 text-white"
                  />
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Size: {textSize}px (click canvas to place)</span>
                    <input
                      type="range"
                      min={14}
                      max={72}
                      value={textSize}
                      onChange={(e) => setTextSize(Number(e.target.value))}
                      className="w-24 accent-cyan-400"
                    />
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Background Removal & Replacement */}
        <div className="space-y-2 pt-3 border-t border-slate-800/80">
          <div className="flex items-center justify-between">
            <span className="text-slate-400 font-medium">Background Studio</span>
            <span className="font-mono text-[11px] text-cyan-400">Sens: {bgThreshold}</span>
          </div>
          <input
            type="range"
            min={12}
            max={85}
            value={bgThreshold}
            onChange={(e) => setBgThreshold(Number(e.target.value))}
            className="w-full accent-cyan-400"
          />
          <button
            onClick={() => handleRemoveBackground()}
            className="w-full py-2 rounded-lg bg-[#0C1631] hover:bg-slate-800 border border-cyan-500/40 text-cyan-200 font-medium flex items-center justify-center gap-2 cursor-pointer"
          >
            <Scissors className="w-3.5 h-3.5 text-cyan-400" />
            Remove Background
          </button>
          <div className="grid grid-cols-4 gap-1.5">
            <button
              onClick={() => handleReplaceBackground("navy")}
              className="py-1.5 rounded bg-[#081229] border border-slate-700 text-[10px] text-slate-200 cursor-pointer"
            >
              Navy
            </button>
            <button
              onClick={() => handleReplaceBackground("cyan-gradient")}
              className="py-1.5 rounded bg-gradient-to-br from-[#050A18] to-cyan-700 border border-slate-700 text-[10px] text-white cursor-pointer"
            >
              Gradient
            </button>
            <button
              onClick={() => handleReplaceBackground("white")}
              className="py-1.5 rounded bg-slate-100 text-slate-900 border border-slate-300 text-[10px] font-medium cursor-pointer"
            >
              White
            </button>
            <button
              onClick={() => bgUploadRef.current?.click()}
              className="py-1.5 rounded bg-[#0C1631] border border-slate-700 text-[10px] text-cyan-300 cursor-pointer"
            >
              Photo
            </button>
            <input
              ref={bgUploadRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const r = new FileReader();
                r.onload = () => {
                  if (typeof r.result === "string") handleReplaceBackground("navy", r.result);
                };
                r.readAsDataURL(f);
              }}
            />
          </div>
        </div>

        {/* Light, Color & Quality Enhance */}
        <div className="space-y-2.5 pt-3 border-t border-slate-800/80">
          <div className="flex items-center justify-between">
            <span className="text-slate-400 font-medium flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5" /> Color &amp; Quality
            </span>
            <button
              onClick={handleEnhanceQuality}
              className="text-[11px] font-medium text-cyan-400 hover:text-cyan-300 cursor-pointer"
            >
              Auto Enhance
            </button>
          </div>
          {(
            [
              { key: "brightness", label: "Brightness", min: -50, max: 50 },
              { key: "contrast", label: "Contrast", min: -50, max: 50 },
              { key: "saturation", label: "Saturation", min: -100, max: 100 },
              { key: "warmth", label: "Warmth", min: -50, max: 50 },
            ] as const
          ).map((slider) => (
            <div key={slider.key} className="space-y-0.5">
              <div className="flex justify-between text-[11px] text-slate-300">
                <span>{slider.label}</span>
                <span className="font-mono tabular-nums">{adjustments[slider.key]}</span>
              </div>
              <input
                type="range"
                min={slider.min}
                max={slider.max}
                value={adjustments[slider.key]}
                onChange={(e) =>
                  setAdjustments((prev) => ({ ...prev, [slider.key]: Number(e.target.value) }))
                }
                className="w-full accent-blue-500"
              />
            </div>
          ))}
          <button
            onClick={() => applyColorAdjustments()}
            className="w-full py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-medium cursor-pointer"
          >
            Apply Color Adjustments
          </button>
        </div>

        {/* Resize */}
        <div className="space-y-2 pt-3 border-t border-slate-800/80">
          <div className="text-slate-400 font-medium">Resize Dimensions (px)</div>
          <div className="grid grid-cols-3 gap-1.5">
            <input
              type="number"
              value={resizeInputs.w}
              onChange={(e) => setResizeInputs((r) => ({ ...r, w: Number(e.target.value) }))}
              className="px-2 py-1 rounded bg-[#050A18] border border-slate-700 text-white font-mono"
            />
            <input
              type="number"
              value={resizeInputs.h}
              onChange={(e) => setResizeInputs((r) => ({ ...r, h: Number(e.target.value) }))}
              className="px-2 py-1 rounded bg-[#050A18] border border-slate-700 text-white font-mono"
            />
            <button
              onClick={applyResize}
              className="rounded bg-slate-800 hover:bg-slate-700 text-white font-medium cursor-pointer"
            >
              Resize
            </button>
          </div>
        </div>

        {/* AI Vision Modification */}
        <div className="space-y-2 pt-3 border-t border-slate-800/80">
          <div className="flex items-center gap-1.5 text-cyan-400 font-medium">
            <Sparkles className="w-3.5 h-3.5" /> AI Vision Modification
          </div>
          <textarea
            rows={2}
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder="e.g., Cinematic cool studio grade, or remove background cleanly, or add crisp corner badge..."
            className="w-full px-2.5 py-1.5 rounded-lg bg-[#050A18] border border-slate-700 text-white placeholder:text-slate-500"
          />
          <button
            onClick={handleAiModification}
            disabled={aiLoading || !aiPrompt.trim()}
            className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-medium flex items-center justify-center gap-2 cursor-pointer"
          >
            {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
            Run AI Vision Edit
          </button>
          {aiNote && (
            <div className="p-2 rounded bg-[#0C1631] border border-cyan-500/30 text-[11px] text-cyan-100">
              {aiNote}
            </div>
          )}
        </div>
      </aside>

      {/* Main Canvas Stage */}
      <main
        className={`${
          mobileStudioTab === "canvas" ? "flex" : "hidden lg:flex"
        } flex-1 min-h-0 flex-col overflow-hidden`}
      >
        {/* Top Stage Bar */}
        <div className="px-5 py-3 border-b border-slate-800/90 bg-[#081024] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCompareMode((c) => !c)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                compareMode
                  ? "bg-cyan-600/20 border-cyan-500 text-cyan-200"
                  : "bg-slate-800/70 border-slate-700 text-slate-200 hover:bg-slate-700"
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              Before / After Split
            </button>
            <button
              onClick={handleResetToOriginal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/70 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restore Original
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => handleExportImage("png")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-cyan-400" />
              PNG
            </button>
            <button
              onClick={() => handleExportImage("jpeg")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer"
            >
              JPG
            </button>
            <button
              onClick={() => {
                const canvas = canvasRef.current;
                if (!canvas) return;
                onInsertIntoDocument(canvas.toDataURL("image/png"), imageName);
                setInsertedNotice(true);
                setTimeout(() => setInsertedNotice(false), 2500);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white cursor-pointer whitespace-nowrap"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              {insertedNotice ? "Inserted into Document!" : "Insert into Document"}
            </button>
          </div>
        </div>

        {/* Checkerboard Canvas Viewport */}
        <div className="flex-1 overflow-auto p-6 flex flex-col items-center justify-center bg-[#040814]">
          {compareMode && originalDataUrl && (
            <div className="mb-3 flex items-center gap-3 text-xs text-slate-300 bg-[#081024] px-4 py-2 rounded-lg border border-slate-800">
              <span>Original</span>
              <input
                type="range"
                min={0}
                max={100}
                value={compareSplit}
                onChange={(e) => setCompareSplit(Number(e.target.value))}
                className="w-48 accent-cyan-400"
              />
              <span>Edited ({compareSplit}%)</span>
            </div>
          )}

          <div
            className="relative inline-block rounded-lg overflow-hidden shadow-2xl border border-slate-700/80"
            style={{
              backgroundImage:
                "linear-gradient(45deg, #162038 25%, transparent 25%), linear-gradient(-45deg, #162038 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #162038 75%), linear-gradient(-45deg, transparent 75%, #162038 75%)",
              backgroundSize: "20px 20px",
              backgroundPosition: "0 0, 0 10px, 10px -10px, -10px 0px",
              backgroundColor: "#0c1428",
            }}
          >
            <canvas
              ref={canvasRef}
              className="max-w-full max-h-[70vh] block"
              style={{
                filter: `brightness(${100 + adjustments.brightness}%) contrast(${100 + adjustments.contrast}%) saturate(${100 + adjustments.saturation}%)`,
              }}
            />

            {compareMode && originalDataUrl && (
              <div
                className="absolute inset-0 pointer-events-none overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - compareSplit}% 0 0)` }}
              >
                <img
                  src={originalDataUrl}
                  alt="Original image"
                  className="w-full h-full object-contain block"
                />
                <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/70 text-[11px] text-white">
                  Original
                </div>
              </div>
            )}

            <canvas
              ref={overlayCanvasRef}
              onMouseDown={handlePointerDown}
              onMouseMove={handlePointerMove}
              onMouseUp={handlePointerUp}
              onMouseLeave={handlePointerUp}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              className={`absolute inset-0 w-full h-full touch-none ${
                activeTool === "select" ? "cursor-default" : "cursor-crosshair"
              }`}
            />
          </div>

          <div className="mt-3 flex items-center gap-3 text-[11px] text-slate-400">
            <Brush className="w-3.5 h-3.5 text-cyan-400" />
            <span>
              Original image is preserved separately. Active tool: <strong className="text-slate-200 uppercase">{activeTool}</strong>
            </span>
          </div>
        </div>
      </main>
    </div>
  );
};
