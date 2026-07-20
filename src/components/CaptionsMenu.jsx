import { useEffect, useRef, useState } from "react";
import { Captions, ExternalLink, FileUp, Link, LoaderCircle, Search, X } from "lucide-react";
import {
  captionLabelFromName,
  captionTextToVtt,
  fetchCaptionText,
  readCaptionFile,
  subtitleSearchUrl,
} from "../lib/captions";

export function CaptionsMenu({ fileName, builtInTracks, caption, onCaptionChange, onOpenChange }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const menuRef = useRef(null);
  const fileInputRef = useRef(null);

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

  function chooseTrack(value, track = null) {
    onCaptionChange((current) => ({
      ...current,
      selected: value,
      trackLabel: track?.label || current.trackLabel || null,
      trackLanguage: track?.language || current.trackLanguage || null,
    }));
  }

  function installCaption(text, name, sourceUrl = null) {
    const vtt = captionTextToVtt(text);
    const blobUrl = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
    onCaptionChange({
      selected: "external",
      src: blobUrl,
      label: captionLabelFromName(name),
      text: vtt,
      sourceUrl,
    });
    setError("");
  }

  async function addLocalFile(file) {
    if (!file) return;
    try {
      installCaption(await readCaptionFile(file), file.name);
      setMenuOpen(false);
    } catch (nextError) {
      setError(nextError.message);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function addUrl(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const text = await fetchCaptionText(url);
      const urlName = new URL(url).pathname.split("/").pop() || "Linked subtitles";
      installCaption(text, urlName, url);
      setUrl("");
      setMenuOpen(false);
    } catch (nextError) {
      setError(nextError.message);
    } finally {
      setLoading(false);
    }
  }

  const isActive = caption.selected !== "off";

  return (
    <div className="captions-control" ref={menuRef}>
      <button
        className={`icon-button captions-button ${isActive ? "active" : ""}`}
        type="button"
        onClick={() => { setMenuOpen(!open); setError(""); }}
        aria-label="Captions"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Captions"
      >
        <Captions size={21} />
      </button>

      {open && (
        <section className="captions-menu" role="dialog" aria-label="Captions">
          <div className="captions-menu-header">
            <strong>Captions</strong>
            <button type="button" onClick={() => setMenuOpen(false)} aria-label="Close captions"><X size={17} /></button>
          </div>

          <div className="caption-track-list">
            <button className={caption.selected === "off" ? "active" : ""} type="button" onClick={() => chooseTrack("off")}>Off</button>
            {builtInTracks.map((track) => (
              <button
                className={caption.selected === `built-in:${track.index}` ? "active" : ""}
                type="button"
                key={`${track.index}-${track.label}`}
                onClick={() => chooseTrack(`built-in:${track.index}`, track)}
              >
                {track.label}
              </button>
            ))}
            {caption.src && (
              <button className={caption.selected === "external" ? "active" : ""} type="button" onClick={() => chooseTrack("external")}>
                {caption.label}
              </button>
            )}
          </div>
          {!builtInTracks.length && <p className="caption-empty">No built-in captions found.</p>}

          <div className="caption-actions">
            <button type="button" onClick={() => fileInputRef.current?.click()}><FileUp size={16} /> Add SRT or VTT file</button>
            <input
              ref={fileInputRef}
              type="file"
              hidden
              accept=".srt,.vtt,text/vtt,application/x-subrip"
              onChange={(event) => addLocalFile(event.target.files?.[0])}
            />
            <a href={subtitleSearchUrl(fileName)} target="_blank" rel="noreferrer">
              <Search size={16} /> Search using filename <ExternalLink size={13} />
            </a>
          </div>

          <form className="caption-url-form" onSubmit={addUrl}>
            <label htmlFor="caption-url"><Link size={14} /> Direct SRT or VTT link</label>
            <div>
              <input
                id="caption-url"
                type="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://example.com/subtitles.srt"
                required
              />
              <button type="submit" disabled={loading}>
                {loading ? <LoaderCircle className="spin" size={15} /> : "Add"}
              </button>
            </div>
          </form>
          {error && <p className="caption-error" role="alert">{error}</p>}
        </section>
      )}
    </div>
  );
}
