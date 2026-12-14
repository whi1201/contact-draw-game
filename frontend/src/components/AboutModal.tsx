interface AboutModalProps {
  onClose: () => void;
}

// Replace this with your Google Form or Tally.so feedback link
const FEEDBACK_FORM_URL = "https://forms.gle/dSTUtT8MBLE7FEv58";

export function AboutModal({ onClose }: AboutModalProps) {
  return (
    <div
      onClick={onClose}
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
        style={{ maxWidth: 440, width: "100%", marginBottom: 0, textAlign: "left" }}
      >
        <span className="bp-card-label">TRANSMISSION ORIGIN // ABOUT</span>

        <h3 style={{ marginTop: 6, marginBottom: 12, fontSize: 19 }}>About BUGGED</h3>

        <p style={{ fontSize: 14, lineHeight: 1.6, opacity: 0.94, marginBottom: 12 }}>
          Hi! My name is <strong>bg</strong>. That&apos;s just a pseudonym, for now. I (DISCLAIMER)
          vibe coded this game recently after seeing (and enjoying) the success of games like{" "}
          <strong>Krillion</strong>, <strong>skribbl.io</strong>, and <strong>Gartic Phone</strong>.
        </p>

        <p style={{ fontSize: 14, lineHeight: 1.6, opacity: 0.94, marginBottom: 12 }}>
          Please note that AI was heavily used in the creation of this game, especially the coding
          (I basically don&apos;t know how to do more than print &quot;Hello World!&quot; in Java).
        </p>

        <p style={{ fontSize: 14, lineHeight: 1.6, opacity: 0.94, marginBottom: 18 }}>
          However, AI was <strong>NOT</strong> used in the creation of the game itself. While I took
          inspiration from the game <strong>Contact</strong>, the mechanics and gameplay were
          entirely designed by me, as was the UI and theming (I didn&apos;t create them, but I did
          suggest and modify them).
        </p>

        <div style={{ display: "flex", gap: 8 }}>
          <a
            href={FEEDBACK_FORM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="bp-btn bp-btn-outline"
            style={{
              flex: 1,
              textAlign: "center",
              textDecoration: "none",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 13,
            }}
          >
            Report Bug / Feedback ↗
          </a>

          <button
            type="button"
            className="bp-btn"
            onClick={onClose}
            style={{ flex: 1 }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}