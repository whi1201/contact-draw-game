import { useEffect, useRef, useState } from "react";

export interface Stroke {
  color: string;
  points: { x: number; y: number }[];
}

interface Props {
  strokes: Stroke[];
  editable: boolean;
  onStrokeComplete?: (stroke: Stroke) => void;
  onClear?: () => void;
}

const COLORS = ["#0f172a", "#dc2626", "#2563eb", "#16a34a"];

export function DrawingCanvas({ strokes, editable, onStrokeComplete, onClear }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [color, setColor] = useState("#0f172a");
  const isDrawingRef = useRef(false);
  const currentPointsRef = useRef<{ x: number; y: number }[]>([]);

  // Redraw all saved strokes whenever `strokes` updates
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 4;

    for (const stroke of strokes) {
      if (stroke.points.length < 2) continue;
      ctx.strokeStyle = stroke.color;
      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x * canvas.width, stroke.points[0].y * canvas.height);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x * canvas.width, stroke.points[i].y * canvas.height);
      }
      ctx.stroke();
    }
  }, [strokes]);

  const getNormalizedPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!editable) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pt = getNormalizedPos(e);
    currentPointsRef.current = [pt];
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!editable || !isDrawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const pt = getNormalizedPos(e);
    const prev = currentPointsRef.current[currentPointsRef.current.length - 1];
    currentPointsRef.current.push(pt);

    // Draw locally right away for zero-lag feel
    ctx.strokeStyle = color;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(prev.x * canvas.width, prev.y * canvas.height);
    ctx.lineTo(pt.x * canvas.width, pt.y * canvas.height);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    if (!editable || !isDrawingRef.current) return;
    isDrawingRef.current = false;
    if (currentPointsRef.current.length >= 2) {
      onStrokeComplete?.({
        color,
        points: currentPointsRef.current,
      });
    }
    currentPointsRef.current = [];
  };

  return (
    <div>
      <canvas
        ref={canvasRef}
        width={360}
        height={240}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        style={{
          width: "100%",
          height: "auto",
          aspectRatio: "3 / 2",
          background: "#ffffff",
          border: "2px solid #cbd5e1",
          borderRadius: 12,
          touchAction: "none", // Prevents mobile screen scrolling while drawing
          cursor: editable ? "crosshair" : "default",
          display: "block",
        }}
      />

      {editable && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10 }}>
          <div style={{ display: "flex", gap: 8 }}>
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: "50%",
                  background: c,
                  border: color === c ? "3px solid #f59e0b" : "2px solid #e2e8f0",
                  cursor: "pointer",
                }}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={onClear}
            style={{
              padding: "6px 14px",
              fontSize: 13,
              fontWeight: 700,
              borderRadius: 8,
              border: "1px solid #cbd5e1",
              background: "#f8fafc",
              cursor: "pointer",
            }}
          >
            Clear
          </button>
        </div>
      )}
    </div>
  );
}