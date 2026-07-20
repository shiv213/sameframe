import { useEffect, useRef, useState } from "react";
import { AlertCircle, FileUp, FileVideo, LoaderCircle } from "lucide-react";

export function FileGate({ fileName, status, progress, error, onChoose, onPickPersistent, restoreStatus, onRestore }) {
  const isMismatch = status === "mismatch";
  const isHashing = status === "hashing";
  const [dragActive, setDragActive] = useState(false);
  const dragDepthRef = useRef(0);
  const fileInputRef = useRef(null);
  const onChooseRef = useRef(onChoose);

  useEffect(() => {
    onChooseRef.current = onChoose;
  }, [onChoose]);

  useEffect(() => {
    function hasFiles(event) {
      return Array.from(event.dataTransfer?.types || []).includes("Files");
    }

    function onDragEnter(event) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepthRef.current += 1;
      if (!isHashing) setDragActive(true);
    }

    function onDragOver(event) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    }

    function onDragLeave(event) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setDragActive(false);
    }

    function onDrop(event) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepthRef.current = 0;
      setDragActive(false);
      if (!isHashing) onChooseRef.current(event.dataTransfer?.files?.[0]);
    }

    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [isHashing]);

  async function openPicker() {
    if (await onPickPersistent?.()) return;
    fileInputRef.current?.click();
  }

  return (
    <>
      {dragActive && (
        <div className="file-drop-overlay" role="status" aria-live="polite">
          <div className="file-drop-message">
            <span><FileUp size={34} /></span>
            <h2>Drop your video here</h2>
            <p>It stays on this device.</p>
          </div>
        </div>
      )}
      <section className={`file-gate ${isMismatch ? "file-gate-error" : ""}`}>
        <div className="file-icon-wrap">
          {isHashing ? <LoaderCircle className="spin" size={28} /> : isMismatch ? <AlertCircle size={28} /> : <FileVideo size={28} />}
        </div>
        <div className="file-gate-copy">
          <h2>{isMismatch ? "That isn’t the same file" : fileName ? "Select your local copy" : "Select a video on this device"}</h2>
          {fileName && <p className="file-target-name">{fileName}</p>}
          {(isHashing || error) && <p>{isHashing ? `Verifying on this device… ${Math.round(progress * 100)}%` : error}</p>}
        </div>
        <button className="primary-button file-button" type="button" onClick={openPicker} disabled={isHashing}>
          Select local video
        </button>
        <input
          ref={fileInputRef}
          className="hidden-file-input"
          type="file"
          accept="video/*"
          hidden
          onChange={(event) => onChoose(event.target.files?.[0])}
        />
        {restoreStatus === "permission" && (
          <button className="restore-file-button" type="button" onClick={onRestore}>
            Restore saved video
          </button>
        )}
        {restoreStatus === "reselect" && !isHashing && (
          <p className="restore-file-note">Reselect the saved file to restore it without hashing again.</p>
        )}
        {!isHashing && <p className="file-privacy">Drop it anywhere. Played locally—nothing is uploaded.</p>}
      </section>
    </>
  );
}
