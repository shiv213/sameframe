import { useEffect, useRef, useState } from "react";
import { Check, RotateCcw, Settings, X } from "lucide-react";
import { PLAYBACK_RATES } from "../lib/playerControls";

const SHORTCUT_GROUPS = [
  [["Space", "K"], "Play or pause"],
  [["J", "L"], "Back or forward 10 seconds"],
  [["←", "→"], "Back or forward 5 seconds"],
  [["0–9", "Home", "End"], "Jump through the video"],
  [["↑", "↓"], "Volume up or down"],
  [["M"], "Mute"],
  [["C"], "Captions"],
  [["F"], "Fullscreen"],
  [["P"], "Picture in picture"],
  [["<", ">"], "Playback speed"],
  [[",", "."], "Previous or next frame while paused"],
];

function ChoiceRow({ label, value, options, onChange }) {
  return (
    <div className="settings-group">
      <span>{label}</span>
      <div className="settings-choices">
        {options.map((option) => (
          <button
            className={value === option.value ? "active" : ""}
            type="button"
            key={option.value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
            {value === option.value && <Check size={12} />}
          </button>
        ))}
      </div>
    </div>
  );
}

export function PlayerSettings({
  canControl,
  playbackRate,
  onPlaybackRateChange,
  subtitleStyle,
  onSubtitleStyleChange,
  onOpenChange,
}) {
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState("playback");
  const menuRef = useRef(null);

  function setMenuOpen(next) {
    setOpen(next);
    onOpenChange?.(next);
  }

  useEffect(() => {
    if (!open) return undefined;
    function closeOutside(event) {
      if (!menuRef.current?.contains(event.target)) setMenuOpen(false);
    }
    function closeWithEscape(event) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    window.addEventListener("pointerdown", closeOutside);
    window.addEventListener("keydown", closeWithEscape);
    return () => {
      window.removeEventListener("pointerdown", closeOutside);
      window.removeEventListener("keydown", closeWithEscape);
    };
  }, [open]);

  return (
    <div className="settings-control" ref={menuRef}>
      <button
        className={`icon-button settings-button ${open ? "active" : ""}`}
        type="button"
        onClick={() => setMenuOpen(!open)}
        aria-label="Player settings"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Settings"
      >
        <Settings size={20} />
      </button>

      {open && (
        <section className="player-settings-menu" role="dialog" aria-label="Player settings">
          <div className="captions-menu-header">
            <strong>Settings</strong>
            <button type="button" onClick={() => setMenuOpen(false)} aria-label="Close settings"><X size={17} /></button>
          </div>

          <div className="settings-tabs" role="tablist" aria-label="Settings sections">
            <button className={section === "playback" ? "active" : ""} type="button" role="tab" aria-selected={section === "playback"} onClick={() => setSection("playback")}>Playback</button>
            <button className={section === "subtitles" ? "active" : ""} type="button" role="tab" aria-selected={section === "subtitles"} onClick={() => setSection("subtitles")}>Subtitles</button>
            <button className={section === "shortcuts" ? "active" : ""} type="button" role="tab" aria-selected={section === "shortcuts"} onClick={() => setSection("shortcuts")}>Shortcuts</button>
          </div>

          {section === "playback" ? (
            <div className="settings-group settings-panel" role="tabpanel">
              <span>Playback speed</span>
              <div className="speed-grid">
                {PLAYBACK_RATES.map((rate) => (
                  <button
                    className={playbackRate === rate ? "active" : ""}
                    type="button"
                    key={rate}
                    onClick={() => onPlaybackRateChange(rate)}
                    disabled={!canControl}
                    title={canControl ? `${rate}× speed` : "Only people with playback control can change speed"}
                  >
                    {rate}×
                  </button>
                ))}
              </div>
            </div>
          ) : section === "subtitles" ? (
            <div className="settings-panel" role="tabpanel">
              <ChoiceRow
                label="Size"
                value={subtitleStyle.size}
                options={[
                  { value: "small", label: "Small" },
                  { value: "medium", label: "Medium" },
                  { value: "large", label: "Large" },
                ]}
                onChange={(size) => onSubtitleStyleChange({ ...subtitleStyle, size })}
              />
              <ChoiceRow
                label="Color"
                value={subtitleStyle.color}
                options={[
                  { value: "white", label: "White" },
                  { value: "yellow", label: "Yellow" },
                ]}
                onChange={(color) => onSubtitleStyleChange({ ...subtitleStyle, color })}
              />
              <ChoiceRow
                label="Background"
                value={subtitleStyle.background}
                options={[
                  { value: "shadow", label: "Shadow" },
                  { value: "box", label: "Box" },
                  { value: "none", label: "None" },
                ]}
                onChange={(background) => onSubtitleStyleChange({ ...subtitleStyle, background })}
              />
              <div className="settings-group">
                <span>Timing offset</span>
                <div className="subtitle-offset-control">
                  <button type="button" onClick={() => onSubtitleStyleChange({ ...subtitleStyle, offset: Math.max(-10, (subtitleStyle.offset || 0) - 0.5) })}>−0.5s</button>
                  <strong>{(subtitleStyle.offset || 0) > 0 ? "+" : ""}{(subtitleStyle.offset || 0).toFixed(1)}s</strong>
                  <button type="button" onClick={() => onSubtitleStyleChange({ ...subtitleStyle, offset: Math.min(10, (subtitleStyle.offset || 0) + 0.5) })}>+0.5s</button>
                </div>
              </div>

              <button
                className="settings-reset"
                type="button"
                onClick={() => onSubtitleStyleChange({ size: "medium", color: "white", background: "shadow", offset: 0 })}
              >
                <RotateCcw size={13} /> Reset subtitle style
              </button>
            </div>
          ) : (
            <div className="shortcut-list settings-panel" role="tabpanel">
              {SHORTCUT_GROUPS.map(([keys, label]) => (
                <div key={label}>
                  <span>{label}</span>
                  <p>{keys.map((key) => <kbd key={key}>{key}</kbd>)}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
