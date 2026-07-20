import { useEffect, useRef, useState } from "react";
import { CircleHelp, Coffee, Heart, X } from "lucide-react";
import { clearSavedLocalMedia } from "../lib/localMedia";
import { clearSavedRoomSessions } from "../lib/roomSession";

export function HowItWorks({ inHeader = false }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef(null);
  const closeRef = useRef(null);
  const [clearStatus, setClearStatus] = useState("idle");

  useEffect(() => {
    if (!open) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    function onKeyDown(event) {
      if (event.key === "Escape") setOpen(false);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
      triggerRef.current?.focus();
    };
  }, [open]);

  async function clearLocalData() {
    setClearStatus("clearing");
    await clearSavedLocalMedia();
    clearSavedRoomSessions();
    setClearStatus("cleared");
  }

  return (
    <>
      <div className={`top-actions ${inHeader ? "top-actions-header" : "top-actions-entry"}`}>
        <a
          className={`top-repo-link ${inHeader ? "top-repo-link-header" : ""}`}
          href="https://github.com/shiv213/sameframe"
          target="_blank"
          rel="noreferrer"
          aria-label="Open shiv213/sameframe on GitHub"
          title="shiv213/sameframe on GitHub"
        >
          <img src="/github-invertocat.svg" alt="" />
        </a>
        <button
          ref={triggerRef}
          className={`help-button ${inHeader ? "help-button-header" : ""}`}
          type="button"
          aria-label="How SameFrame works"
          aria-haspopup="dialog"
          aria-expanded={open}
          title="How SameFrame works"
          onClick={() => setOpen(true)}
        >
          <CircleHelp size={18} strokeWidth={1.9} />
        </button>
      </div>

      {open && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
          <section className="how-modal" role="dialog" aria-modal="true" aria-labelledby="how-title">
            <button ref={closeRef} className="modal-close" type="button" aria-label="Close" onClick={() => setOpen(false)}><X size={19} /></button>
            <h2 id="how-title">How SameFrame works</h2>
            <ol className="how-steps">
              <li>
                <span>1</span>
                <div><h3>Join the same room</h3><p>Open a shared room link or enter its name, then choose your own unique name. The first person becomes the host.</p></div>
              </li>
              <li>
                <span>2</span>
                <div><h3>Select the same local video</h3><p>SameFrame plays each person’s file directly from their own device. Only its hash and basic metadata are shared to verify a match.</p></div>
              </li>
              <li>
                <span>3</span>
                <div><h3>Watch in sync</h3><p>Play, pause, and seeking stay synchronized. The host can manage playback, transfer hosting, or remove someone from the people list.</p></div>
              </li>
            </ol>
            <p className="how-privacy">No video is uploaded or transferred.</p>
            <div className="local-data-control">
              <div>
                <strong>Saved on this device</strong>
                <p>Room names, session IDs, file references, hashes, and subtitles can be cleared at any time.</p>
              </div>
              <button type="button" onClick={clearLocalData} disabled={clearStatus === "clearing"}>
                {clearStatus === "cleared" ? "Cleared" : clearStatus === "clearing" ? "Clearing…" : "Clear saved data"}
              </button>
            </div>
            <div className="modal-credits">
              <p>
                made with <Heart size={11} aria-label="love" /> by{" "}
                <a href="https://shivvtrivedi.com" target="_blank" rel="noreferrer">Shiv</a>
              </p>
              <a
                className="modal-repo-link"
                href="https://github.com/shiv213/sameframe"
                target="_blank"
                rel="noreferrer"
                aria-label="Open shiv213/sameframe on GitHub"
                title="shiv213/sameframe on GitHub"
              >
                <img src="/github-invertocat.svg" alt="" />
              </a>
              <a
                className="coffee-badge"
                href="https://buymeacoffee.com/shivvtrivedi"
                target="_blank"
                rel="noreferrer"
              >
                <Coffee size={13} strokeWidth={2.2} />
                Buy me a coffee
              </a>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
