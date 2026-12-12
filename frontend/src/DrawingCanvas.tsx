import { useRef, useEffect, useState, useCallback } from "react";

export interface Stroke {
  tool?: "pen" | "fill";
  color: string;
  size?: number;
  points: { x: number; y: number }[];
}

interface DrawingCanvasProps {
  strokes: Stroke[];
  editable: boolean;
  onStrokeComplete?: (stroke: Stroke) => void;
  onUndo?: () => void;
  onClear?: () => void;
}

const PALETTE = [
  { name: "Black", hex: "#0f172a" },
  { name: "Red", hex: "#ef4444" },
  { name: "Orange", hex: "#f97316" },
  { name: "Yellow", hex: "#eab308" },
  { name: "Green", hex: "#22c55e" },
  { name: "Blue", hex: "#3b82f6" },
  { name: "Indigo", hex: "#6366f1" },
  { name: "Violet", hex: "#a855f7" },
];

const BRUSH_SIZES = [
  { label: "S", size: 2 },
  { label: "M", size: 4 },
  { label: "L", size: 8 },
];

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function floodFillCanvas(
  ctx: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  fillHex: string
) {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  const x0 = Math.floor(startX);
  const y0 = Math.floor(startY);
  if (x0 < 0 || x0 >= width || y0 < 0 || y0 >= height) return;

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  const [fillR, fillG, fillB] = hexToRgb(fillHex);

  const startIdx = (y0 * width + x0) * 4;
  const targetR = data[startIdx];
  const targetG = data[startIdx + 1];
  const targetB = data[startIdx + 2];

  if (
    Math.abs(targetR - fillR) < 8 &&
    Math.abs(targetG - fillG) < 8 &&
    Math.abs(targetB - fillB) < 8
  ) {
    return;
  }

  const tolerance = 36;
  const matchesTarget = (idx: number) =>
    Math.abs(data[idx] - targetR) <= tolerance &&
    Math.abs(data[idx + 1] - targetG) <= tolerance &&
    Math.abs(data[idx + 2] - targetB) <= tolerance;

  const visited = new Uint8Array(width * height);
  const stack = [x0, y0];

  while (stack.length > 0) {
    const y = stack.pop()!;
    const x = stack.pop()!;
    const pixelPos = y * width + x;
    if (visited[pixelPos]) continue;

    const idx = pixelPos * 4;
    if (!matchesTarget(idx)) continue;

    visited[pixelPos] = 1;
    data[idx] = fillR;
    data[idx + 1] = fillG;
    data[idx + 2] = fillB;
    data[idx + 3] = 255;

    if (x > 0) stack.push(x - 1, y);
    if (x < width - 1) stack.push(x + 1, y);
    if (y > 0) stack.push(x, y - 1);
    if (y < height - 1) stack.push(x, y + 1);
  }

  ctx.putImageData(imgData, 0, 0);
}

export function DrawingCanvas({
  strokes,
  editable,
  onStrokeComplete,
  onUndo,
  onClear,
}: DrawingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [selectedColor, setSelectedColor] = useState(PALETTE[0].hex);
  const [brushSize, setBrushSize] = useState<number>(4);
  const [tool, setTool] = useState<"pen" | "fill">("pen");
  const [isDrawing, setIsDrawing] = useState(false);
  const currentPointsRef = useRef<{ x: number; y: number }[]>([]);

  const renderAllStrokes = useCallback((strokeList: Stroke[]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (const s of strokeList) {
      if (s.tool === "fill" && s.points.length > 0) {
        floodFillCanvas(ctx, s.points[0].x, s.points[0].y, s.color);
        continue;
      }

      if (s.points.length < 2) continue;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.size || 4;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i].x, s.points[i].y);
      }
      ctx.stroke();
    }
  }, []);

  useEffect(() => {
    renderAllStrokes(strokes);
  }, [strokes, renderAllStrokes]);

  // Keyboard shortcut Ctrl+Z / Cmd+Z for Undo
  useEffect(() => {
    if (!editable || !onUndo) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        onUndo();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [editable, onUndo]);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: Math.round((e.clientX - rect.left) * scaleX),
      y: Math.round((e.clientY - rect.top) * scaleY),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!editable) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCoords(e);

    if (tool === "fill") {
      const fillAction: Stroke = { tool: "fill", color: selectedColor, points: [pt] };
      renderAllStrokes([...strokes, fillAction]);
      onStrokeComplete?.(fillAction);
      return;
    }

    setIsDrawing(true);
    currentPointsRef.current = [pt];
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!editable || !isDrawing || tool !== "pen") return;
    const pt = getCoords(e);
    const pts = currentPointsRef.current;
    pts.push(pt);

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (ctx && pts.length >= 2) {
      const prev = pts[pts.length - 2];
      ctx.strokeStyle = selectedColor;
      ctx.lineWidth = brushSize;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    }
  };

  const handlePointerUp = () => {
    if (!editable || !isDrawing || tool !== "pen") return;
    setIsDrawing(false);
    if (currentPointsRef.current.length >= 2) {
      onStrokeComplete?.({
        tool: "pen",
        color: selectedColor,
        size: brushSize,
        points: currentPointsRef.current,
      });
    }
    currentPointsRef.current = [];
  };

  return (
    <div>
      <canvas
        ref={canvasRef}
        width={300}
        height={200}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{
          width: "100%",
          height: "auto",
          aspectRatio: "3 / 2",
          background: "#ffffff",
          border: "2px solid #0f172a",
          display: "block",
          touchAction: "none",
          cursor: editable ? (tool === "fill" ? "cell" : "crosshair") : "default",
        }}
      />

      {editable && (
        <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
          {/* Row 1: ROYGBIV + Black Swatches & Brush Sizes */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
              {PALETTE.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  title={c.name}
                  onClick={() => setSelectedColor(c.hex)}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 4,
                    background: c.hex,
                    border:
                      selectedColor === c.hex
                        ? "3px solid #7dd3fc"
                        : "1px solid rgba(255,255,255,0.6)",
                    cursor: "pointer",
                    padding: 0,
                  }}
                />
              ))}
            </div>

            <div style={{ display: "flex", gap: 4 }}>
              {BRUSH_SIZES.map((b) => (
                <button
                  key={b.size}
                  type="button"
                  className={`bp-btn ${brushSize === b.size && tool === "pen" ? "" : "bp-btn-outline"}`}
                  onClick={() => {
                    setTool("pen");
                    setBrushSize(b.size);
                  }}
                  style={{ padding: "3px 8px", fontSize: 11 }}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          {/* Row 2: Pen / Fill / Undo / Clear */}
          <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
            <button
              type="button"
              className={`bp-btn ${tool === "pen" ? "" : "bp-btn-outline"}`}
              onClick={() => setTool("pen")}
              style={{ padding: "4px 9px", fontSize: 11 }}
            >
              ✎ Pen
            </button>
            <button
              type="button"
              className={`bp-btn ${tool === "fill" ? "" : "bp-btn-outline"}`}
              onClick={() => setTool("fill")}
              style={{ padding: "4px 9px", fontSize: 11 }}
            >
              🪣 Fill
            </button>
            <button
              type="button"
              className="bp-btn bp-btn-outline"
              disabled={strokes.length === 0}
              onClick={onUndo}
              style={{ padding: "4px 9px", fontSize: 11 }}
            >
              ↶ Undo
            </button>
            <button
              type="button"
              className="bp-btn bp-btn-outline"
              onClick={onClear}
              style={{ padding: "4px 9px", fontSize: 11 }}
            >
              Clear
            </button>
          </div>
        </div>
      )}
    </div>
  );
}