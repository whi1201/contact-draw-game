import type { Stroke } from "../DrawingCanvas";
import type { GameState } from "../types";

export function buildShareText(gameState: GameState) {
  const statusBlocks = gameState.drawings
    .map((d) => (d.blockedByGuesser ? "[JAM]" : d.decodedByScorer ? "[RCV]" : "[---]"))
    .join(" ");

  return [
    `BUGGED // CIPHER CRACKED`,
    `Cipher: ${gameState.secretWord} (${gameState.roundNumber} transmissions)`,
    `Final Wave: ${statusBlocks || "[RCV]"}`,
    `Play free: https://bugged-game.pages.dev`,
  ].join("\n");
}

function applyFloodFillToContext(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  startX: number,
  startY: number,
  fillHex: string
) {
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return;

  const cleanHex = fillHex.replace("#", "");
  const rFill = parseInt(cleanHex.slice(0, 2), 16) || 0;
  const gFill = parseInt(cleanHex.slice(2, 4), 16) || 0;
  const bFill = parseInt(cleanHex.slice(4, 6), 16) || 0;

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  const startIdx = (sy * width + sx) * 4;
  const rStart = data[startIdx];
  const gStart = data[startIdx + 1];
  const bStart = data[startIdx + 2];
  const aStart = data[startIdx + 3];

  if (
    Math.abs(rStart - rFill) < 10 &&
    Math.abs(gStart - gFill) < 10 &&
    Math.abs(bStart - bFill) < 10 &&
    aStart === 255
  ) {
    return;
  }

  const visited = new Uint8Array(width * height);
  const stack: number[] = [sx, sy];

  while (stack.length > 0) {
    const y = stack.pop()!;
    const x = stack.pop()!;
    const pos = y * width + x;
    if (visited[pos]) continue;
    visited[pos] = 1;

    const idx = pos * 4;
    if (
      Math.abs(data[idx] - rStart) <= 32 &&
      Math.abs(data[idx + 1] - gStart) <= 32 &&
      Math.abs(data[idx + 2] - bStart) <= 32 &&
      Math.abs(data[idx + 3] - aStart) <= 32
    ) {
      data[idx] = rFill;
      data[idx + 1] = gFill;
      data[idx + 2] = bFill;
      data[idx + 3] = 255;

      if (x > 0) stack.push(x - 1, y);
      if (x < width - 1) stack.push(x + 1, y);
      if (y > 0) stack.push(x, y - 1);
      if (y < height - 1) stack.push(x, y + 1);
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

function renderStrokesToBuffer(strokes: Stroke[]): HTMLCanvasElement {
  const buf = document.createElement("canvas");
  buf.width = 300;
  buf.height = 200;
  const bctx = buf.getContext("2d");
  if (!bctx) return buf;

  bctx.fillStyle = "#ffffff";
  bctx.fillRect(0, 0, 300, 200);

  for (const stroke of strokes) {
    if (stroke.tool === "fill") {
      const pt = stroke.points[0];
      if (pt) {
        applyFloodFillToContext(bctx, 300, 200, pt.x, pt.y, stroke.color || "#0f172a");
      }
      continue;
    }

    if (!stroke.points || stroke.points.length === 0) continue;

    bctx.strokeStyle = stroke.color || "#0f172a";
    bctx.fillStyle = stroke.color || "#0f172a";
    bctx.lineWidth = stroke.size || 3;
    bctx.lineCap = "round";
    bctx.lineJoin = "round";

    if (stroke.points.length === 1) {
      bctx.beginPath();
      bctx.arc(
        stroke.points[0].x,
        stroke.points[0].y,
        (stroke.size || 3) / 2,
        0,
        Math.PI * 2
      );
      bctx.fill();
      continue;
    }

    bctx.beginPath();
    bctx.moveTo(stroke.points[0].x, stroke.points[0].y);
    for (let i = 1; i < stroke.points.length; i++) {
      bctx.lineTo(stroke.points[i].x, stroke.points[i].y);
    }
    bctx.stroke();
  }

  return buf;
}

export function downloadInterceptCard(gameState: GameState, topPlayerName: string) {
  const SCALE = 3;
  const LOGICAL_W = 640;
  const LOGICAL_H = 420;

  const canvas = document.createElement("canvas");
  canvas.width = LOGICAL_W * SCALE;
  canvas.height = LOGICAL_H * SCALE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.scale(SCALE, SCALE);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  ctx.fillStyle = "#1d5ba6";
  ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= LOGICAL_W; x += 20) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, LOGICAL_H);
    ctx.stroke();
  }
  for (let y = 0; y <= LOGICAL_H; y += 20) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(LOGICAL_W, y);
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(255,255,255,0.16)";
  for (let x = 0; x <= LOGICAL_W; x += 100) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, LOGICAL_H);
    ctx.stroke();
  }
  for (let y = 0; y <= LOGICAL_H; y += 100) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(LOGICAL_W, y);
    ctx.stroke();
  }

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3;
  ctx.strokeRect(20, 20, LOGICAL_W - 40, LOGICAL_H - 40);

  ctx.fillStyle = "#7dd3fc";
  ctx.font = "bold 14px 'JetBrains Mono', monospace";
  ctx.fillText("BUGGED // INTERCEPT REPORT", 40, 52);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 32px 'JetBrains Mono', monospace";
  ctx.fillText(`CIPHER: ${gameState.secretWord || "UNKNOWN"}`, 40, 92);

  ctx.font = "15px 'JetBrains Mono', monospace";
  ctx.fillStyle = "#e2e8f0";
  ctx.fillText(
    `CRACKED IN ${gameState.roundNumber} TRANSMISSIONS  •  TOP OPERATOR: ${topPlayerName}`,
    40,
    122
  );

  const featured =
    gameState.drawings.find((d) => d.strokes.length > 0) || gameState.drawings[0];

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(40, 145, 270, 180);

  if (featured) {
    const drawingBuffer = renderStrokesToBuffer(featured.strokes);
    ctx.drawImage(drawingBuffer, 40, 145, 270, 180);

    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(40, 145, 270, 180);

    ctx.fillStyle = "#7dd3fc";
    ctx.font = "bold 13px 'JetBrains Mono', monospace";
    ctx.fillText("FEATURED TRANSMISSION", 332, 172);

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 24px 'JetBrains Mono', monospace";
    ctx.fillText(featured.prompt || "REDACTED", 332, 204);

    ctx.font = "14px 'JetBrains Mono', monospace";
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(`OPERATOR: ${featured.artistName}`, 332, 232);

    const isJammed = featured.blockedByGuesser;
    ctx.strokeStyle = isJammed ? "#f87171" : "#4ade80";
    ctx.fillStyle = isJammed ? "#f87171" : "#4ade80";
    ctx.lineWidth = 3;
    ctx.strokeRect(332, 255, 165, 40);
    ctx.font = "bold 20px 'JetBrains Mono', monospace";
    ctx.fillText(isJammed ? "JAMMED" : "RECEIVED", 362, 282);
  } else {
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(40, 145, 270, 180);
  }

  ctx.fillStyle = "#7dd3fc";
  ctx.font = "bold 15px 'JetBrains Mono', monospace";
  ctx.fillText("PLAY ONLINE: BUGGED-GAME.PAGES.DEV", 40, 380);

  const link = document.createElement("a");
  link.download = `bugged-${(gameState.secretWord || "report").toLowerCase()}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}