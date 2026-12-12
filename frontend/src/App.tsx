import { useState, useRef, useEffect, useCallback } from "react";
import { DrawingCanvas, type Stroke } from "./DrawingCanvas";
import { TutorialModal } from "./TutorialModal";

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: string | HTMLElement,
        options: {
          sitekey: string;
          callback?: (token: string) => void;
          "expired-callback"?: () => void;
          theme?: "light" | "dark" | "auto";
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

interface Player {
  id: string;
  name: string;
  isHost: boolean;
  score: number;
  connected?: boolean;
}

interface DrawingEntry {
  artistId: string;
  artistName: string;
  strokes: Stroke[];
  decodedByScorer: boolean;
  blockedByGuesser: boolean;
  prompt: string | null;
}

interface GameState {
  serverTime?: number;
  phase: "LOBBY" | "PICK_WORD" | "DRAWING" | "GUESSING" | "ROUND_RESULT" | "GAME_OVER";
  gameMode?: "single" | "legacy";
  legacyRemaining?: number;
  legacyTotalRounds?: number;
  phaseEndsAt: number;
  players: Player[];
  groupSize: number;
  isPublic?: boolean;
  guesserId: string | null;
  revealedPrefix: string;
  secretWord: string | null;
  roundNumber: number;
  roundUnlockedLetter: boolean;
  forcedAdvance?: boolean;
  interceptorEmpAvailable?: boolean;
  myPrompt: string | null;
  drawings: DrawingEntry[];
}

interface FeedItem {
  id: string;
  playerName: string;
  isGuesser: boolean;
  text: string;
  highlight: boolean;
}

type SoundEffect = "phase" | "receive" | "jam" | "tick" | "victory";

const SOLO_DRILL_SKETCHES: { word: string; hint: string; strokes: Stroke[] }[] = [
  {
    word: "ROCKET",
    hint: "Starts with R • Aerospace",
    strokes: [
      { color: "#0f172a", size: 4, points: [{ x: 150, y: 30 }, { x: 125, y: 85 }, { x: 125, y: 145 }, { x: 175, y: 145 }, { x: 175, y: 85 }, { x: 150, y: 30 }] },
      { color: "#ef4444", size: 4, points: [{ x: 125, y: 120 }, { x: 100, y: 155 }, { x: 125, y: 145 }] },
      { color: "#ef4444", size: 4, points: [{ x: 175, y: 120 }, { x: 200, y: 155 }, { x: 175, y: 145 }] },
      { color: "#f97316", size: 4, points: [{ x: 135, y: 148 }, { x: 150, y: 180 }, { x: 165, y: 148 }] },
    ],
  },
  {
    word: "ANCHOR",
    hint: "Starts with A • Maritime",
    strokes: [
      { color: "#0f172a", size: 4, points: [{ x: 150, y: 45 }, { x: 150, y: 155 }] },
      { color: "#0f172a", size: 4, points: [{ x: 115, y: 75 }, { x: 185, y: 75 }] },
      { color: "#3b82f6", size: 4, points: [{ x: 100, y: 125 }, { x: 120, y: 155 }, { x: 150, y: 160 }, { x: 180, y: 155 }, { x: 200, y: 125 }] },
    ],
  },
  {
    word: "CROWN",
    hint: "Starts with C • Royalty",
    strokes: [
      { color: "#eab308", size: 5, points: [{ x: 85, y: 145 }, { x: 85, y: 75 }, { x: 120, y: 110 }, { x: 150, y: 65 }, { x: 180, y: 110 }, { x: 215, y: 75 }, { x: 215, y: 145 }, { x: 85, y: 145 }] },
    ],
  },
  {
    word: "HOURGLASS",
    hint: "Starts with H • Timepiece",
    strokes: [
      { color: "#0f172a", size: 4, points: [{ x: 105, y: 40 }, { x: 195, y: 40 }] },
      { color: "#0f172a", size: 4, points: [{ x: 105, y: 160 }, { x: 195, y: 160 }] },
      { color: "#3b82f6", size: 4, points: [{ x: 115, y: 42 }, { x: 185, y: 158 }] },
      { color: "#3b82f6", size: 4, points: [{ x: 185, y: 42 }, { x: 115, y: 158 }] },
      { color: "#eab308", size: 4, points: [{ x: 130, y: 152 }, { x: 150, y: 130 }, { x: 170, y: 152 }] },
    ],
  },
];

function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  return Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}

function getHttpWorkerBase() {
  const liveWorkerUrl = import.meta.env.VITE_WORKER_URL;
  if (liveWorkerUrl) {
    return liveWorkerUrl.replace(/^wss:/, "https:").replace(/^ws:/, "http:");
  }
  const host = window.location.host.replace("-5173", "-8787");
  return `${window.location.protocol}//${host}`;
}

function triggerHaptic(pattern: number | number[]) {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported browsers
  }
}

function buildShareText(gameState: GameState) {
  const statusBlocks = gameState.drawings
    .map((d) => (d.blockedByGuesser ? "🟥" : d.decodedByScorer ? "🟩" : "⬜"))
    .join("");

  return [
    `📡 BUGGED // CIPHER CRACKED`,
    `Cipher: ${gameState.secretWord} (${gameState.roundNumber} transmissions)`,
    `Final Wave: ${statusBlocks || "🟩🟩🟩"}`,
    `Play free: https://bugged-game.pages.dev`,
  ].join("\n");
}

