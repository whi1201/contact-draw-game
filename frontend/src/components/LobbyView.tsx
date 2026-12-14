import { useState, type ReactNode } from "react";
import { QRCodeSVG } from "qrcode.react";
import { DrawingCanvas, type Stroke } from "../DrawingCanvas";
import { TutorialModal } from "../TutorialModal";
import type { GameState, SoundEffect } from "../types";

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

interface LobbyViewProps {
  joinedRoom: string;
  gameState: GameState;
  myId: string;
  amIHost: boolean;
  selectedMode: "single" | "legacy";
  onSelectMode: (mode: "single" | "legacy") => void;
  onLeaveRoom: () => void;
  sendAction: (payload: object) => void;
  playSfx: (type: SoundEffect) => void;
  showTutorial: boolean;
  onCloseTutorial: () => void;
  settingsMenu: ReactNode;
}

export function LobbyView({
  joinedRoom,
  gameState,
  myId,
  amIHost,
  selectedMode,
  onSelectMode,
  onLeaveRoom,
  sendAction,
  playSfx,
  showTutorial,
  onCloseTutorial,
  settingsMenu,
}: LobbyViewProps) {
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [soloDrillIndex, setSoloDrillIndex] = useState<number | null>(null);
  const [soloDrillInput, setSoloDrillInput] = useState("");
  const [soloDrillSolved, setSoloDrillSolved] = useState(false);

  const playerCount = gameState.players.length;
  const missingCount = Math.max(0, 3 - playerCount);
  const activeDrill = soloDrillIndex !== null ? SOLO_DRILL_SKETCHES[soloDrillIndex] : null;

  return (
    <div className="bp-container" style={{ maxWidth: 480 }}>
      {showTutorial && <TutorialModal onClose={onCloseTutorial} />}

      {showQrModal && (
        <div
          onClick={() => setShowQrModal(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(2, 6, 23, 0.82)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            zIndex: 1000,
          }}
        >
          <div
            className="bp-card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 340, width: "100%", textAlign: "center", marginBottom: 0 }}
          >
            <span className="bp-card-label">SCAN TO TUNE IN</span>
            <div
              style={{
                background: "#ffffff",
                padding: 16,
                display: "inline-block",
                border: "2px solid #0f172a",
                marginTop: 8,
                marginBottom: 12,
              }}
            >
              <QRCodeSVG
                value={`${window.location.origin}/?room=${joinedRoom}`}
                size={200}
                bgColor="#ffffff"
                fgColor="#0f172a"
                level="M"
              />
            </div>
            <div className="mono" style={{ fontSize: 22, fontWeight: 800, letterSpacing: 5 }}>
              {joinedRoom}
            </div>
            <p className="mono" style={{ fontSize: 12, opacity: 0.85, margin: "8px 0 14px 0" }}>
              Point any phone camera at this code to join this frequency.
            </p>
            <button
              type="button"
              className="bp-btn"
              onClick={() => setShowQrModal(false)}
              style={{ width: "100%" }}
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* TOP UTILITY BAR: HOME ON LEFT, SETTINGS ON RIGHT */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10, marginBottom: 10 }}>
        <button
          type="button"
          className="bp-btn bp-btn-outline"
          onClick={onLeaveRoom}
          style={{ padding: "6px 10px", fontSize: 12 }}
        >
          ← Home
        </button>
        {settingsMenu}
      </div>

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
            {copiedInvite ? "Copied" : "Copy Link"}
          </button>
          <button
            type="button"
            className="bp-btn bp-btn-outline"
            onClick={() => setShowQrModal(true)}
            style={{ padding: "8px 10px", fontSize: 12 }}
          >
            QR Code
          </button>
        </div>
      </div>

      <div className="bp-card">
        <span className="bp-card-label">
          CONNECTED OPERATORS ({playerCount} / {gameState.groupSize})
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
                alignItems: "center",
                fontSize: 14,
                opacity: p.connected === false ? 0.5 : 1,
              }}
            >
              <span>
                {p.name} {p.id === myId && "[YOU]"}{" "}
                {p.connected === false && "(RECONNECTING...)"}
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {p.isHost && <span style={{ color: "var(--bp-amber)" }}>[LEAD]</span>}
                {amIHost && p.id !== myId && (
                  <button
                    type="button"
                    title={`Remove ${p.name} from lobby`}
                    onClick={() => sendAction({ type: "KICK_PLAYER", targetId: p.id })}
                    style={{
                      background: "rgba(248, 113, 113, 0.16)",
                      border: "1px solid var(--bp-red)",
                      color: "var(--bp-red)",
                      borderRadius: 4,
                      padding: "2px 7px",
                      fontSize: 11,
                      cursor: "pointer",
                      fontFamily: "monospace",
                    }}
                  >
                    Kick
                  </button>
                )}
              </div>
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
            Awaiting <strong>{missingCount}</strong> more operator{missingCount > 1 ? "s" : ""} (3–12 supported)...
          </div>
        )}

        {amIHost ? (
          <div style={{ marginTop: 14 }}>
            <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
              <button
                type="button"
                className={`bp-btn ${selectedMode === "legacy" ? "" : "bp-btn-outline"}`}
                onClick={() => onSelectMode("legacy")}
                style={{ flex: 1, fontSize: 12, padding: "8px 6px" }}
              >
                Legacy Series
              </button>
              <button
                type="button"
                className={`bp-btn ${selectedMode === "single" ? "" : "bp-btn-outline"}`}
                onClick={() => onSelectMode("single")}
                style={{ flex: 1, fontSize: 12, padding: "8px 6px" }}
              >
                Quick Cipher
              </button>
            </div>
            <p
              className="mono"
              style={{ fontSize: 11, opacity: 0.85, margin: "0 0 10px 0", textAlign: "center" }}
            >
              {selectedMode === "legacy"
                ? "One cipher per person. Highest cumulative score wins."
                : "Single cipher match with one random Interceptor."}
            </p>
            <button
              className="bp-btn"
              disabled={playerCount < 3}
              onClick={() => sendAction({ type: "START_GAME", gameMode: selectedMode })}
              style={{ width: "100%" }}
            >
              {playerCount < 3
                ? `Awaiting ${missingCount} More Operator${missingCount > 1 ? "s" : ""}...`
                : "Initiate Transmission"}
            </button>
          </div>
        ) : (
          <p className="mono" style={{ textAlign: "center", fontSize: 13, opacity: 0.85, marginTop: 16 }}>
            Standing by for Frequency Lead to initiate...
          </p>
        )}
      </div>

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
                Launch Solo Intercept Drill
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
                    color: "var(--bp-text)",
                    cursor: "pointer",
                    fontSize: 12,
                  }}
                >
                  Close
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