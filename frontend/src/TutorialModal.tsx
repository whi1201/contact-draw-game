import { useState } from "react";

interface TutorialModalProps {
  onClose: () => void;
}

const SLIDES = [
  {
    tag: "01 // THE SIGNAL",
    title: "Crack the Secret Cipher",
    body: "One operator is the Interceptor and sets a secret cipher word (like SATELLITE). Everyone else is a Broadcaster working together to unlock it one letter at a time.",
  },
  {
    tag: "02 // FIRST-LETTER RULE",
    title: "Every Sketch Starts With the Last Unlocked Letter",
    body: "Check the newest letter revealed in the cipher bar. Every Broadcaster's secret sketch word starts with that exact letter—use it as your first clue when decoding!",
  },
  {
    tag: "03 // DECODE VS. JAM",
    title: "Race to Decode Before the Jam",
    body: "Broadcasters draw cryptic clues that teammates can recognize—without tipping off the Interceptor. Once drawing ends, Broadcasters type the sketch word to receive it while the Interceptor races to type and JAM it.",
  },
  {
    tag: "04 // POINTS & VICTORY",
    title: "How to Earn Points & Win",
    body: "Decoders earn +1x points for every sketch they decode. Artists earn +2x bonus points if their sketch survives unjammed. Interceptors earn +1.25x points for every sketch they jam (+0.75x if they block an entire wave). Highest score wins!",
  },
];

export function TutorialModal({ onClose }: TutorialModalProps) {
  const [step, setStep] = useState(0);
  const current = SLIDES[step];
  const isLast = step === SLIDES.length - 1;

  const handleFinish = () => {
    try {
      localStorage.setItem("bugged_seen_tutorial", "1");
    } catch {
      // Ignore storage errors
    }
    onClose();
  };

  return (
    <div
      onClick={handleFinish}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(2, 6, 23, 0.84)",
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
        style={{ maxWidth: 420, width: "100%", marginBottom: 0 }}
      >
        <span className="bp-card-label">FIELD BRIEFING // {current.tag}</span>

        <h3 style={{ marginTop: 6, marginBottom: 10, fontSize: 19 }}>{current.title}</h3>
        <p style={{ fontSize: 14, lineHeight: 1.55, opacity: 0.92, marginBottom: 18 }}>
          {current.body}
        </p>

        <div style={{ display: "flex", justifyContent: "center", gap: 6, marginBottom: 16 }}>
          {SLIDES.map((_, idx) => (
            <div
              key={idx}
              style={{
                width: idx === step ? 20 : 8,
                height: 6,
                borderRadius: 3,
                background: idx === step ? "var(--bp-cyan)" : "rgba(255,255,255,0.3)",
                transition: "all 0.15s ease",
              }}
            />
          ))}
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          {step > 0 ? (
            <button
              type="button"
              className="bp-btn bp-btn-outline"
              onClick={() => setStep((s) => s - 1)}
              style={{ flex: 1 }}
            >
              Back
            </button>
          ) : (
            <button
              type="button"
              className="bp-btn bp-btn-outline"
              onClick={handleFinish}
              style={{ flex: 1 }}
            >
              Skip
            </button>
          )}

          <button
            type="button"
            className="bp-btn"
            onClick={() => (isLast ? handleFinish() : setStep((s) => s + 1))}
            style={{ flex: 2 }}
          >
            {isLast ? "Enter Frequency" : "Next →"}
          </button>
        </div>
      </div>
    </div>
  );
}