function downloadInterceptCard(gameState: GameState, topPlayerName: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 420;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.fillStyle = "#1d5ba6";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= canvas.width; x += 20) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }
  for (let y = 0; y <= canvas.height; y += 20) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3;
  ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);

  ctx.fillStyle = "#7dd3fc";
  ctx.font = "bold 14px monospace";
  ctx.fillText("BUGGED // INTERCEPT REPORT", 40, 52);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 32px monospace";
  ctx.fillText(`CIPHER: ${gameState.secretWord || "UNKNOWN"}`, 40, 92);

  ctx.font = "16px monospace";
  ctx.fillStyle = "#e2e8f0";
  ctx.fillText(
    `CRACKED IN ${gameState.roundNumber} TRANSMISSIONS  •  TOP OPERATOR: ${topPlayerName}`,
    40,
    122
  );

  const featured =
    gameState.drawings.find((d) => d.strokes.length > 0) || gameState.drawings[0];

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(40, 145, 260, 200);
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 2;
  ctx.strokeRect(40, 145, 260, 200);

  if (featured) {
    ctx.save();
    ctx.translate(40, 145);
    ctx.scale(260 / 300, 1);
    for (const stroke of featured.strokes) {
      if (stroke.tool === "fill" || stroke.points.length < 2) continue;
      ctx.strokeStyle = stroke.color || "#0f172a";
      ctx.lineWidth = stroke.size || 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
      }
      ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = "#7dd3fc";
    ctx.font = "bold 14px monospace";
    ctx.fillText("FEATURED TRANSMISSION", 325, 175);

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 22px monospace";
    ctx.fillText(featured.prompt || "REDACTED", 325, 205);

    ctx.font = "15px monospace";
    ctx.fillText(`OPERATOR: ${featured.artistName}`, 325, 232);

    const isJammed = featured.blockedByGuesser;
    ctx.strokeStyle = isJammed ? "#f87171" : "#4ade80";
    ctx.fillStyle = isJammed ? "#f87171" : "#4ade80";
    ctx.lineWidth = 3;
    ctx.strokeRect(325, 255, 160, 38);
    ctx.font = "bold 20px monospace";
    ctx.fillText(isJammed ? "JAMMED" : "RECEIVED", 355, 281);
  }

  ctx.fillStyle = "#7dd3fc";
  ctx.font = "bold 16px monospace";
  ctx.fillText("PLAY ONLINE: BUGGED-GAME.PAGES.DEV", 40, 382);

  const link = document.createElement("a");
  link.download = `bugged-${(gameState.secretWord || "report").toLowerCase()}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

export default function App() {
  const initialRoomParam =
    new URLSearchParams(window.location.search)
      .get("room")
      ?.trim()
      .toUpperCase()
      .replace(/[^A-Z]/g, "")
      .slice(0, 4) || "";

  const [name, setName] = useState(() => sessionStorage.getItem("bugged_name") || "");
  const [roomCode, setRoomCode] = useState(initialRoomParam);
  const [invitedRoom, setInvitedRoom] = useState(initialRoomParam.length === 4 ? initialRoomParam : "");
  const [groupSize, setGroupSize] = useState(4);
  const [selectedMode, setSelectedMode] = useState<"single" | "legacy">("legacy");
  const [joinedRoom, setJoinedRoom] = useState<string | null>(null);
  const [myId, setMyId] = useState<string>("");
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [wordInput, setWordInput] = useState("");
  const [guessInput, setGuessInput] = useState("");
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [joiningPublic, setJoiningPublic] = useState(false);
  const [showTutorial, setShowTutorial] = useState(() => {
    try {
      return !localStorage.getItem("bugged_seen_tutorial");
    } catch {
      return false;
    }
  });
  const [showScoreDrawer, setShowScoreDrawer] = useState(false);
  const [soloDrillIndex, setSoloDrillIndex] = useState<number | null>(null);
  const [soloDrillInput, setSoloDrillInput] = useState("");
  const [soloDrillSolved, setSoloDrillSolved] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string>("");
  const [muted, setMuted] = useState(() => {
    try {
      return localStorage.getItem("bugged_muted") === "1";
    } catch {
      return false;
    }
  });

  const wsRef = useRef<WebSocket | null>(null);
  const myIdRef = useRef<string>("");
  const mutedRef = useRef<boolean>(muted);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const clockOffsetRef = useRef<number>(0);
  const activeRoomRef = useRef<{ code: string; name: string } | null>(null);
  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);
  const lastTickSecondRef = useRef<number>(-1);

  useEffect(() => {
    mutedRef.current = muted;
    try {
      localStorage.setItem("bugged_muted", muted ? "1" : "0");
    } catch {
      // Ignore storage errors
    }
  }, [muted]);

  // Synthesized Web Audio Radio + Mobile Haptic Feedback Engine
  const playSfx = useCallback((type: SoundEffect) => {
    if (type === "tick") triggerHaptic(20);
    else if (type === "receive") triggerHaptic([35, 30, 50]);
    else if (type === "jam") triggerHaptic(90);
    else if (type === "victory") triggerHaptic([50, 40, 50, 40, 100]);

    if (mutedRef.current) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") {
        ctx.resume();
      }

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === "tick") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(880, now);
        gain.gain.setValueAtTime(0.05, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        osc.start(now);
        osc.stop(now + 0.06);
      } else if (type === "phase") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.setValueAtTime(780, now + 0.08);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.start(now);
        osc.stop(now + 0.18);
      } else if (type === "receive") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(587.33, now);
        osc.frequency.setValueAtTime(880, now + 0.09);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        osc.start(now);
        osc.stop(now + 0.28);
      } else if (type === "jam") {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(175, now);
        osc.frequency.linearRampToValueAtTime(95, now + 0.26);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        osc.start(now);
        osc.stop(now + 0.28);
      } else if (type === "victory") {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        osc.type = "triangle";
        notes.forEach((freq, idx) => {
          osc.frequency.setValueAtTime(freq, now + idx * 0.1);
        });
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
        osc.start(now);
        osc.stop(now + 0.52);
      }
    } catch {
      // Ignore audio autoplay restrictions
    }
  }, []);

  // Render Cloudflare Turnstile widget on home screen when site key is configured
  useEffect(() => {
    const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;
    if (!siteKey || joinedRoom) return;

    const mountWidget = () => {
      if (window.turnstile && turnstileContainerRef.current && !turnstileWidgetIdRef.current) {
        turnstileWidgetIdRef.current = window.turnstile.render(turnstileContainerRef.current, {
          sitekey: siteKey,
          theme: "dark",
          callback: (token) => setTurnstileToken(token),
          "expired-callback": () => setTurnstileToken(""),
        });
      }
    };

    mountWidget();
    const interval = setInterval(mountWidget, 300);
    return () => {
      clearInterval(interval);
      if (window.turnstile && turnstileWidgetIdRef.current) {
        window.turnstile.remove(turnstileWidgetIdRef.current);
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [joinedRoom]);

  // Live countdown timer + final-5-second warning ticks
  useEffect(() => {
    if (!gameState?.phaseEndsAt) {
      setSecondsLeft(0);
      lastTickSecondRef.current = -1;
      return;
    }
    const updateClock = () => {
      const adjustedNow = Date.now() + clockOffsetRef.current;
      const remaining = Math.max(0, Math.ceil((gameState.phaseEndsAt - adjustedNow) / 1000));
      setSecondsLeft(remaining);

      if (
        (gameState.phase === "DRAWING" || gameState.phase === "GUESSING") &&
        remaining > 0 &&
        remaining <= 5 &&
        remaining !== lastTickSecondRef.current
      ) {
        lastTickSecondRef.current = remaining;
        playSfx("tick");
      }
    };
    updateClock();
    const interval = setInterval(updateClock, 250);
    return () => clearInterval(interval);
  }, [gameState?.phaseEndsAt, gameState?.phase, playSfx]);

  // Auto-reconnect when mobile user returns to browser tab within 15s grace window
  useEffect(() => {
    const handleVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        activeRoomRef.current &&
        (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED)
      ) {
        const savedToken = sessionStorage.getItem("bugged_session_token");
        if (savedToken) {
          connectToRoom(activeRoomRef.current.code, {
            mode: "join",
            reconnectToken: savedToken,
          });
        }
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  });

  const sendAction = (payload: object) => {
    wsRef.current?.send(JSON.stringify(payload));
  };

  const connectToRoom = (
    code: string,
    options: { mode: "create" | "join"; size?: number; isPublic?: boolean; reconnectToken?: string }
  ) => {
    const cleanName = (name || sessionStorage.getItem("bugged_name") || "").trim();
    if (!cleanName) {
      setErrorMsg("Enter your callsign first!");
      return;
    }

    sessionStorage.setItem("bugged_name", cleanName);
    const cleanCode = code.trim().toUpperCase();
    const params = new URLSearchParams({
      room: cleanCode,
      mode: options.mode,
      name: cleanName,
      ...(options.size ? { size: String(options.size) } : {}),
      ...(options.isPublic ? { public: "1" } : {}),
      ...(options.reconnectToken ? { token: options.reconnectToken } : {}),
      ...(turnstileToken ? { cf_token: turnstileToken } : {}),
    });

    const liveWorkerUrl = import.meta.env.VITE_WORKER_URL;
    let wsUrl = "";
    if (liveWorkerUrl) {
      wsUrl = `${liveWorkerUrl}/ws?${params.toString()}`;
    } else {
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const host = window.location.host.replace("-5173", "-8787");
      wsUrl = `${protocol}//${host}/ws?${params.toString()}`;
    }

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);

      if (data.type === "WELCOME") {
        myIdRef.current = data.playerId;
        setMyId(data.playerId);
        setJoinedRoom(cleanCode);
        setInvitedRoom("");
        setErrorMsg(null);
        activeRoomRef.current = { code: cleanCode, name: cleanName };
        if (data.sessionToken) {
          sessionStorage.setItem("bugged_session_token", data.sessionToken);
        }
        if (window.location.search) {
          window.history.replaceState({}, "", "/");
        }
        playSfx("phase");
      }

      if (data.type === "CIPHER_SUGGESTION" && data.word) {
        setWordInput(data.word);
        setErrorMsg(null);
      }

      if (data.type === "GAME_STATE") {
        if (typeof data.serverTime === "number") {
          clockOffsetRef.current = data.serverTime - Date.now();
        }
        if (data.phase !== "LOBBY") {
          setSoloDrillIndex(null);
        }
        setGameState((prev) => {
          if (prev?.phase !== data.phase) {
            setFeed([]);
            if (data.phase === "GAME_OVER") {
              playSfx("victory");
            } else if (prev && data.phase !== "LOBBY") {
              playSfx("phase");
            }
          }
          return data;
        });
        setErrorMsg(null);
      }

      if (data.type === "STROKE_ADDED") {
        if (data.artistId === myIdRef.current) return;
        setGameState((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            drawings: prev.drawings.map((d) =>
              d.artistId === data.artistId ? { ...d, strokes: [...d.strokes, data.stroke] } : d
            ),
          };
        });
      }

      if (data.type === "STROKE_UNDONE") {
        if (data.artistId === myIdRef.current) return;
        setGameState((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            drawings: prev.drawings.map((d) =>
              d.artistId === data.artistId ? { ...d, strokes: d.strokes.slice(0, -1) } : d
            ),
          };
        });
      }

      if (data.type === "CANVAS_CLEARED") {
        if (data.artistId === myIdRef.current) return;
        setGameState((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            drawings: prev.drawings.map((d) =>
              d.artistId === data.artistId ? { ...d, strokes: [] } : d
            ),
          };
        });
      }

      if (data.type === "GUESS_FEED") {
        if (data.highlight) {
          playSfx(data.isGuesser ? "jam" : "receive");
        }
        setFeed((prev) => [
          {
            id: crypto.randomUUID(),
            playerName: data.playerName,
            isGuesser: data.isGuesser,
            text: data.text,
            highlight: data.highlight,
          },
          ...prev.slice(0, 14),
        ]);
      }

      if (data.type === "ERROR") {
        setErrorMsg(data.message);
        playSfx("jam");
        if (window.turnstile && turnstileWidgetIdRef.current) {
          window.turnstile.reset(turnstileWidgetIdRef.current);
          setTurnstileToken("");
        }
      }
    };

    ws.onclose = (ev) => {
      if (ev.code === 1008) {
        activeRoomRef.current = null;
        sessionStorage.removeItem("bugged_session_token");
        setJoinedRoom(null);
        setGameState(null);
      }
    };
  };

  const handleJoinPublicQueue = async () => {
    if (!name.trim()) {
      setErrorMsg("Enter your callsign first!");
      return;
    }
    setJoiningPublic(true);
    setErrorMsg(null);
    try {
      const query = turnstileToken ? `?cf_token=${encodeURIComponent(turnstileToken)}` : "";
      const res = await fetch(`${getHttpWorkerBase()}/public-match${query}`);
      const match = (await res.json()) as {
        code?: string;
        mode?: "create" | "join";
        isPublic?: boolean;
        error?: string;
      };
      if (!res.ok || !match.code || !match.mode) {
        setErrorMsg(match.error || "Bot check failed. Please try again.");
        if (window.turnstile && turnstileWidgetIdRef.current) {
          window.turnstile.reset(turnstileWidgetIdRef.current);
          setTurnstileToken("");
        }
        return;
      }
      connectToRoom(match.code, {
        mode: match.mode,
        size: 6,
        isPublic: true,
      });
    } catch {
      setErrorMsg("Unable to reach Public Frequency relay. Try again.");
    } finally {
      setJoiningPublic(false);
    }
  };

  const MuteButton = (
    <button
      className="bp-btn bp-btn-outline"
      onClick={() => setMuted((m) => !m)}
      title={muted ? "Unmute Radio Audio" : "Mute Radio Audio"}
      style={{ padding: "6px 10px", fontSize: 12 }}
    >
      {muted ? "🔇" : "🔊"}
    </button>
  );

  // --- JOIN / CREATE SCREEN ---
  if (!joinedRoom || !gameState) {
    return (
      <div className="bp-container" style={{ maxWidth: 480 }}>
        {showTutorial && <TutorialModal onClose={() => setShowTutorial(false)} />}

        <div className="bp-header">
          <div>
            <h1 className="bp-title">BUGGED</h1>
            <div className="mono" style={{ fontSize: 12, opacity: 0.85, marginTop: 4 }}>
              VISUAL SIGNAL INTERCEPTION
            </div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            {MuteButton}
            <button
              className="bp-btn bp-btn-outline"
              onClick={() => setShowTutorial(true)}
              style={{ padding: "6px 10px", fontSize: 11 }}
            >
              30s Briefing
            </button>
          </div>
        </div>

        {errorMsg && (
          <div
            className="bp-card mono"
            style={{
              borderColor: "var(--bp-red)",
              color: "var(--bp-red)",
              padding: "12px 14px",
              fontSize: 13,
            }}
          >
            ⚠ {errorMsg}
          </div>
        )}

        <div className="bp-card">
          <span className="bp-card-label">OPERATOR ID</span>
          <label className="mono" style={{ display: "block", fontSize: 13, marginBottom: 8 }}>
            CALLSIGN
          </label>
          <input
            className="bp-input"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && invitedRoom) {
                connectToRoom(invitedRoom, { mode: "join" });
              }
            }}
            placeholder="e.g. ECHO-7"
          />
          {import.meta.env.VITE_TURNSTILE_SITE_KEY && (
            <div ref={turnstileContainerRef} style={{ marginTop: 12 }} />
          )}
        </div>

        {/* ONE-CLICK INVITE BANNER */}
        {invitedRoom && (
          <div className="bp-card" style={{ borderColor: "var(--bp-amber)" }}>
            <span
              className="bp-card-label"
              style={{ borderColor: "var(--bp-amber)", color: "var(--bp-amber)" }}
            >
              INCOMING FREQUENCY INVITE
            </span>
            <p className="mono" style={{ fontSize: 13, marginTop: 0, marginBottom: 12 }}>
              You were invited to frequency <strong>{invitedRoom}</strong>. Enter your callsign above to join.
            </p>
            <button
              className="bp-btn"
              onClick={() => connectToRoom(invitedRoom, { mode: "join" })}
              style={{
                width: "100%",
                background: "var(--bp-amber)",
                borderColor: "var(--bp-amber)",
                color: "#1e1b09",
              }}
            >
              Join Frequency {invitedRoom} →
            </button>
          </div>
        )}

        {/* PUBLIC FREQUENCY QUEUE */}
        <div className="bp-card" style={{ borderColor: "var(--bp-cyan)" }}>
          <span
            className="bp-card-label"
            style={{ borderColor: "var(--bp-cyan)", color: "var(--bp-cyan)" }}
          >
            OPEN CHANNEL
          </span>
          <p className="mono" style={{ fontSize: 12, marginTop: 0, marginBottom: 12, opacity: 0.9 }}>
            Jump directly into an active public frequency with other online operators.
          </p>
          <button
            className="bp-btn"
            disabled={joiningPublic}
            onClick={handleJoinPublicQueue}
            style={{ width: "100%", background: "var(--bp-cyan)", borderColor: "var(--bp-cyan)" }}
          >
            {joiningPublic ? "Scanning Frequencies..." : "Join Public Frequency"}
          </button>
        </div>

        {/* PRIVATE FREQUENCY */}
        <div className="bp-card">
          <span className="bp-card-label">PRIVATE FREQUENCY</span>
          <label className="mono" style={{ display: "block", fontSize: 13, marginBottom: 8 }}>
            SQUAD CAPACITY: <strong>{groupSize} OPERATORS</strong>
          </label>
          <input
            type="range"
            min={3}
            max={12}
            value={groupSize}
            onChange={(e) => setGroupSize(Number(e.target.value))}
            style={{ width: "100%", marginBottom: 14, accentColor: "#7dd3fc" }}
          />
          <button
            className="bp-btn"
            onClick={() => connectToRoom(generateRoomCode(), { mode: "create", size: groupSize })}
            style={{ width: "100%" }}
          >
            Open Private Frequency
          </button>
        </div>

        {/* DIRECT TUNE IN */}
        <div className="bp-card">
          <span className="bp-card-label">DIRECT TUNE IN</span>
          <input
            className="bp-input"
            value={roomCode}
            onChange={(e) => {
              setRoomCode(e.target.value.toUpperCase());
              if (errorMsg) setErrorMsg(null);
            }}
            maxLength={4}
            placeholder="4-LETTER FREQ"
            style={{ textAlign: "center", letterSpacing: 6, fontSize: 20, marginBottom: 12 }}
          />
          <button
            className="bp-btn bp-btn-outline"
            onClick={() => {
              if (roomCode.trim().length !== 4) {
                setErrorMsg("Enter a valid 4-letter frequency code!");
                return;
              }
              connectToRoom(roomCode.trim(), { mode: "join" });
            }}
            style={{ width: "100%" }}
          >
            Tune Into Frequency
          </button>
        </div>
      </div>
    );
  }

  const me = gameState.players.find((p) => p.id === myId);
  const amIHost = Boolean(me?.isHost);
  const amIInterceptor = myId === gameState.guesserId;
  const interceptorObj = gameState.players.find((p) => p.id === gameState.guesserId);
  const myDrawing = gameState.drawings.find((d) => d.artistId === myId);

  // --- 1. LOBBY PHASE ---
  if (gameState.phase === "LOBBY") {
    const missingCount = Math.max(0, 3 - gameState.players.length);
    const activeDrill = soloDrillIndex !== null ? SOLO_DRILL_SKETCHES[soloDrillIndex] : null;

    return (
      <div className="bp-container" style={{ maxWidth: 480 }}>
        <div className="bp-header">
          <div>
            <div className="mono" style={{ fontSize: 11, color: "var(--bp-cyan)" }}>
              {gameState.isPublic ? "PUBLIC FREQUENCY" : "PRIVATE FREQUENCY"}
            </div>
            <div className="mono" style={{ fontSize: 34, fontWeight: 800, letterSpacing: 6 }}>
              {joinedRoom}
            </div>
          </div>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            {MuteButton}
            <button
              className="bp-btn"
              onClick={() => {
                const inviteUrl = `${window.location.origin}/?room=${joinedRoom}`;
                navigator.clipboard.writeText(inviteUrl);
                setCopiedInvite(true);
                setTimeout(() => setCopiedInvite(false), 2000);
              }}
              style={{ padding: "8px 12px", fontSize: 12 }}
            >
              {copiedInvite ? "Copied Link ✓" : "Copy Invite Link"}
            </button>
          </div>
        </div>

        <div className="bp-card">
          <span className="bp-card-label">
            CONNECTED OPERATORS ({gameState.players.length} / {gameState.groupSize})
          </span>
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {gameState.players.map((p) => (
              <li
                key={p.id}
                className="mono"
                style={{
                  padding: "10px 14px",
                  marginBottom: 8,
                  border: p.id === myId ? "2px solid var(--bp-cyan)" : "1px solid rgba(255,255,255,0.35)",
                  background: p.id === myId ? "rgba(125, 211, 252, 0.16)" : "rgba(255,255,255,0.06)",
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 14,
                  opacity: p.connected === false ? 0.5 : 1,
                }}
              >
                <span>
                  {p.name} {p.id === myId && "[YOU]"}{" "}
                  {p.connected === false && "(RECONNECTING...)"}
                </span>
                {p.isHost && <span style={{ color: "var(--bp-amber)" }}>★ LEAD</span>}
              </li>
            ))}
          </ul>

          {missingCount > 0 && (
            <div
              className="mono"
              style={{
                padding: "10px 12px",
                marginTop: 8,
                background: "rgba(125, 211, 252, 0.12)",
                border: "1px dashed var(--bp-cyan)",
                fontSize: 12,
                textAlign: "center",
              }}
            >
              Awaiting <strong>{missingCount}</strong> more operator{missingCount > 1 ? "s" : ""} to unlock transmission...
            </div>
          )}

          {amIHost ? (
            <div style={{ marginTop: 14 }}>
              <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                <button
                  type="button"
                  className={`bp-btn ${selectedMode === "legacy" ? "" : "bp-btn-outline"}`}
                  onClick={() => setSelectedMode("legacy")}
                  style={{ flex: 1, fontSize: 12, padding: "8px 6px" }}
                >
                  🏆 Legacy Series
                </button>
                <button
                  type="button"
                  className={`bp-btn ${selectedMode === "single" ? "" : "bp-btn-outline"}`}
                  onClick={() => setSelectedMode("single")}
                  style={{ flex: 1, fontSize: 12, padding: "8px 6px" }}
                >
                  ⚡ Quick Cipher
                </button>
              </div>
              <p
                className="mono"
                style={{ fontSize: 11, opacity: 0.85, margin: "0 0 10px 0", textAlign: "center" }}
              >
                {selectedMode === "legacy"
                  ? `Everyone plays Interceptor once (${Math.max(3, gameState.players.length)} ciphers total). Highest cumulative score wins.`
                  : "Single cipher match with one random Interceptor."}
              </p>
              <button
                className="bp-btn"
                disabled={gameState.players.length < 3}
                onClick={() => sendAction({ type: "START_GAME", gameMode: selectedMode })}
                style={{ width: "100%" }}
              >
                {gameState.players.length < 3 ? `Awaiting ${missingCount} More Operator${missingCount > 1 ? "s" : ""}...` : "Initiate Transmission"}
              </button>
            </div>
          ) : (
            <p className="mono" style={{ textAlign: "center", fontSize: 13, opacity: 0.85, marginTop: 16 }}>
              Standing by for Frequency Lead to initiate...
            </p>
          )}
        </div>

        {/* SOLO WARMUP DRILL WHILE WAITING IN LOBBY */}
        {missingCount > 0 && (
          <div className="bp-card" style={{ borderColor: "var(--bp-amber)" }}>
            <span
              className="bp-card-label"
              style={{ borderColor: "var(--bp-amber)", color: "var(--bp-amber)" }}
            >
              STANDBY TRAINING SIMULATOR
            </span>
            {!activeDrill ? (
              <div style={{ textAlign: "center" }}>
                <p className="mono" style={{ fontSize: 12, marginTop: 0, marginBottom: 12, opacity: 0.9 }}>
                  Warm up your decoding speed while waiting for operators to tune in.
                </p>
                <button
                  type="button"
                  className="bp-btn bp-btn-outline"
                  onClick={() => {
                    setSoloDrillIndex(0);
                    setSoloDrillInput("");
                    setSoloDrillSolved(false);
                  }}
                  style={{ width: "100%" }}
                >
                  🎯 Launch Solo Intercept Drill
                </button>
              </div>
            ) : (
              <div>
                <div
                  className="mono"
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 12,
                    marginBottom: 8,
                    color: "var(--bp-cyan)",
                  }}
                >
                  <span>{activeDrill.hint}</span>
                  <button
                    type="button"
                    onClick={() => setSoloDrillIndex(null)}
                    style={{
                      background: "none",
                      border: "none",
                      color: "var(--bp-white)",
                      cursor: "pointer",
                      fontSize: 12,
                    }}
                  >
                    Close ✕
                  </button>
                </div>

                <div style={{ position: "relative", marginBottom: 10 }}>
                  {soloDrillSolved && (
                    <div style={{ position: "absolute", top: 10, right: 10, zIndex: 5 }}>
                      <span className="stamp-received">RECEIVED!</span>
                    </div>
                  )}
                  <DrawingCanvas strokes={activeDrill.strokes} editable={false} />
                </div>

                {!soloDrillSolved ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (soloDrillInput.trim().toUpperCase() === activeDrill.word) {
                        setSoloDrillSolved(true);
                        playSfx("receive");
                      }
                    }}
                    style={{ display: "flex", gap: 8 }}
                  >
                    <input
                      className="bp-input"
                      value={soloDrillInput}
                      onChange={(e) => setSoloDrillInput(e.target.value.toUpperCase())}
                      placeholder="Decode sketch word..."
                    />
                    <button type="submit" className="bp-btn bp-btn-receive">
                      Decode
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    className="bp-btn"
                    onClick={() => {
                      setSoloDrillIndex((prev) => ((prev ?? 0) + 1) % SOLO_DRILL_SKETCHES.length);
                      setSoloDrillInput("");
                      setSoloDrillSolved(false);
                    }}
                    style={{ width: "100%" }}
                  >
                    Next Practice Signal →
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // --- 2. PICK CIPHER PHASE ---
  if (gameState.phase === "PICK_WORD") {
    const isLegacy = gameState.gameMode === "legacy";
    const completedTurns = isLegacy
      ? (gameState.legacyTotalRounds || gameState.players.length) - (gameState.legacyRemaining ?? 0)
      : 0;

    return (
      <div className="bp-container" style={{ maxWidth: 480, textAlign: "center" }}>
        <div className="bp-card" style={{ marginTop: 24 }}>
          <span className="bp-card-label">
            {isLegacy
              ? `LEGACY SERIES // CIPHER ${completedTurns} OF ${gameState.legacyTotalRounds}`
              : "ASSIGNMENT BRIEFING"}
          </span>
          {amIInterceptor ? (
            <>
              <div className="badge-role role-interceptor">📡 ROLE: INTERCEPTOR</div>
              <h2 style={{ marginTop: 16, marginBottom: 8 }}>Set the Target Cipher</h2>
              <p style={{ fontSize: 14, opacity: 0.9 }}>
                Broadcasters will decode your cipher one character at a time.
              </p>
              <input
                className="bp-input"
                value={wordInput}
                onChange={(e) => setWordInput(e.target.value.toUpperCase())}
                maxLength={12}
                placeholder="e.g. SATELLITE"
                style={{ fontSize: 22, textAlign: "center", letterSpacing: 4, marginTop: 12 }}
              />
              {errorMsg && (
                <p className="mono" style={{ color: "var(--bp-red)", fontSize: 13, marginTop: 8 }}>
                  ⚠ {errorMsg}
                </p>
              )}
              <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                <button
                  type="button"
                  className="bp-btn bp-btn-outline"
                  onClick={() => sendAction({ type: "RANDOM_CIPHER" })}
                  style={{ flex: 1, fontSize: 12 }}
                >
                  🎲 Random Cipher
                </button>
                <button
                  type="button"
                  className="bp-btn"
                  onClick={() => {
                    sendAction({ type: "SUBMIT_SECRET_WORD", word: wordInput });
                    setWordInput("");
                  }}
                  style={{ flex: 2 }}
                >
                  Encrypt Cipher
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="badge-role role-broadcaster">📻 ROLE: BROADCASTER</div>
              <h2 style={{ marginTop: 18, marginBottom: 8 }}>Monitoring {interceptorObj?.name}...</h2>
              <p style={{ fontSize: 14, opacity: 0.9 }}>
                The Interceptor is encrypting a cipher for your squad to crack.
              </p>
            </>
          )}
        </div>
      </div>
    );
  }

  // --- Shared Blueprint Header + Live Scoreboard Drawer for Active Phases ---
  const displayChars = amIInterceptor
    ? (gameState.secretWord || "").split("")
    : [...gameState.revealedPrefix.split(""), "?"];

  const liveSortedPlayers = [...gameState.players].sort((a, b) => b.score - a.score);

  const TopHeader = (
    <div>
      <div className="bp-header" style={{ marginBottom: showScoreDrawer ? 8 : 16 }}>
        <div>
          <div className="mono" style={{ fontSize: 11, color: "var(--bp-cyan)", letterSpacing: 1 }}>
            {amIInterceptor ? "TARGET CIPHER" : "DECODED CIPHER STREAM"}
          </div>
          <div className="cipher-slots" style={{ justifyContent: "flex-start", margin: "6px 0 0 0" }}>
            {displayChars.map((ch, idx) => (
              <div key={idx} className="cipher-box" style={{ width: 34, height: 40, fontSize: 18 }}>
                {ch}
              </div>
            ))}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            className="bp-btn bp-btn-outline"
            onClick={() => setShowScoreDrawer((s) => !s)}
            title="Toggle Live Standings"
            style={{ padding: "6px 9px", fontSize: 11 }}
          >
            🏆 {me?.score ?? 0}
          </button>
          {MuteButton}
          <div style={{ textAlign: "right" }}>
            <div className="mono" style={{ fontSize: 11, color: "var(--bp-cyan)" }}>
              WINDOW
            </div>
            <div
              className="mono"
              style={{
                fontSize: 28,
                fontWeight: 800,
                color: secondsLeft <= 5 ? "var(--bp-red)" : "var(--bp-white)",
              }}
            >
              {secondsLeft}s
            </div>
          </div>
        </div>
      </div>

      {/* Collapsible Live Standings Drawer */}
      {showScoreDrawer && (
        <div
          className="bp-card mono"
          style={{
            padding: "10px 12px",
            marginBottom: 14,
            borderColor: "var(--bp-amber)",
            fontSize: 12,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6, color: "var(--bp-amber)" }}>
            <strong>LIVE OPERATOR STANDINGS</strong>
            <span>{gameState.gameMode === "legacy" ? "LEGACY SERIES" : "QUICK CIPHER"}</span>
          </div>
          {liveSortedPlayers.map((p, idx) => (
            <div
              key={p.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                padding: "3px 0",
                borderTop: idx > 0 ? "1px solid rgba(255,255,255,0.15)" : "none",
              }}
            >
              <span>
                #{idx + 1} {p.name} {p.id === gameState.guesserId ? "[INT]" : ""}
              </span>
              <strong>{p.score} PTS</strong>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  // --- 3. DRAWING / SCHEMATIC PHASE (30s) ---
  if (gameState.phase === "DRAWING") {
    return (
      <div className="bp-container" style={{ maxWidth: 520 }}>
        {TopHeader}

        {myDrawing ? (
          <div className="bp-card">
            <span className="bp-card-label">TRANSMITTING SCHEMATIC</span>
            <div style={{ textAlign: "center", marginBottom: 12 }}>
              <span className="mono" style={{ fontSize: 11, color: "var(--bp-cyan)" }}>
                SKETCH THIS SIGNAL KEY:
              </span>
              <div className="mono" style={{ fontSize: 26, fontWeight: 800, letterSpacing: 2 }}>
                {myDrawing.prompt}
              </div>
              <div style={{ fontSize: 12, opacity: 0.85, marginTop: 2 }}>
                Keep it cryptic for {interceptorObj?.name}, readable for Broadcasters!
              </div>
            </div>
            <DrawingCanvas
              strokes={myDrawing.strokes}
              editable={true}
              onStrokeComplete={(stroke) => {
                setGameState((prev) =>
                  prev
                    ? {
                        ...prev,
                        drawings: prev.drawings.map((d) =>
                          d.artistId === myId ? { ...d, strokes: [...d.strokes, stroke] } : d
                        ),
                      }
                    : prev
                );
                sendAction({ type: "ADD_STROKE", stroke });
              }}
              onUndo={() => {
                setGameState((prev) =>
                  prev
                    ? {
                        ...prev,
                        drawings: prev.drawings.map((d) =>
                          d.artistId === myId ? { ...d, strokes: d.strokes.slice(0, -1) } : d
                        ),
                      }
                    : prev
                );
                sendAction({ type: "UNDO_STROKE" });
              }}
              onClear={() => {
                setGameState((prev) =>
                  prev
                    ? {
                        ...prev,
                        drawings: prev.drawings.map((d) =>
                          d.artistId === myId ? { ...d, strokes: [] } : d
                        ),
                      }
                    : prev
                );
                sendAction({ type: "CLEAR_CANVAS" });
              }}
            />
          </div>
        ) : (
          <div>
            <div
              className="bp-card mono"
              style={{
                padding: "10px 14px",
                fontSize: 13,
                textAlign: "center",
                borderColor: amIInterceptor ? "var(--bp-amber)" : "var(--bp-cyan)",
              }}
            >
              {amIInterceptor
                ? `📡 INTERCEPT FEED: Broadcasters are sketching keys starting with "${gameState.revealedPrefix.slice(-1)}"`
                : `📻 INCOMING FEED: Broadcasters are sketching keys starting with "${gameState.revealedPrefix.slice(-1)}"`}
            </div>
            <div style={{ display: "grid", gap: 14 }}>
              {gameState.drawings.map((d) => (
                <div key={d.artistId} className="bp-card" style={{ marginBottom: 0 }}>
                  <span className="bp-card-label">CH // {d.artistName}</span>
                  <DrawingCanvas strokes={d.strokes} editable={false} />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- 4. GUESSING / INTERCEPT PHASE ---
  if (gameState.phase === "GUESSING") {
    const amIOnlyArtist = gameState.drawings.length === 1 && myDrawing;

    return (
      <div className="bp-container" style={{ maxWidth: 520 }}>
        {TopHeader}

        <div
          className="mono"
          style={{
            textAlign: "center",
            marginBottom: 14,
            fontWeight: 700,
            fontSize: 13,
            color: amIInterceptor ? "var(--bp-amber)" : "var(--bp-green)",
          }}
        >
          {amIInterceptor
            ? `⚡ INTERCEPT & JAM TRANSMISSIONS STARTING WITH "${gameState.revealedPrefix.slice(-1)}"!`
            : `⚡ DECODE TRANSMISSIONS STARTING WITH "${gameState.revealedPrefix.slice(-1)}"!`}
        </div>

        <div style={{ display: "grid", gap: 14, marginBottom: 14 }}>
          {gameState.drawings.map((d) => (
            <div
              key={d.artistId}
              className="bp-card"
              style={{
                marginBottom: 0,
                borderColor: d.blockedByGuesser
                  ? "var(--bp-red)"
                  : d.decodedByScorer
                  ? "var(--bp-green)"
                  : "var(--bp-white)",
              }}
            >
              <span className="bp-card-label">
                {d.artistName} {d.prompt ? `// ${d.prompt}` : ""}
              </span>
              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  alignItems: "center",
                  gap: 8,
                  marginBottom: 8,
                  minHeight: 26,
                }}
              >
                {amIInterceptor &&
                  gameState.interceptorEmpAvailable &&
                  gameState.players.length >= 7 &&
                  !d.blockedByGuesser && (
                    <button
                      className="bp-btn bp-btn-jam"
                      onClick={() => sendAction({ type: "USE_EMP", artistId: d.artistId })}
                      style={{ padding: "3px 8px", fontSize: 11 }}
                    >
                      ⚡ EMP Jam (1x)
                    </button>
                  )}

                {d.blockedByGuesser ? (
                  <span className="stamp-jammed">JAMMED</span>
                ) : d.decodedByScorer ? (
                  <span className="stamp-received">RECEIVED (HOLDING)</span>
                ) : (
                  <span className="mono" style={{ fontSize: 11, opacity: 0.75 }}>
                    SIGNAL OPEN
                  </span>
                )}
              </div>
              <DrawingCanvas strokes={d.strokes} editable={false} />
            </div>
          ))}
        </div>

        {!amIOnlyArtist ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!guessInput.trim()) return;
              sendAction({ type: "SUBMIT_GUESS", guess: guessInput });
              setGuessInput("");
            }}
            style={{ display: "flex", gap: 8 }}
          >
            <input
              className="bp-input"
              autoFocus
              value={guessInput}
              onChange={(e) => setGuessInput(e.target.value.toUpperCase())}
              placeholder={`KEY STARTING WITH ${gameState.revealedPrefix.slice(-1)}...`}
              style={{ flex: 1, textTransform: "uppercase" }}
            />
            <button
              type="submit"
              className={`bp-btn ${amIInterceptor ? "bp-btn-jam" : "bp-btn-receive"}`}
            >
              {amIInterceptor ? "Jam" : "Decode"}
            </button>
          </form>
        ) : (
          <div className="bp-card mono" style={{ textAlign: "center", fontSize: 13, padding: 12 }}>
            Signal broadcast active. Awaiting squad reception...
          </div>
        )}

        <div className="bp-card" style={{ marginTop: 14, padding: 12, maxHeight: 120, overflowY: "auto" }}>
          <span className="bp-card-label">FREQUENCY LOG</span>
          {feed.length === 0 ? (
            <div className="mono" style={{ fontSize: 12, opacity: 0.7, textAlign: "center" }}>
              Monitoring radio traffic...
            </div>
          ) : (
            feed.map((item) => (
              <div
                key={item.id}
                className="mono"
                style={{
                  fontSize: 12,
                  padding: "3px 0",
                  fontWeight: item.highlight ? 700 : 400,
                  color: item.highlight
                    ? item.isGuesser
                      ? "var(--bp-red)"
                      : "var(--bp-green)"
                    : "var(--bp-white)",
                }}
              >
                <strong>[{item.playerName}]:</strong> {item.text}
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // --- 5. ROUND RESULT PHASE (5s) ---
  if (gameState.phase === "ROUND_RESULT") {
    return (
      <div className="bp-container" style={{ maxWidth: 480, textAlign: "center" }}>
        {TopHeader}
        <div
          className="bp-card"
          style={{
            borderColor: gameState.forcedAdvance
              ? "var(--bp-amber)"
              : gameState.roundUnlockedLetter
              ? "var(--bp-green)"
              : "var(--bp-red)",
          }}
        >
          <span className="bp-card-label">TRANSMISSION REPORT</span>
          <h2
            style={{
              margin: "6px 0 8px 0",
              color: gameState.forcedAdvance
                ? "var(--bp-amber)"
                : gameState.roundUnlockedLetter
                ? "var(--bp-green)"
                : "var(--bp-red)",
            }}
          >
            {gameState.forcedAdvance
              ? "SIGNAL OVERRIDE // CHARACTER FORCE-UNLOCKED"
              : gameState.roundUnlockedLetter
              ? "SIGNAL RECEIVED // CHARACTER UNLOCKED"
              : "ALL SIGNALS JAMMED"}
          </h2>
          <p className="mono" style={{ margin: 0, fontSize: 13 }}>
            {gameState.forcedAdvance
              ? `2-strike stalemate override. Advancing to character "${gameState.revealedPrefix.slice(-1)}".`
              : gameState.roundUnlockedLetter
              ? `Next transmission locks onto character "${gameState.revealedPrefix.slice(-1)}".`
              : `Cipher blocked. Re-transmitting on character "${gameState.revealedPrefix.slice(-1)}".`}
          </p>
        </div>

        <div className="bp-card" style={{ textAlign: "left" }}>
          <span className="bp-card-label">KEY LOG</span>
          {gameState.drawings.map((d) => (
            <div
              key={d.artistId}
              className="mono"
              style={{
                padding: "10px 12px",
                marginBottom: 8,
                border: "1px solid rgba(255,255,255,0.3)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                fontSize: 13,
              }}
            >
              <span>
                {d.artistName}: <strong>{d.prompt}</strong>
              </span>
              {d.blockedByGuesser ? (
                <span className="stamp-jammed">JAMMED</span>
              ) : d.decodedByScorer ? (
                <span className="stamp-received">RECEIVED</span>
              ) : (
                <span style={{ opacity: 0.7 }}>LOST</span>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // --- 6. GAME OVER PHASE ---
  const sortedPlayers = [...gameState.players].sort((a, b) => b.score - a.score);
  const isLegacy = gameState.gameMode === "legacy";
  const hasMoreLegacyTurns = isLegacy && (gameState.legacyRemaining ?? 0) > 0;
  const completedLegacyTurns = isLegacy
    ? (gameState.legacyTotalRounds || gameState.players.length) - (gameState.legacyRemaining ?? 0)
    : 0;

  return (
    <div className="bp-container" style={{ maxWidth: 480, textAlign: "center" }}>
      <div className="bp-card" style={{ marginTop: 20 }}>
        <span className="bp-card-label">
          {isLegacy
            ? hasMoreLegacyTurns
              ? `LEGACY SERIES // CIPHER ${completedLegacyTurns} OF ${gameState.legacyTotalRounds}`
              : "LEGACY SERIES COMPLETE // FINAL PODIUM"
            : "DECRYPTION COMPLETE"}
        </span>
        <h2 style={{ marginBottom: 8 }}>
          {isLegacy && !hasMoreLegacyTurns ? "SERIES CHAMPION CROWNED" : "FULL CIPHER CRACKED"}
        </h2>
        <div className="cipher-slots">
          {(gameState.secretWord || "").split("").map((ch, idx) => (
            <div key={idx} className="cipher-box" style={{ borderColor: "var(--bp-green)", color: "var(--bp-green)" }}>
              {ch}
            </div>
          ))}
        </div>
        <p className="mono" style={{ fontSize: 13, opacity: 0.85 }}>
          Decoded in {gameState.roundNumber} transmissions
        </p>

        {/* SHAREABLE INTERCEPT REPORT BUTTONS */}
        <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
          <button
            className="bp-btn"
            onClick={() => {
              navigator.clipboard.writeText(buildShareText(gameState));
              setCopiedSummary(true);
              setTimeout(() => setCopiedSummary(false), 2000);
            }}
            style={{ flex: 1, background: "var(--bp-cyan)", borderColor: "var(--bp-cyan)" }}
          >
            {copiedSummary ? "Copied Report ✓" : "Copy Text Report"}
          </button>
          <button
            className="bp-btn bp-btn-outline"
            onClick={() => downloadInterceptCard(gameState, sortedPlayers[0]?.name || "OPERATOR")}
            style={{ flex: 1 }}
          >
            Save PNG Card
          </button>
        </div>
      </div>

      <div className="bp-card" style={{ textAlign: "left" }}>
        <span className="bp-card-label">
          {isLegacy ? "CUMULATIVE LEGACY STANDINGS" : "MATCH STANDINGS"}
        </span>
        {sortedPlayers.map((p, idx) => (
          <div
            key={p.id}
            className="mono"
            style={{
              padding: "10px 14px",
              marginBottom: 8,
              border: idx === 0 ? "2px solid var(--bp-amber)" : "1px solid rgba(255,255,255,0.3)",
              display: "flex",
              justifyContent: "space-between",
              fontSize: 14,
            }}
          >
            <span>
              {idx === 0 ? "★ " : `#${idx + 1} `}
              {p.name} {p.id === gameState.guesserId ? "[INTERCEPTOR]" : ""}
            </span>
            <strong>{p.score} PTS</strong>
          </div>
        ))}
      </div>

      {amIHost && (
        <div style={{ display: "grid", gap: 10 }}>
          {hasMoreLegacyTurns && (
            <button
              className="bp-btn"
              disabled={gameState.players.length < 3}
              onClick={() => sendAction({ type: "NEXT_ROUND" })}
              style={{
                width: "100%",
                background: "var(--bp-amber)",
                borderColor: "var(--bp-amber)",
                color: "#1e1b09",
              }}
            >
              Next Interceptor ({gameState.legacyRemaining} Left) →
            </button>
          )}
          <button
            className="bp-btn"
            disabled={gameState.players.length < 3}
            onClick={() => sendAction({ type: "NEW_GAME" })}
            style={{ width: "100%" }}
          >
            New Game
          </button>
          <button
            className="bp-btn bp-btn-outline"
            onClick={() => sendAction({ type: "BACK_TO_LOBBY" })}
            style={{ width: "100%" }}
          >
            Return to Lobby
          </button>
        </div>
      )}
    </div>
  );
}