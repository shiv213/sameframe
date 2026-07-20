import { useEffect, useRef, useState } from "react";
import { Maximize, Pause, Play, Volume1, Volume2, VolumeX } from "lucide-react";
import { formatTime } from "../lib/format";

export function Player({ src, canControl, playback, onControl }) {
  const videoRef = useRef(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [needsGesture, setNeedsGesture] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playback) return;
    const target = playback.paused ? playback.time : playback.time + Math.max(0, (Date.now() - playback.updatedAt) / 1000);
    if (Math.abs(video.currentTime - target) > 0.45) video.currentTime = target;
    if (playback.paused) {
      video.pause();
      setNeedsGesture(false);
    } else {
      video.play().then(() => setNeedsGesture(false)).catch(() => setNeedsGesture(true));
    }
  }, [playback]);

  function togglePlayback() {
    if (!canControl) return;
    const video = videoRef.current;
    const shouldPause = !video.paused;
    if (shouldPause) video.pause();
    else video.play().catch(() => setNeedsGesture(true));
    onControl({ paused: shouldPause, time: video.currentTime });
  }

  function joinPlayback() {
    const video = videoRef.current;
    const target = playback.paused ? playback.time : playback.time + Math.max(0, (Date.now() - playback.updatedAt) / 1000);
    video.currentTime = target;
    video.play().then(() => setNeedsGesture(false)).catch(() => {});
  }

  function seek(event) {
    if (!canControl) return;
    const value = Number(event.target.value);
    videoRef.current.currentTime = value;
    setTime(value);
    onControl({ paused: videoRef.current.paused, time: value });
  }

  function changeVolume(event) {
    const value = Number(event.target.value);
    videoRef.current.volume = value;
    videoRef.current.muted = value === 0;
    setVolume(value);
    setMuted(value === 0);
  }

  function toggleMute() {
    const next = !muted;
    videoRef.current.muted = next;
    setMuted(next);
  }

  return (
    <section className="player-shell">
      <video
        ref={videoRef}
        src={src}
        playsInline
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onDurationChange={(event) => setDuration(event.currentTarget.duration || 0)}
        onEnded={(event) => { if (canControl) onControl({ paused: true, time: event.currentTarget.duration }); }}
        onDoubleClick={() => videoRef.current?.requestFullscreen?.()}
      />
      {needsGesture && !playback.paused && <button className="join-playback-button" onClick={joinPlayback}><Play size={20} fill="currentColor" /> Join playback</button>}
      <div className="player-controls">
        <input className="timeline" aria-label="Seek" type="range" min="0" max={duration || 0} step="0.05" value={Math.min(time, duration || 0)} onChange={seek} disabled={!canControl} style={{ "--progress": `${duration ? (time / duration) * 100 : 0}%` }} />
        <div className="control-row">
          <button className="icon-button" onClick={togglePlayback} disabled={!canControl} aria-label={playback?.paused === false ? "Pause" : "Play"}>
            {playback?.paused === false ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}
          </button>
          <button className="icon-button" onClick={toggleMute} aria-label={muted ? "Unmute" : "Mute"}>
            {muted || volume === 0 ? <VolumeX size={20} /> : volume < 0.5 ? <Volume1 size={20} /> : <Volume2 size={20} />}
          </button>
          <input className="volume" aria-label="Volume" type="range" min="0" max="1" step="0.05" value={muted ? 0 : volume} onChange={changeVolume} />
          <span className="timecode">{formatTime(time)} <i>/</i> {formatTime(duration)}</span>
          {!canControl && <span className="control-lock">Host controls playback</span>}
          <button className="icon-button fullscreen-button" onClick={() => videoRef.current?.requestFullscreen?.()} aria-label="Fullscreen"><Maximize size={20} /></button>
        </div>
      </div>
    </section>
  );
}
