import { useState, useRef, useEffect } from "react";

interface SettingsDropdownProps {
  theme: "light" | "dark";
  onToggleTheme: () => void;
  muted: boolean;
  onToggleMuted: () => void;
  onOpenTutorial: () => void;
}

export function SettingsDropdown({
  theme,
  onToggleTheme,
  muted,
  onToggleMuted,
  onOpenTutorial,
}: SettingsDropdownProps) {
  const [open, setOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  return (
    <div ref={dropdownRef} style={{ position: "relative" }}>
      <button
        type="button"
        className="bp-btn bp-btn-outline"
        onClick={() => setOpen((o) => !o)}
        aria-label="Settings"
        style={{ padding: "6px 10px", fontSize: 12 }}
      >
        Settings
      </button>

      {open && (
        <div className="settings-menu">
          <div
            className="mono"
            style={{ fontSize: 10, color: "var(--bp-cyan)", letterSpacing: 1, padding: "2px 4px" }}
          >
            SYSTEM PREFERENCES
          </div>

          <button type="button" className="settings-item" onClick={onToggleTheme}>
            <span>Theme</span>
            <strong>{theme === "light" ? "Blueprint" : "Night Ops"}</strong>
          </button>

          <button type="button" className="settings-item" onClick={onToggleMuted}>
            <span>Radio Audio</span>
            <strong>{muted ? "Muted" : "Active"}</strong>
          </button>

          <button
            type="button"
            className="settings-item"
            onClick={() => {
              setOpen(false);
              onOpenTutorial();
            }}
          >
            <span>How to Play</span>
            <strong>30s Briefing</strong>
          </button>
        </div>
      )}
    </div>
  );
}