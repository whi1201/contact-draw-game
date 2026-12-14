import { useState, useRef, useEffect, useCallback } from "react";
import { DrawingCanvas } from "./DrawingCanvas";
import { TutorialModal } from "./TutorialModal";
import { SettingsDropdown } from "./components/SettingsDropdown";
import { LobbyView } from "./components/LobbyView";
import { AboutModal } from "./components/AboutModal";
import { playRadioSfx } from "./utils/audio";
import { buildShareText, downloadInterceptCard } from "./utils/exportCard";
import type { GameState, FeedItem, SoundEffect } from "./types";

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
  const [showAbout, setShowAbout] = useState(false);
  const [showScoreDrawer, setShowScoreDrawer] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      return localStorage.getItem("bugged_theme") === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });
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
    document.documentElement.setAttribute("data-theme", theme);
    document.body.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("bugged_theme", theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    mutedRef.current = muted;
    try {
      localStorage.setItem("bugged_muted", muted ? "1" : "0");
    } catch {
      // Ignore storage errors
    }
  }, [muted]);

  const playSfx = useCallback((type: SoundEffect) => {
    playRadioSfx(type, mutedRef.current, audioCtxRef);
  }, []);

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

  const handleLeaveRoom = () => {
    try {
      wsRef.current?.send(JSON.stringify({ type: "LEAVE_ROOM" }));
      wsRef.current?.close(1000, "User left");
    } catch {
      // Ignore close errors
    }
    wsRef.current = null;
    activeRoomRef.current = null;
    sessionStorage.removeItem("bugged_session_token");
    setJoinedRoom(null);
    setGameState(null);
    setFeed([]);
    setErrorMsg(null);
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

  const settingsMenu = (
    <SettingsDropdown
      theme={theme}
      onToggleTheme={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
      muted={muted}
      onToggleMuted={() => setMuted((m) => !m)}
      onOpenTutorial={() => setShowTutorial(true)}
    />
  );

  // --- JOIN / CREATE SCREEN ---
  if (!joinedRoom || !gameState) {
    return (
      <div className="bp-container" style={{ maxWidth: 480 }}>
        {showTutorial && <TutorialModal onClose={() => setShowTutorial(false)} />}
        {showAbout && <AboutModal onClose={() => setShowAbout(false)} />}

        {/* 1. BUGGED HEADER + SETTINGS */}
        <div className="bp-header">
          <div>
            <h1 className="bp-title">BUGGED</h1>
            <div className="mono" style={{ fontSize: 12, opacity: 0.85, marginTop: 4 }}>
              VISUAL SIGNAL INTERCEPTION
            </div>
          </div>
          {settingsMenu}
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
            [!] {errorMsg}
          </div>
        )}

        {/* 2. CALLSIGN + CLOUDFLARE TURNSTILE CHECK */}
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
              if (e.key === "Enter" && roomCode.trim().length === 4) {
                connectToRoom(roomCode.trim(), { mode: "join" });
              }
            }}
            placeholder="e.g. ECHO-7"
          />
          {import.meta.env.VITE_TURNSTILE_SITE_KEY && (
            <div ref={turnstileContainerRef} style={{ marginTop: 12 }} />
          )}
        </div>

        {/* 3. DIRECT TUNE IN (AUTO-FILLED WHEN USING QR CODE OR INVITE LINK) */}
        <div
          className="bp-card"
          style={invitedRoom ? { borderColor: "var(--bp-amber)" } : undefined}
        >
          <span
            className="bp-card-label"
            style={invitedRoom ? { borderColor: "var(--bp-amber)", color: "var(--bp-amber)" } : undefined}
          >
            {invitedRoom ? `INVITED TO FREQUENCY ${invitedRoom}` : "DIRECT TUNE IN"}
          </span>
          <input
            className="bp-input"
            value={roomCode}
            onChange={(e) => {
              const cleaned = e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
              setRoomCode(cleaned);
              if (invitedRoom && cleaned !== invitedRoom) setInvitedRoom("");
              if (errorMsg) setErrorMsg(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && roomCode.trim().length === 4) {
                connectToRoom(roomCode.trim(), { mode: "join" });
              }
            }}
            maxLength={4}
            placeholder="4-LETTER FREQ"
            style={{ textAlign: "center", letterSpacing: 6, fontSize: 20, marginBottom: 12 }}
          />
          <button
            className="bp-btn"
            onClick={() => {
              if (roomCode.trim().length !== 4) {
                setErrorMsg("Enter a valid 4-letter frequency code!");
                return;
              }
              connectToRoom(roomCode.trim(), { mode: "join" });
            }}
            style={
              invitedRoom
                ? {
                    width: "100%",
                    background: "var(--bp-amber)",
                    borderColor: "var(--bp-amber)",
                    color: "#1e1b09",
                  }
                : { width: "100%" }
            }
          >
            {invitedRoom ? `Join Frequency ${invitedRoom} →` : "Tune Into Frequency"}
          </button>
        </div>

        {/* 4. OPEN PRIVATE FREQUENCY (1-CLICK ROOM CREATION, 3-12 PLAYERS) */}
        <div className="bp-card">
          <span className="bp-card-label">PRIVATE FREQUENCY</span>
          <p className="mono" style={{ fontSize: 12, marginTop: 0, marginBottom: 12, opacity: 0.9 }}>
            Create a private room and share the code or QR link. Start anytime with 3–12 operators.
          </p>
          <button
            className="bp-btn bp-btn-outline"
            onClick={() => connectToRoom(generateRoomCode(), { mode: "create", size: 12 })}
            style={{ width: "100%" }}
          >
            Create Private Room
          </button>
        </div>

        {/* 5. OPEN CHANNEL (PUBLIC MATCHMAKING) */}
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

        {/* FOOTER: ABOUT THE GAME */}
        <div
          style={{
            marginTop: 18,
            marginBottom: 24,
            textAlign: "center",
          }}
        >
          <button
            type="button"
            className="bp-btn bp-btn-outline"
            onClick={() => setShowAbout(true)}
            style={{ fontSize: 12, padding: "7px 14px", opacity: 0.9 }}
          >
            About the Game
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
    return (
      <LobbyView
        joinedRoom={joinedRoom}
        gameState={gameState}
        myId={myId}
        amIHost={amIHost}
        selectedMode={selectedMode}
        onSelectMode={setSelectedMode}
        onLeaveRoom={handleLeaveRoom}
        sendAction={sendAction}
        showTutorial={showTutorial}
        onCloseTutorial={() => setShowTutorial(false)}
        settingsMenu={settingsMenu}
      />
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
        {showTutorial && <TutorialModal onClose={() => setShowTutorial(false)} />}

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12 }}>
          <button
            type="button"
            className="bp-btn bp-btn-outline"
            onClick={handleLeaveRoom}
            style={{ padding: "6px 10px", fontSize: 12 }}
          >
            ← Home
          </button>
          {settingsMenu}
        </div>

        <div className="bp-card" style={{ marginTop: 12 }}>
          <span className="bp-card-label">
            {isLegacy
              ? `LEGACY SERIES // CIPHER ${completedTurns} OF ${gameState.legacyTotalRounds}`
              : "ASSIGNMENT BRIEFING"}
          </span>
          {amIInterceptor ? (
            <>
              <div className="badge-role role-interceptor">ROLE: INTERCEPTOR</div>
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
                  [!] {errorMsg}
                </p>
              )}
              <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                <button
                  type="button"
                  className="bp-btn bp-btn-outline"
                  onClick={() => sendAction({ type: "RANDOM_CIPHER" })}
                  style={{ flex: 1, fontSize: 12 }}
                >
                  Random Cipher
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
              <div className="badge-role role-broadcaster">ROLE: BROADCASTER</div>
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

  // --- Shared Header + Live Scoreboard Drawer ---
  const displayChars = amIInterceptor
    ? (gameState.secretWord || "").split("")
    : [...gameState.revealedPrefix.split(""), "?"];

  const liveSortedPlayers = [...gameState.players].sort((a, b) => b.score - a.score);
  const hideCountdown = gameState.phase === "ROUND_RESULT";

  const TopHeader = (
    <div>
      {showTutorial && <TutorialModal onClose={() => setShowTutorial(false)} />}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10, marginBottom: 8 }}>
        <button
          type="button"
          className="bp-btn bp-btn-outline"
          onClick={handleLeaveRoom}
          style={{ padding: "5px 9px", fontSize: 11 }}
        >
          ← Home
        </button>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button
            type="button"
            className="bp-btn bp-btn-outline"
            onClick={() => setShowScoreDrawer((s) => !s)}
            title="Toggle Live Standings"
            style={{ padding: "5px 9px", fontSize: 11 }}
          >
            PTS: {me?.score ?? 0}
          </button>
          {settingsMenu}
        </div>
      </div>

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
        {!hideCountdown && (
          <div style={{ textAlign: "right", marginLeft: 4 }}>
            <div className="mono" style={{ fontSize: 10, color: "var(--bp-cyan)" }}>
              TIME
            </div>
            <div
              className="mono"
              style={{
                fontSize: 24,
                fontWeight: 800,
                color: secondsLeft <= 5 ? "var(--bp-red)" : "var(--bp-text)",
              }}
            >
              {secondsLeft}s
            </div>
          </div>
        )}
      </div>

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
                ? `INTERCEPT FEED: Broadcasters are sketching keys starting with "${gameState.revealedPrefix.slice(-1)}"`
                : `INCOMING FEED: Broadcasters are sketching keys starting with "${gameState.revealedPrefix.slice(-1)}"`}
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
            ? `INTERCEPT & JAM TRANSMISSIONS STARTING WITH "${gameState.revealedPrefix.slice(-1)}"!`
            : `DECODE TRANSMISSIONS STARTING WITH "${gameState.revealedPrefix.slice(-1)}"!`}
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
                  : "var(--bp-border)",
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
                      EMP Jam (1x)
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
                    : "var(--bp-text)",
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

  // --- 5. ROUND RESULT PHASE (STANDINGS + READY-UP CHECK) ---
  if (gameState.phase === "ROUND_RESULT") {
    const readyIds = new Set(gameState.readyPlayerIds || []);
    const activePlayers = gameState.players.filter((p) => p.connected !== false);
    const readyCount = activePlayers.filter((p) => readyIds.has(p.id)).length;
    const amIReady = readyIds.has(myId);

    return (
      <div className="bp-container" style={{ maxWidth: 480, textAlign: "center" }}>
        {TopHeader}

        <div
          className="bp-card"
          style={{
            borderColor: gameState.forcedAdvance ? "var(--bp-amber)" : "var(--bp-green)",
          }}
        >
          <span className="bp-card-label">TRANSMISSION REPORT</span>
          <h2
            style={{
              margin: "6px 0 8px 0",
              color: gameState.forcedAdvance ? "var(--bp-amber)" : "var(--bp-green)",
            }}
          >
            {gameState.forcedAdvance
              ? "WAVE BLOCKED // NEXT LETTER UNLOCKED"
              : "SIGNAL RECEIVED // LETTER UNLOCKED"}
          </h2>
          <p className="mono" style={{ margin: 0, fontSize: 13 }}>
            Next transmission locks onto character{" "}
            <strong>"{gameState.revealedPrefix.slice(-1)}"</strong>.
          </p>
        </div>

        {/* KEY LOG */}
        <div className="bp-card" style={{ textAlign: "left" }}>
          <span className="bp-card-label">WAVE KEY LOG</span>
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

        {/* CURRENT STANDINGS + READY STATUS */}
        <div className="bp-card" style={{ textAlign: "left" }}>
          <span className="bp-card-label">CURRENT STANDINGS</span>
          {liveSortedPlayers.map((p, idx) => {
            const isReady = readyIds.has(p.id);
            return (
              <div
                key={p.id}
                className="mono"
                style={{
                  padding: "9px 12px",
                  marginBottom: 6,
                  border: idx === 0 ? "2px solid var(--bp-amber)" : "1px solid rgba(255,255,255,0.28)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: 13,
                }}
              >
                <span>
                  #{idx + 1} {p.name} {p.id === gameState.guesserId ? "[INT]" : ""}
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <strong>{p.score} PTS</strong>
                  <span
                    style={{
                      fontSize: 11,
                      padding: "2px 6px",
                      borderRadius: 4,
                      background: isReady ? "rgba(74, 222, 128, 0.2)" : "rgba(255,255,255,0.1)",
                      color: isReady ? "var(--bp-green)" : "var(--bp-cyan)",
                    }}
                  >
                    {isReady ? "READY" : "WAITING"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* READY BUTTON */}
        <button
          type="button"
          className={`bp-btn ${amIReady ? "bp-btn-outline" : "bp-btn-receive"}`}
          disabled={amIReady}
          onClick={() => sendAction({ type: "READY_NEXT_ROUND" })}
          style={{ width: "100%", fontSize: 15, padding: "12px" }}
        >
          {amIReady
            ? `READY (${readyCount} / ${activePlayers.length} OPERATORS)`
            : `READY FOR NEXT WAVE (${readyCount} / ${activePlayers.length})`}
        </button>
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
      {showTutorial && <TutorialModal onClose={() => setShowTutorial(false)} />}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12 }}>
        <button
          type="button"
          className="bp-btn bp-btn-outline"
          onClick={handleLeaveRoom}
          style={{ padding: "6px 10px", fontSize: 12 }}
        >
          ← Home
        </button>
        {settingsMenu}
      </div>

      <div className="bp-card" style={{ marginTop: 12 }}>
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
            {copiedSummary ? "Copied Report" : "Copy Text Report"}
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
              {`#${idx + 1} `}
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