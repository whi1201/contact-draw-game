import { useState, useEffect } from "react";
import { DrawingCanvas, type Stroke } from "./DrawingCanvas";

interface TutorialModalProps {
  onClose: () => void;
}

const SAMPLE_RADAR_STROKES: Stroke[] = [
  {
    color: "#0f172a",
    points: [
      { x: 90, y: 150 },
      { x: 150, y: 90 },
      { x: 210, y: 150 },
    ],
  },
  {
    color: "#0f172a",
    points: [
      { x: 150, y: 120 },
      { x: 150, y: 45 },
    ],
  },
  {
    color: "#2563eb",
    points: [
      { x: 125, y: 55 },
      { x: 150, y: 35 },
      { x: 175, y: 55 },
    ],
  },
];

export function TutorialModal({ onClose }: TutorialModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [userStrokes, setUserStrokes] = useState<Stroke[]>([]);
  const [drillInput, setDrillInput] = useState("");
  const [drillSolved, setDrillSolved] = useState(false);
  const [demoSeconds, setDemoSeconds] = useState(30);

  const dismissTutorial = () => {
    try {
      localStorage.setItem("bugged_seen_tutorial", "1");
    } catch {
      // Ignore storage errors in restricted private browsing modes
    }
    onClose();
  };

  useEffect(() => {
    const timer = setInterval(() => {
      setDemoSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(10, 25, 52, 0.88)",
        backdropFilter: "blur(6px)",
        zIndex: 1000,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div className="bp-card" style={{ maxWidth: 500, width: "100%", marginBottom: 0, background: "#164887" }}>
        <span className="bp-card-label">FIELD BRIEFING // STEP {step} OF 3</span>

        {/* Top bar with countdown & mandatory Skip button */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <span className="mono" style={{ fontSize: 12, color: "var(--bp-cyan)" }}>
            SIMULATION: {demoSeconds}s
          </span>
          <button
            className="bp-btn bp-btn-outline"
            onClick={dismissTutorial}
            style={{ padding: "5px 12px", fontSize: 12 }}
          >
            Skip Briefing ✕
          </button>
        </div>

        {/* STEP 1: ROLES & CIPHER */}
        {step === 1 && (
          <div>
            <h2 style={{ margin: "0 0 10px 0" }}>1. Broadcasters vs. Interceptor</h2>
            <p style={{ fontSize: 14, lineHeight: 1.5, opacity: 0.95 }}>
              One player is the <strong style={{ color: "var(--bp-amber)" }}>Interceptor</strong> and picks a secret{" "}
              <strong>Cipher</strong> (e.g., <code>R A D A R</code>). Everyone else is a{" "}
              <strong style={{ color: "var(--bp-cyan)" }}>Broadcaster</strong> trying to reveal it one letter at a time.
            </p>
            <div className="cipher-slots" style={{ margin: "16px 0" }}>
              {["R", "A", "?", "?", "?"].map((ch, i) => (
                <div key={i} className="cipher-box">
                  {ch}
                </div>
              ))}
            </div>
            <p className="mono" style={{ fontSize: 12, opacity: 0.85, textAlign: "center" }}>
              Unlock every letter in the cipher to win the match.
            </p>
            <button className="bp-btn" onClick={() => setStep(2)} style={{ width: "100%", marginTop: 12 }}>
              Next: Sketch a Signal Key →
            </button>
          </div>
        )}

        {/* STEP 2: INTERACTIVE SKETCH */}
        {step === 2 && (
          <div>
            <h2 style={{ margin: "0 0 8px 0" }}>2. Transmit a Visual Key</h2>
            <p style={{ fontSize: 14, lineHeight: 1.45, opacity: 0.95, marginBottom: 10 }}>
              To unlock the next letter (<strong>A</strong>), Broadcasters get 30s to sketch a clue word starting with{" "}
              <strong>A</strong>—like <strong>ANTENNA</strong>. Try drawing one below:
            </p>
            <DrawingCanvas
              strokes={userStrokes}
              editable={true}
              onStrokeComplete={(stroke) => setUserStrokes((prev) => [...prev, stroke])}
              onUndo={() => setUserStrokes((prev) => prev.slice(0, -1))}
              onClear={() => setUserStrokes([])}
            />
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <button className="bp-btn bp-btn-outline" onClick={() => setStep(1)} style={{ flex: 1 }}>
                ← Back
              </button>
              <button className="bp-btn" onClick={() => setStep(3)} style={{ flex: 2 }}>
                Next: Decode or Jam →
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: INTERACTIVE DECODE / JAM DRILL */}
        {step === 3 && (
          <div>
            <h2 style={{ margin: "0 0 8px 0" }}>3. Race to Decode or Jam</h2>
            <p style={{ fontSize: 14, lineHeight: 1.45, opacity: 0.95, marginBottom: 10 }}>
              During the 20s intercept window, Broadcasters type the sketch word to mark it{" "}
              <span style={{ color: "var(--bp-green)", fontWeight: 700 }}>RECEIVED</span>, while the Interceptor types it first to{" "}
              <span style={{ color: "var(--bp-red)", fontWeight: 700 }}>JAM</span> it!
            </p>

            <div style={{ marginBottom: 10, position: "relative" }}>
              {drillSolved && (
                <div style={{ position: "absolute", top: 10, right: 10, zIndex: 5 }}>
                  <span className="stamp-received">RECEIVED!</span>
                </div>
              )}
              <DrawingCanvas strokes={SAMPLE_RADAR_STROKES} editable={false} />
            </div>

            {!drillSolved ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (drillInput.trim().toUpperCase() === "ANTENNA") {
                    setDrillSolved(true);
                  }
                }}
                style={{ display: "flex", gap: 8 }}
              >
                <input
                  className="bp-input"
                  value={drillInput}
                  onChange={(e) => setDrillInput(e.target.value.toUpperCase())}
                  placeholder='Type "ANTENNA" to test...'
                />
                <button type="submit" className="bp-btn bp-btn-receive">
                  Decode
                </button>
              </form>
            ) : (
              <div className="mono" style={{ textAlign: "center", color: "var(--bp-green)", fontSize: 13, padding: 8 }}>
                ✓ Signal locked! Next cipher character unlocked.
              </div>
            )}

            <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
              <button className="bp-btn bp-btn-outline" onClick={() => setStep(2)} style={{ flex: 1 }}>
                ← Back
              </button>
              <button className="bp-btn" onClick={dismissTutorial} style={{ flex: 2 }}>
                Enter Frequency Grid ✓
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}