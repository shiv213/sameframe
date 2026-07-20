import { useEffect, useRef, useState } from "react";
import {
  LoaderCircle,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { captionTextAtTime } from "../lib/captions";
import { formatTime } from "../lib/format";
import { loadCaptionState, saveCaptionState } from "../lib/localMedia";
import {
  isInteractiveShortcutTarget,
  nextPlaybackRate,
  playerShortcut,
  registerMediaSession,
  updateMediaSession,
} from "../lib/playerControls";
import { CaptionsMenu } from "./CaptionsMenu";
import { PlayerSettings } from "./PlayerSettings";
import { playbackTarget, syncAdjustment } from "../lib/playbackSync";
import { loadSubtitleStyle } from "../lib/subtitleStyle";
import { usePlaybackWakeLock } from "../hooks/usePlaybackWakeLock";

export function Player({ src, fileName, persistenceKey, canControl, playback, clockOffsetMs = 0, onControl }) {
  const shellRef = useRef(null);
  const videoRef = useRef(null);
  const controlsRef = useRef(null);
  const controlsTimerRef = useRef(null);
  const clickTimerRef = useRef(null);
  const seekFeedbackTimerRef = useRef(null);
  const mediaActionsRef = useRef(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [needsGesture, setNeedsGesture] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [controlsHeight, setControlsHeight] = useState(94);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPictureInPicture, setIsPictureInPicture] = useState(false);
  const [showRemaining, setShowRemaining] = useState(false);
  const [seekFeedback, setSeekFeedback] = useState(null);
  const [builtInTracks, setBuiltInTracks] = useState([]);
  const [trackRevision, setTrackRevision] = useState(0);
  const [activeCaptionText, setActiveCaptionText] = useState("");
  const [subtitleStyle, setSubtitleStyle] = useState(loadSubtitleStyle);
  const [caption, setCaption] = useState({ selected: "off", src: null, label: "Subtitles" });
  const [syncHealth, setSyncHealth] = useState({ mode: "steady", drift: 0 });
  const playbackRate = playback?.rate || 1;
  const isPaused = playback?.paused !== false;
  usePlaybackWakeLock(!isPaused);

  useEffect(() => () => {
    if (caption.src) URL.revokeObjectURL(caption.src);
  }, [caption.src]);

  useEffect(() => {
    setBuiltInTracks([]);
    setActiveCaptionText("");
    setCaption({ selected: "off", src: null, label: "Subtitles" });
  }, [src]);

  useEffect(() => {
    let active = true;
    async function restoreCaption() {
      const saved = await loadCaptionState(persistenceKey);
      if (!active || !saved) return;
      if (saved.text) {
        const blobUrl = URL.createObjectURL(new Blob([saved.text], { type: "text/vtt" }));
        setCaption({ ...saved, src: blobUrl });
      } else {
        setCaption({ ...saved, src: null });
      }
    }
    restoreCaption();
    return () => {
      active = false;
    };
  }, [persistenceKey]);

  useEffect(() => {
    window.localStorage.setItem("sameframe-subtitle-style", JSON.stringify(subtitleStyle));
  }, [subtitleStyle]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playback) return;

    function synchronize() {
      const target = playbackTarget(playback, Date.now(), clockOffsetMs);
      const adjustment = syncAdjustment({
        localTime: video.currentTime,
        targetTime: target,
        playbackRate,
        paused: playback.paused,
      });
      if (adjustment.mode === "seek") video.currentTime = Math.max(0, Math.min(target, video.duration || target));
      video.playbackRate = adjustment.playbackRate;
      setSyncHealth({ mode: adjustment.mode, drift: adjustment.drift });
      if (playback.paused) {
        video.pause();
        setNeedsGesture(false);
      } else if (video.paused) {
        video.play().then(() => setNeedsGesture(false)).catch(() => setNeedsGesture(true));
      }
    }

    synchronize();
    const timer = playback.paused ? null : window.setInterval(synchronize, 1_000);
    return () => window.clearInterval(timer);
  }, [playback, playbackRate, clockOffsetMs]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;

    for (const track of video.textTracks) track.mode = "disabled";
    let selectedTrack = null;
    if (caption.selected.startsWith("built-in:")) {
      selectedTrack = video.textTracks[Number(caption.selected.split(":")[1])] || null;
    } else if (caption.selected === "external") {
      selectedTrack = video.querySelector("track[data-sameframe-caption]")?.track || null;
    }

    if (!selectedTrack) {
      setActiveCaptionText("");
      return undefined;
    }

    selectedTrack.mode = "hidden";
    function updateCaption() {
      const cueTime = Math.max(0, video.currentTime - (subtitleStyle.offset || 0));
      setActiveCaptionText(captionTextAtTime(selectedTrack.cues || selectedTrack.activeCues, cueTime));
    }
    selectedTrack.addEventListener("cuechange", updateCaption);
    video.addEventListener("timeupdate", updateCaption);
    updateCaption();
    return () => {
      selectedTrack.removeEventListener("cuechange", updateCaption);
      video.removeEventListener("timeupdate", updateCaption);
      selectedTrack.mode = "disabled";
    };
  }, [caption.selected, caption.src, trackRevision, subtitleStyle.offset]);

  useEffect(() => {
    function updateFullscreen() {
      setIsFullscreen(document.fullscreenElement === shellRef.current);
    }
    document.addEventListener("fullscreenchange", updateFullscreen);
    return () => document.removeEventListener("fullscreenchange", updateFullscreen);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;
    function enterPictureInPicture() {
      setIsPictureInPicture(true);
    }
    function leavePictureInPicture() {
      setIsPictureInPicture(false);
    }
    video.addEventListener("enterpictureinpicture", enterPictureInPicture);
    video.addEventListener("leavepictureinpicture", leavePictureInPicture);
    return () => {
      video.removeEventListener("enterpictureinpicture", enterPictureInPicture);
      video.removeEventListener("leavepictureinpicture", leavePictureInPicture);
    };
  }, [src]);

  useEffect(() => {
    if (!controlsRef.current || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(([entry]) => setControlsHeight(entry.borderBoxSize?.[0]?.blockSize || entry.contentRect.height));
    observer.observe(controlsRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    window.clearTimeout(controlsTimerRef.current);
    if (isPaused || menuOpen) {
      setControlsVisible(true);
      return undefined;
    }
    controlsTimerRef.current = window.setTimeout(() => setControlsVisible(false), 2200);
    return () => window.clearTimeout(controlsTimerRef.current);
  }, [isPaused, menuOpen]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return undefined;
    const metadata = typeof window.MediaMetadata === "function"
      ? new window.MediaMetadata({ title: fileName || "Local video", artist: "SameFrame", album: "Shared local playback" })
      : null;
    return registerMediaSession(navigator.mediaSession, metadata, {
      play: () => {
        const actions = mediaActionsRef.current;
        if (actions?.canControl && actions.isPaused) actions.sendPlayback(false);
      },
      pause: () => {
        const actions = mediaActionsRef.current;
        if (actions?.canControl && !actions.isPaused) actions.sendPlayback(true);
      },
      stop: () => mediaActionsRef.current?.stopPlayback(),
      seekbackward: (event) => mediaActionsRef.current?.seekBy(-(event.seekOffset || 10)),
      seekforward: (event) => mediaActionsRef.current?.seekBy(event.seekOffset || 10),
      seekto: (event) => mediaActionsRef.current?.seekTo(event.seekTime),
      enterpictureinpicture: () => mediaActionsRef.current?.togglePictureInPicture(),
    });
  }, [fileName]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    updateMediaSession(navigator.mediaSession, {
      duration,
      paused: isPaused,
      playbackRate,
      position: time,
    });
  }, [duration, isPaused, playbackRate, time]);

  useEffect(() => {
    function onKeyDown(event) {
      if (isInteractiveShortcutTarget(event.target)) return;
      const shortcut = playerShortcut(event);
      if (!shortcut) return;
      event.preventDefault();
      if (event.repeat && !shortcut.repeatable) return;
      mediaActionsRef.current?.runShortcut(shortcut);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => () => {
    window.clearTimeout(controlsTimerRef.current);
    window.clearTimeout(clickTimerRef.current);
    window.clearTimeout(seekFeedbackTimerRef.current);
  }, []);

  function emitControl(next) {
    onControl({ ...next, rate: next.rate ?? playbackRate });
  }

  function sendPlayback(paused) {
    if (!canControl) return;
    const video = videoRef.current;
    if (paused) video.pause();
    else video.play().catch(() => setNeedsGesture(true));
    emitControl({ paused, time: video.currentTime });
  }

  function togglePlayback() {
    sendPlayback(!isPaused);
  }

  function stopPlayback() {
    if (!canControl) return;
    const video = videoRef.current;
    video.pause();
    video.currentTime = 0;
    setTime(0);
    emitControl({ paused: true, time: 0 });
  }

  function joinPlayback() {
    const video = videoRef.current;
    video.currentTime = playbackTarget(playback, Date.now(), clockOffsetMs);
    video.playbackRate = playbackRate;
    video.play().then(() => setNeedsGesture(false)).catch(() => {});
  }

  function seekTo(value) {
    if (!canControl || !Number.isFinite(value)) return;
    const next = Math.max(0, Math.min(value, duration || value));
    videoRef.current.currentTime = next;
    setTime(next);
    emitControl({ paused: isPaused, time: next });
  }

  function seek(event) {
    seekTo(Number(event.target.value));
  }

  function seekBy(seconds) {
    if (!canControl) return;
    seekTo(videoRef.current.currentTime + seconds);
    setSeekFeedback(seconds > 0 ? `+${seconds}` : String(seconds));
    window.clearTimeout(seekFeedbackTimerRef.current);
    seekFeedbackTimerRef.current = window.setTimeout(() => setSeekFeedback(null), 700);
  }

  function setVolumeLevel(value) {
    const next = Math.max(0, Math.min(1, value));
    videoRef.current.volume = next;
    videoRef.current.muted = next === 0;
    setVolume(next);
    setMuted(next === 0);
  }

  function changeVolume(event) {
    setVolumeLevel(Number(event.target.value));
  }

  function toggleMute() {
    const next = !muted;
    videoRef.current.muted = next;
    setMuted(next);
  }

  function changePlaybackRate(rate) {
    if (!canControl) return;
    videoRef.current.playbackRate = rate;
    emitControl({ paused: isPaused, time: videoRef.current.currentTime, rate });
  }

  function adjustPlaybackRate(direction) {
    changePlaybackRate(nextPlaybackRate(playbackRate, direction));
  }

  async function toggleFullscreen() {
    if (!document.fullscreenEnabled) return;
    try {
      if (document.fullscreenElement === shellRef.current) await document.exitFullscreen?.();
      else await shellRef.current?.requestFullscreen?.();
    } catch {
      // Fullscreen can be unavailable in embedded browser contexts.
    }
  }

  async function togglePictureInPicture() {
    const video = videoRef.current;
    if (!document.pictureInPictureEnabled || !video?.requestPictureInPicture) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch {
      // The browser can deny picture-in-picture for unsupported local media.
    }
  }

  function toggleCaptions() {
    if (caption.selected !== "off") {
      changeCaption((current) => ({ ...current, selected: "off" }));
    } else if (caption.src) {
      changeCaption((current) => ({ ...current, selected: "external" }));
    } else if (builtInTracks.length) {
      changeCaption((current) => ({ ...current, selected: `built-in:${builtInTracks[0].index}` }));
    }
  }

  function changeCaption(next) {
    setCaption((current) => {
      const resolved = typeof next === "function" ? next(current) : next;
      const saved = {
        selected: resolved.selected,
        label: resolved.label || "Subtitles",
        text: resolved.text || null,
        sourceUrl: resolved.sourceUrl || null,
        trackLabel: resolved.trackLabel || null,
        trackLanguage: resolved.trackLanguage || null,
      };
      void saveCaptionState(persistenceKey, saved);
      return resolved;
    });
  }

  function wakeControls() {
    setControlsVisible(true);
    window.clearTimeout(controlsTimerRef.current);
    if (!isPaused && !menuOpen) {
      controlsTimerRef.current = window.setTimeout(() => setControlsVisible(false), 2200);
    }
  }

  function handleVideoClick() {
    window.clearTimeout(clickTimerRef.current);
    clickTimerRef.current = window.setTimeout(togglePlayback, 220);
  }

  function handleVideoDoubleClick() {
    window.clearTimeout(clickTimerRef.current);
    toggleFullscreen();
  }

  function runShortcut(shortcut) {
    wakeControls();
    if (shortcut.action === "toggle-playback") togglePlayback();
    else if (shortcut.action === "seek") seekBy(shortcut.value);
    else if (shortcut.action === "seek-percent") seekTo(duration * shortcut.value);
    else if (shortcut.action === "volume") setVolumeLevel((muted ? 0 : volume) + shortcut.value);
    else if (shortcut.action === "mute") toggleMute();
    else if (shortcut.action === "captions") toggleCaptions();
    else if (shortcut.action === "fullscreen") toggleFullscreen();
    else if (shortcut.action === "picture-in-picture") togglePictureInPicture();
    else if (shortcut.action === "rate") adjustPlaybackRate(shortcut.value);
    else if (shortcut.action === "frame" && isPaused) seekBy(shortcut.value / 30);
  }

  mediaActionsRef.current = {
    canControl,
    isPaused,
    runShortcut,
    seekBy,
    seekTo,
    sendPlayback,
    stopPlayback,
    togglePictureInPicture,
  };

  const displayedTime = showRemaining && duration
    ? `−${formatTime(Math.max(0, duration - time))}`
    : `${formatTime(time)} / ${formatTime(duration)}`;

  return (
    <section
      ref={shellRef}
      className={`player-shell ${controlsVisible ? "controls-visible" : "controls-hidden"}`}
      tabIndex="0"
      onPointerMove={wakeControls}
      onPointerLeave={() => { if (!isPaused && !menuOpen) controlsTimerRef.current = window.setTimeout(() => setControlsVisible(false), 500); }}
      onFocusCapture={wakeControls}
      aria-label="SameFrame video player"
      style={{ "--controls-height": `${controlsHeight}px` }}
    >
      <video
        ref={videoRef}
        src={src}
        playsInline
        onLoadedMetadata={(event) => {
          const externalTrack = event.currentTarget.querySelector("track[data-sameframe-caption]")?.track;
          const tracks = Array.from(event.currentTarget.textTracks).flatMap((track, index) => (
            track === externalTrack
              ? []
              : [{
                index,
                label: track.label || track.language || `Built-in track ${index + 1}`,
                language: track.language || "",
              }]
          ));
          setBuiltInTracks(tracks);
          if (caption.selected.startsWith("built-in:") && (caption.trackLanguage || caption.trackLabel)) {
            const restoredTrack = tracks.find((track) => (
              (caption.trackLanguage && track.language === caption.trackLanguage)
              || (caption.trackLabel && track.label === caption.trackLabel)
            ));
            if (restoredTrack) {
              setCaption((current) => ({ ...current, selected: `built-in:${restoredTrack.index}` }));
            }
          }
          setTrackRevision((value) => value + 1);
        }}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onDurationChange={(event) => setDuration(event.currentTarget.duration || 0)}
        onProgress={(event) => {
          const video = event.currentTarget;
          setBuffered(video.buffered.length && video.duration ? (video.buffered.end(video.buffered.length - 1) / video.duration) * 100 : 0);
        }}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onCanPlay={() => setWaiting(false)}
        onEnded={(event) => { if (canControl) emitControl({ paused: true, time: event.currentTarget.duration }); }}
        onClick={handleVideoClick}
        onDoubleClick={handleVideoDoubleClick}
      >
        {caption.src && (
          <track
            key={caption.src}
            kind="subtitles"
            src={caption.src}
            label={caption.label}
            data-sameframe-caption
            onLoad={() => setTrackRevision((value) => value + 1)}
          />
        )}
      </video>

      {activeCaptionText && (
        <div
          className={`subtitle-overlay subtitle-${subtitleStyle.size} subtitle-${subtitleStyle.color} subtitle-${subtitleStyle.background}`}
          aria-live="off"
        >
          <span>{activeCaptionText}</span>
        </div>
      )}
      {waiting && !isPaused && <div className="player-loading" aria-label="Video buffering"><LoaderCircle className="spin" size={32} /></div>}
      {seekFeedback && <div className="seek-feedback">{seekFeedback}s</div>}
      {needsGesture && !isPaused && <button className="join-playback-button" onClick={joinPlayback}><Play size={20} fill="currentColor" /> Join playback</button>}
      {syncHealth.mode !== "steady" && !needsGesture && (
        <span className="sync-correction" role="status">
          {syncHealth.mode === "seek" ? "Resynced" : `Syncing ${Math.abs(syncHealth.drift).toFixed(1)}s`}
        </span>
      )}

      <div className="player-controls" ref={controlsRef}>
        <input
          className="timeline"
          aria-label="Seek"
          type="range"
          min="0"
          max={duration || 0}
          step="0.05"
          value={Math.min(time, duration || 0)}
          onChange={seek}
          disabled={!canControl}
          style={{
            "--progress": `${duration ? (time / duration) * 100 : 0}%`,
            "--buffered": `${buffered}%`,
          }}
        />
        <div className="control-row">
          <button className="icon-button" type="button" onClick={togglePlayback} disabled={!canControl} aria-label={isPaused ? "Play" : "Pause"} title={`${isPaused ? "Play" : "Pause"} (K)`}>
            {isPaused ? <Play size={22} fill="currentColor" /> : <Pause size={22} fill="currentColor" />}
          </button>
          <button className="icon-button seek-button" type="button" onClick={() => seekBy(-10)} disabled={!canControl} aria-label="Back 10 seconds" title="Back 10 seconds (J)"><RotateCcw size={20} /><span>10</span></button>
          <button className="icon-button seek-button" type="button" onClick={() => seekBy(10)} disabled={!canControl} aria-label="Forward 10 seconds" title="Forward 10 seconds (L)"><RotateCw size={20} /><span>10</span></button>
          <button className="icon-button" type="button" onClick={toggleMute} aria-label={muted ? "Unmute" : "Mute"} title={`${muted ? "Unmute" : "Mute"} (M)`}>
            {muted || volume === 0 ? <VolumeX size={20} /> : volume < 0.5 ? <Volume1 size={20} /> : <Volume2 size={20} />}
          </button>
          <input className="volume" aria-label="Volume" type="range" min="0" max="1" step="0.05" value={muted ? 0 : volume} onChange={changeVolume} />
          <button className="timecode" type="button" onClick={() => setShowRemaining((value) => !value)} title="Toggle elapsed and remaining time">{displayedTime}</button>
          {!canControl && <span className="control-lock">Host controls playback</span>}
          <span className="control-spacer" />
          {document.pictureInPictureEnabled && (
            <button
              className={`icon-button pip-button ${isPictureInPicture ? "active" : ""}`}
              type="button"
              onClick={togglePictureInPicture}
              aria-label={isPictureInPicture ? "Exit picture in picture" : "Picture in picture"}
              title="Picture in picture (P)"
            >
              <PictureInPicture2 size={20} />
            </button>
          )}
          <CaptionsMenu
            fileName={fileName}
            builtInTracks={builtInTracks}
            caption={caption}
            onCaptionChange={changeCaption}
            onOpenChange={setMenuOpen}
          />
          <PlayerSettings
            canControl={canControl}
            playbackRate={playbackRate}
            onPlaybackRateChange={changePlaybackRate}
            subtitleStyle={subtitleStyle}
            onSubtitleStyleChange={setSubtitleStyle}
            onOpenChange={setMenuOpen}
          />
          <button className="icon-button fullscreen-button" type="button" onClick={toggleFullscreen} aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"} title={`${isFullscreen ? "Exit fullscreen" : "Fullscreen"} (F)`}>
            {isFullscreen ? <Minimize size={20} /> : <Maximize size={20} />}
          </button>
        </div>
      </div>
    </section>
  );
}
