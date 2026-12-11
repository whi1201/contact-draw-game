import { useState, useRef, useEffect } from "react";
import { DrawingCanvas, type Stroke } from "./DrawingCanvas";

interface Player {
  id: string;
  name: string;
  isHost: boolean;
  score: number;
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
  phase: "LOBBY" | "PICK_WORD" | "DRAWING" | "GUESSING" | "ROUND_RESULT" | "GAME_OVER";
  phaseEndsAt: number;
  players: Player[];
  groupSize: number;
  guesserId: string | null;
  revealedPrefix: string;
  secretWord: string | null;
  roundNumber: number;
  roundUnlockedLetter: boolean;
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

function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  return Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}

export default function App() {
  const [name, setName] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [groupSize, setGroupSize] = useState(4);
  const [joinedRoom, setJoinedRoom] = useState<string | null>(null);
  const [myId, setMyId] = useState<string>("");
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [wordInput, setWordInput] = useState("");
  const [guessInput, setGuessInput] = useState("");
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  // Live countdown timer synced with server phaseEndsAt
  useEffect(() => {
    if (!gameState?.phaseEndsAt) {
      setSecondsLeft(0);
      return;
    }
    const updateClock = () => {
      const remaining = Math.max(0, Math.ceil((gameState.phaseEndsAt - Date.now()) / 1000));
      setSecondsLeft(remaining);
    };
    updateClock();
    const interval = setInterval(updateClock, 250);
    return () => clearInterval(interval);
  }, [gameState?.phaseEndsAt]);

  const sendAction = (payload: object) => {
    wsRef.current?.send(JSON.stringify(payload));
  };

  const connectToRoom = (code: string, size?: number) => {
    if (!name.trim()) return alert("Enter your nickname first!");

    const params = new URLSearchParams({
      room: code.toUpperCase(),
      name: name.trim(),
      ...(size ? { size: String(size) } : {}),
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

    ws.onopen = () => {
      setJoinedRoom(code.toUpperCase());
      setErrorMsg(null);
    };

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);

      if (data.type === "WELCOME") setMyId(data.playerId);

      if (data.type === "GAME_STATE") {
        setGameState((prev) => {
          if (prev?.phase !== data.phase) setFeed([]);
          return data;
        });
        setErrorMsg(null);
      }

      if (data.type === "STROKE_ADDED") {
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

      if (data.type === "CANVAS_CLEARED") {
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

      if (data.type === "ERROR") setErrorMsg(data.message);
    };

    ws.onclose = () => {
      setJoinedRoom(null);
      setGameState(null);
    };
  };

  // --- JOIN / CREATE SCREEN ---
  if (!joinedRoom || !gameState) {
    return (
      <div style={{ maxWidth: 440, margin: "32px auto", padding: 20, fontFamily: "system-ui" }}>
        <h1 style={{ textAlign: "center" }}>Party Word Draw</h1>
        <label style={{ display: "block", fontWeight: 600, marginBottom: 6 }}>Your Nickname</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Alex"
          style={{ width: "100%", padding: 12, fontSize: 16, borderRadius: 8, border: "1px solid #cbd5e1", boxSizing: "border-box" }}
        />

        <div style={{ marginTop: 24, padding: 16, border: "1px solid #e2e8f0", borderRadius: 12 }}>
          <h3 style={{ marginTop: 0 }}>Create a New Room</h3>
          <label style={{ display: "block", fontSize: 14, marginBottom: 6 }}>
            Target Group Size: <strong>{groupSize} players</strong>
          </label>
          <input
            type="range"
            min={3}
            max={12}
            value={groupSize}
            onChange={(e) => setGroupSize(Number(e.target.value))}
            style={{ width: "100%", marginBottom: 12 }}
          />
          <button
            onClick={() => connectToRoom(generateRoomCode(), groupSize)}
            style={{ width: "100%", padding: 12, fontSize: 16, fontWeight: 700, borderRadius: 8, border: "none", background: "#2563eb", color: "white", cursor: "pointer" }}
          >
            Create Room
          </button>
        </div>

        <div style={{ marginTop: 20, padding: 16, border: "1px solid #e2e8f0", borderRadius: 12 }}>
          <h3 style={{ marginTop: 0 }}>Join Existing Room</h3>
          <input
            value={roomCode}
            onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
            maxLength={4}
            placeholder="4-LETTER CODE"
            style={{ width: "100%", padding: 12, fontSize: 18, textAlign: "center", letterSpacing: 4, borderRadius: 8, border: "1px solid #cbd5e1", boxSizing: "border-box", marginBottom: 12 }}
          />
          <button
            onClick={() => {
              if (roomCode.trim().length !== 4) return alert("Enter a 4-letter room code!");
              connectToRoom(roomCode.trim());
            }}
            style={{ width: "100%", padding: 12, fontSize: 16, fontWeight: 700, borderRadius: 8, border: "none", background: "#0f172a", color: "white", cursor: "pointer" }}
          >
            Join Room
          </button>
        </div>
      </div>
    );
  }

  const me = gameState.players.find((p) => p.id === myId);
  const amIHost = Boolean(me?.isHost);
  const amIGuesser = myId === gameState.guesserId;
  const guesserObj = gameState.players.find((p) => p.id === gameState.guesserId);
  const myDrawing = gameState.drawings.find((d) => d.artistId === myId);

  // --- 1. LOBBY PHASE ---
  if (gameState.phase === "LOBBY") {
    return (
      <div style={{ maxWidth: 440, margin: "32px auto", padding: 20, fontFamily: "system-ui" }}>
        <div style={{ textAlign: "center", padding: 16, background: "#f1f5f9", borderRadius: 12 }}>
          <div style={{ fontSize: 13, color: "#64748b", fontWeight: 600 }}>ROOM CODE</div>
          <div style={{ fontSize: 42, fontWeight: 800, letterSpacing: 6 }}>{joinedRoom}</div>
        </div>

        <h3 style={{ marginTop: 24 }}>
          Players ({gameState.players.length} / {gameState.groupSize})
        </h3>
        <ul style={{ listStyle: "none", padding: 0 }}>
          {gameState.players.map((p) => (
            <li
              key={p.id}
              style={{
                padding: "12px 16px",
                marginBottom: 8,
                background: p.id === myId ? "#e0f2fe" : "#f8fafc",
                borderRadius: 8,
                display: "flex",
                justifyContent: "space-between",
                fontWeight: 600,
              }}
            >
              <span>{p.name} {p.id === myId && "(You)"}</span>
              {p.isHost && <span>👑 Host</span>}
            </li>
          ))}
        </ul>

        {amIHost ? (
          <button
            disabled={gameState.players.length < 3}
            onClick={() => sendAction({ type: "START_GAME" })}
            style={{
              width: "100%",
              padding: 14,
              marginTop: 16,
              fontSize: 16,
              fontWeight: 700,
              borderRadius: 10,
              border: "none",
              background: gameState.players.length >= 3 ? "#16a34a" : "#cbd5e1",
              color: "white",
              cursor: gameState.players.length >= 3 ? "pointer" : "not-allowed",
            }}
          >
            {gameState.players.length < 3 ? "Need at least 3 players..." : "Start Game"}
          </button>
        ) : (
          <p style={{ textAlign: "center", color: "#64748b", marginTop: 20 }}>
            Waiting for host to start...
          </p>
        )}
      </div>
    );
  }

  // --- 2. PICK SECRET WORD PHASE ---
  if (gameState.phase === "PICK_WORD") {
    return (
      <div style={{ maxWidth: 440, margin: "40px auto", padding: 20, fontFamily: "system-ui", textAlign: "center" }}>
        {amIGuesser ? (
          <>
            <div style={{ display: "inline-block", padding: "6px 14px", background: "#fef3c7", color: "#92400e", borderRadius: 20, fontWeight: 700, fontSize: 14 }}>
              🕵️ YOU ARE THE GUESSER
            </div>
            <h2>Pick the Secret Word</h2>
            <p style={{ color: "#475569" }}>
              Scorers will unlock your word one letter at a time.
            </p>
            <input
              value={wordInput}
              onChange={(e) => setWordInput(e.target.value.toUpperCase())}
              maxLength={12}
              placeholder="e.g. PLATYPUS"
              style={{ width: "100%", padding: 14, fontSize: 22, textAlign: "center", letterSpacing: 3, borderRadius: 10, border: "2px solid #cbd5e1", boxSizing: "border-box", marginTop: 12 }}
            />
            {errorMsg && <p style={{ color: "#dc2626", fontWeight: 600 }}>{errorMsg}</p>}
            <button
              onClick={() => {
                sendAction({ type: "SUBMIT_SECRET_WORD", word: wordInput });
                setWordInput("");
              }}
              style={{ width: "100%", padding: 14, marginTop: 16, fontSize: 16, fontWeight: 700, borderRadius: 10, border: "none", background: "#2563eb", color: "white", cursor: "pointer" }}
            >
              Lock In Secret Word
            </button>
          </>
        ) : (
          <>
            <div style={{ display: "inline-block", padding: "6px 14px", background: "#dcfce7", color: "#166534", borderRadius: 20, fontWeight: 700, fontSize: 14 }}>
              🎨 YOU ARE A SCORER
            </div>
            <h2 style={{ marginTop: 24 }}>Waiting for {guesserObj?.name}...</h2>
            <p style={{ color: "#64748b" }}>
              They are choosing a secret word for your team to crack!
            </p>
          </>
        )}
      </div>
    );
  }

  // --- Shared Top Status Bar for Active Phases ---
  const TopHeader = (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#0f172a", color: "white", padding: "12px 16px", borderRadius: 12, marginBottom: 16 }}>
      <div>
        <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 700 }}>
          {amIGuesser ? "SECRET WORD" : "UNLOCKED LETTERS"}
        </div>
        <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: 4 }}>
          {amIGuesser ? gameState.secretWord : `${gameState.revealedPrefix}...`}
        </div>
      </div>
      <div style={{ textAlign: "right" }}>
        <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 700 }}>TIME LEFT</div>
        <div style={{ fontSize: 24, fontWeight: 800, color: secondsLeft <= 5 ? "#f87171" : "#38bdf8" }}>
          {secondsLeft}s
        </div>
      </div>
    </div>
  );

  // --- 3. DRAWING PHASE (30s) ---
  if (gameState.phase === "DRAWING") {
    return (
      <div style={{ maxWidth: 480, margin: "20px auto", padding: 16, fontFamily: "system-ui" }}>
        {TopHeader}

        {myDrawing ? (
          <div style={{ background: "#f8fafc", padding: 16, borderRadius: 14, border: "1px solid #e2e8f0" }}>
            <div style={{ textAlign: "center", marginBottom: 12 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: "#0369a1" }}>DRAW THIS WORD:</span>
              <div style={{ fontSize: 28, fontWeight: 800, color: "#0f172a" }}>{myDrawing.prompt}</div>
              <div style={{ fontSize: 12, color: "#64748b" }}>
                Keep it tricky for {guesserObj?.name}, clear for Scorers!
              </div>
            </div>
            <DrawingCanvas
              strokes={myDrawing.strokes}
              editable={true}
              onStrokeComplete={(stroke) => sendAction({ type: "ADD_STROKE", stroke })}
              onClear={() => sendAction({ type: "CLEAR_CANVAS" })}
            />
          </div>
        ) : (
          <div>
            <div style={{ textAlign: "center", padding: "10px 14px", background: amIGuesser ? "#fef3c7" : "#e0f2fe", borderRadius: 10, marginBottom: 14, fontWeight: 600, fontSize: 14 }}>
              {amIGuesser
                ? `🕵️ Watch closely! Artists are drawing words starting with "${gameState.revealedPrefix.slice(-1)}"`
                : `👀 Watch the artists draw words starting with "${gameState.revealedPrefix.slice(-1)}"`}
            </div>
            <div style={{ display: "grid", gap: 14 }}>
              {gameState.drawings.map((d) => (
                <div key={d.artistId} style={{ background: "#f8fafc", padding: 12, borderRadius: 12, border: "1px solid #e2e8f0" }}>
                  <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>🎨 {d.artistName}</div>
                  <DrawingCanvas strokes={d.strokes} editable={false} />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- 4. GUESSING PHASE (20s) ---
  if (gameState.phase === "GUESSING") {
    const amIOnlyArtist = gameState.drawings.length === 1 && myDrawing;

    return (
      <div style={{ maxWidth: 480, margin: "20px auto", padding: 16, fontFamily: "system-ui" }}>
        {TopHeader}

        <div style={{ textAlign: "center", marginBottom: 12, fontWeight: 700, color: amIGuesser ? "#b45309" : "#15803d" }}>
          {amIGuesser
            ? `🚫 TYPE FAST TO BLOCK DRAWINGS STARTING WITH "${gameState.revealedPrefix.slice(-1)}"!`
            : `⚡ GUESS OTHER DRAWINGS STARTING WITH "${gameState.revealedPrefix.slice(-1)}"!`}
        </div>

        {/* All Active Drawings */}
        <div style={{ display: "grid", gap: 12, marginBottom: 14 }}>
          {gameState.drawings.map((d) => (
            <div
              key={d.artistId}
              style={{
                background: d.blockedByGuesser ? "#fee2e2" : d.decodedByScorer ? "#fef9c3" : "#f8fafc",
                padding: 12,
                borderRadius: 12,
                border: d.blockedByGuesser
                  ? "2px solid #dc2626"
                  : d.decodedByScorer
                  ? "2px solid #eab308"
                  : "1px solid #e2e8f0",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 700 }}>
                  🎨 {d.artistName} {d.prompt ? `(${d.prompt})` : ""}
                </span>
                {d.blockedByGuesser ? (
                  <span style={{ fontSize: 12, fontWeight: 800, color: "#dc2626" }}>🚫 BLOCKED!</span>
                ) : d.decodedByScorer ? (
                  <span style={{ fontSize: 12, fontWeight: 800, color: "#a16207" }}>✅ DECODED (HOLDING...)</span>
                ) : (
                  <span style={{ fontSize: 12, color: "#64748b" }}>Open</span>
                )}
              </div>
              <DrawingCanvas strokes={d.strokes} editable={false} />
            </div>
          ))}
        </div>

        {/* Rapid Guess Input */}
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
              autoFocus
              value={guessInput}
              onChange={(e) => setGuessInput(e.target.value.toUpperCase())}
              placeholder={`Starts with ${gameState.revealedPrefix.slice(-1)}...`}
              style={{ flex: 1, padding: 12, fontSize: 16, borderRadius: 10, border: "2px solid #2563eb", textTransform: "uppercase" }}
            />
            <button
              type="submit"
              style={{ padding: "0 20px", fontSize: 16, fontWeight: 700, borderRadius: 10, border: "none", background: "#2563eb", color: "white", cursor: "pointer" }}
            >
              Guess
            </button>
          </form>
        ) : (
          <div style={{ textAlign: "center", padding: 12, background: "#f1f5f9", borderRadius: 10, color: "#475569", fontSize: 14 }}>
            Fingers crossed! Waiting for others to decode your drawing...
          </div>
        )}

        {/* Live Guess Feed */}
        <div style={{ marginTop: 12, maxHeight: 110, overflowY: "auto", background: "#f8fafc", padding: 10, borderRadius: 10, border: "1px solid #e2e8f0" }}>
          {feed.length === 0 ? (
            <div style={{ fontSize: 12, color: "#94a3b8", textAlign: "center" }}>Guesses appear here live...</div>
          ) : (
            feed.map((item) => (
              <div
                key={item.id}
                style={{
                  fontSize: 13,
                  padding: "3px 0",
                  fontWeight: item.highlight ? 800 : 400,
                  color: item.highlight ? (item.isGuesser ? "#dc2626" : "#16a34a") : "#334155",
                }}
              >
                <strong>{item.playerName}:</strong> {item.text}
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
      <div style={{ maxWidth: 460, margin: "32px auto", padding: 20, fontFamily: "system-ui", textAlign: "center" }}>
        {TopHeader}
        <div style={{ padding: 20, borderRadius: 14, background: gameState.roundUnlockedLetter ? "#dcfce7" : "#fee2e2", marginBottom: 20 }}>
          <h2 style={{ margin: "0 0 8px 0", color: gameState.roundUnlockedLetter ? "#166534" : "#991b1b" }}>
            {gameState.roundUnlockedLetter ? "🔓 New Letter Unlocked!" : "🛡️ Guesser Blocked Everything!"}
          </h2>
          <p style={{ margin: 0, color: "#334155" }}>
            {gameState.roundUnlockedLetter
              ? `Next round uses the new letter "${gameState.revealedPrefix.slice(-1)}"!`
              : `No new letters revealed. Trying letter "${gameState.revealedPrefix.slice(-1)}" again!`}
          </p>
        </div>

        <div style={{ textAlign: "left" }}>
          <h4>Round Answers:</h4>
          {gameState.drawings.map((d) => (
            <div key={d.artistId} style={{ padding: 12, marginBottom: 8, background: "#f8fafc", borderRadius: 10, display: "flex", justifyContent: "space-between", fontWeight: 600 }}>
              <span>{d.artistName}: <strong>{d.prompt}</strong></span>
              <span>
                {d.blockedByGuesser ? "🚫 Blocked" : d.decodedByScorer ? "✅ Secured" : "⏳ Missed"}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // --- 6. GAME OVER PHASE ---
  const sortedPlayers = [...gameState.players].sort((a, b) => b.score - a.score);

  return (
    <div style={{ maxWidth: 440, margin: "32px auto", padding: 20, fontFamily: "system-ui", textAlign: "center" }}>
      <h1>🎉 Full Word Revealed!</h1>
      <div style={{ fontSize: 36, fontWeight: 800, letterSpacing: 6, padding: 20, background: "#dcfce7", color: "#166534", borderRadius: 12, margin: "16px 0" }}>
        {gameState.secretWord}
      </div>
      <p style={{ color: "#475569" }}>
        Cracked in {gameState.roundNumber} rounds!
      </p>

      <div style={{ textAlign: "left", marginTop: 24 }}>
        <h3>Scoreboard</h3>
        {sortedPlayers.map((p, idx) => (
          <div key={p.id} style={{ padding: "10px 14px", marginBottom: 8, background: "#f8fafc", borderRadius: 8, display: "flex", justifyContent: "space-between", fontWeight: 700 }}>
            <span>{idx === 0 ? "🏆 " : ""}{p.name} {p.id === gameState.guesserId ? "(Guesser)" : ""}</span>
            <span>{p.score} pts</span>
          </div>
        ))}
      </div>

      {amIHost && (
        <button
          onClick={() => sendAction({ type: "BACK_TO_LOBBY" })}
          style={{ width: "100%", padding: 14, marginTop: 20, fontSize: 16, fontWeight: 700, borderRadius: 10, border: "none", background: "#2563eb", color: "white", cursor: "pointer" }}
        >
          Play Again (Back to Lobby)
        </button>
      )}
    </div>
  );
}