import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, LogOut } from "lucide-react";
import { getVideoDuration, hashFile } from "../lib/hashFile";
import {
  cachedDetailsForFile,
  loadLocalVideo,
  localCaptionKey,
  pickLocalVideo,
  saveLocalVideo,
} from "../lib/localMedia";
import { inspectMediaCompatibility } from "../lib/mediaCompatibility";
import { roomUrlPath } from "../lib/roomId";
import { ActivityToasts } from "./ActivityToasts";
import { useRoomSocket } from "../hooks/useRoomSocket";
import { isNewerPlayback } from "../lib/playbackSync";
import { FileGate } from "./FileGate";
import { HowItWorks } from "./HowItWorks";
import { MediaCompatibilityNotice } from "./MediaCompatibilityNotice";
import { ParticipantMenu } from "./ParticipantMenu";
import { Player } from "./Player";

const EMPTY_PLAYBACK = { paused: true, time: 0, rate: 1, updatedAt: Date.now() };

function activityMessage(message, selfId) {
  const actor = message.actor?.id === selfId ? "You" : message.actor?.name;
  const target = message.target?.id === selfId ? "you" : message.target?.name;
  if (message.kind === "joined") return `${actor} joined`;
  if (message.kind === "left") return `${actor} left`;
  if (message.kind === "played") return `${actor} played`;
  if (message.kind === "paused") return `${actor} paused`;
  if (message.kind === "host-transferred") return target === "you" ? `${actor} made you host` : `${target} is now host`;
  if (message.kind === "removed") return `${target} was removed by ${actor}`;
  return "Room updated";
}

export function RoomScreen({ identity, onLeave, onJoinRejected }) {
  const [selfId, setSelfId] = useState(null);
  const [hostId, setHostId] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [expectedFile, setExpectedFile] = useState(null);
  const [localFile, setLocalFile] = useState(null);
  const [localFileDetails, setLocalFileDetails] = useState(null);
  const [localHash, setLocalHash] = useState(null);
  const [fileStatus, setFileStatus] = useState("empty");
  const [hashProgress, setHashProgress] = useState(0);
  const [fileError, setFileError] = useState("");
  const [restoreStatus, setRestoreStatus] = useState("checking");
  const [compatibility, setCompatibility] = useState(null);
  const [permissions, setPermissions] = useState("host");
  const [playback, setPlayback] = useState(EMPTY_PLAYBACK);
  const [copied, setCopied] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [hostTransferAt, setHostTransferAt] = useState(null);
  const selfIdRef = useRef(null);
  const restoreAttemptRef = useRef("");
  const changeFileInputRef = useRef(null);
  const toastIdRef = useRef(0);
  const toastTimersRef = useRef(new Map());
  const playbackRef = useRef(EMPTY_PLAYBACK);

  const dismissToast = useCallback((toastId) => {
    const timer = toastTimersRef.current.get(toastId);
    if (timer) window.clearTimeout(timer);
    toastTimersRef.current.delete(toastId);
    setToasts((current) => current.filter((toast) => toast.id !== toastId));
  }, []);

  const pushToast = useCallback((message, kind) => {
    const id = ++toastIdRef.current;
    setToasts((current) => [...current.slice(-3), { id, message, kind }]);
    const timer = window.setTimeout(() => dismissToast(id), 3200);
    toastTimersRef.current.set(id, timer);
  }, [dismissToast]);

  useEffect(() => () => {
    for (const timer of toastTimersRef.current.values()) window.clearTimeout(timer);
    toastTimersRef.current.clear();
  }, []);

  const handleMessage = useCallback((message) => {
    function applyPlayback(nextPlayback) {
      if (!isNewerPlayback(playbackRef.current, nextPlayback)) return;
      playbackRef.current = nextPlayback;
      setPlayback(nextPlayback);
    }
    switch (message.type) {
      case "snapshot":
      case "room-state":
        if (message.selfId) {
          selfIdRef.current = message.selfId;
          setSelfId(message.selfId);
        }
        setHostId(message.hostId);
        setParticipants(message.participants);
        setExpectedFile(message.file);
        setPermissions(message.permissions);
        setHostTransferAt(message.hostTransferAt || null);
        applyPlayback(message.playback || EMPTY_PLAYBACK);
        break;
      case "expected-file":
        setExpectedFile(message.file);
        applyPlayback(message.playback || EMPTY_PLAYBACK);
        break;
      case "playback":
        applyPlayback(message.playback);
        break;
      case "join-rejected":
        onJoinRejected(message.message);
        break;
      case "removed":
        onJoinRejected(message.message);
        break;
      case "activity":
        if (message.kind !== "joined" || message.actor?.id !== selfIdRef.current) {
          pushToast(activityMessage(message, selfIdRef.current), message.kind);
        }
        break;
      case "error":
        setFileError(message.message);
        pushToast(message.message, "error");
        break;
      default:
        break;
    }
  }, [onJoinRejected, pushToast]);

  const { connection, send, clockOffsetMs, roundTripMs, reconnectAttempt } = useRoomSocket({ ...identity, onMessage: handleMessage });
  const isHost = selfId === hostId;
  const canControl = isHost || permissions === "everyone";
  const expectedHash = expectedFile?.hash;
  const expectedVersion = expectedFile?.version;
  const objectUrl = useMemo(() => (fileStatus === "verified" && localFile ? URL.createObjectURL(localFile) : null), [fileStatus, localFile]);

  useEffect(() => () => { if (objectUrl) URL.revokeObjectURL(objectUrl); }, [objectUrl]);

  useEffect(() => {
    if (!localHash || !expectedHash) return;
    const matches = localHash === expectedHash;
    setFileStatus(matches ? "verified" : "mismatch");
    setFileError(matches ? "" : "Select the exact local copy chosen by the host.");
    send({ type: "file-ready", hash: localHash });
  }, [localHash, expectedHash, expectedVersion, connection, send]);

  useEffect(() => {
    if (connection !== "connected" || !isHost || expectedFile || !localFileDetails) return;
    setExpectedFile({ ...localFileDetails, version: 1 });
    send({ type: "set-file", file: localFileDetails });
  }, [connection, expectedFile, isHost, localFileDetails, send]);

  useEffect(() => {
    if (connection !== "connected" || !selfId || localFile) return;
    if (!isHost && !expectedFile) return;
    const attemptKey = `${identity.room}:${identity.name}:${expectedHash || (isHost ? "host-empty" : "waiting")}`;
    if (restoreAttemptRef.current === attemptKey) return;
    restoreAttemptRef.current = attemptKey;
    void restoreSavedVideo(false);
  }, [connection, expectedFile, expectedHash, identity.name, identity.room, isHost, localFile, selfId]);

  async function chooseFile(selection, replaceRoomFile = false) {
    const file = selection?.file || selection;
    if (!file) return;
    const handle = selection?.handle || null;
    setFileError("");
    setFileStatus("hashing");
    setHashProgress(0);
    setLocalFile(null);
    setLocalHash(null);
    setCompatibility(null);
    try {
      const cachedDetails = selection?.cachedDetails || await cachedDetailsForFile(identity, file);
      const detailsPromise = cachedDetails
        ? Promise.resolve([cachedDetails.hash, cachedDetails.duration])
        : Promise.all([hashFile(file, setHashProgress), getVideoDuration(file)]);
      if (cachedDetails) setHashProgress(1);
      const [[hash, duration], mediaCompatibility] = await Promise.all([
        detailsPromise,
        inspectMediaCompatibility(file),
      ]);
      const fileDetails = { hash, size: file.size, duration, name: file.name };
      await saveLocalVideo(identity, file, handle, fileDetails);
      setLocalFileDetails(fileDetails);
      if (isHost && (!expectedFile || replaceRoomFile)) {
        setExpectedFile({ ...fileDetails, version: (expectedFile?.version || 0) + 1 });
        send({ type: "set-file", file: fileDetails });
      } else if (!expectedFile) {
        throw new Error("Wait for the host to select a local video first.");
      }
      setLocalFile(file);
      setLocalHash(hash);
      setCompatibility(mediaCompatibility);
      setRestoreStatus("none");
    } catch (error) {
      setFileStatus("error");
      setFileError(error.message || "The video could not be checked.");
    }
  }

  async function restoreSavedVideo(requestPermission) {
    setRestoreStatus("checking");
    const restored = await loadLocalVideo(identity, { requestPermission });
    if (restored.status === "ready") {
      await chooseFile(restored);
      return;
    }
    setRestoreStatus(restored.status);
  }

  async function pickAndChooseFile(replaceRoomFile = false) {
    const picked = await pickLocalVideo();
    if (!picked.supported) return false;
    if (picked.file) await chooseFile(picked, replaceRoomFile);
    return true;
  }

  async function pickReplacementFile() {
    if (await pickAndChooseFile(true)) return;
    changeFileInputRef.current?.click();
  }

  function setControlPermission(value) {
    if (!isHost) return;
    setPermissions(value);
    send({ type: "set-permissions", permissions: value });
  }

  function copyRoom() {
    const shareUrl = `${window.location.origin}${roomUrlPath(identity.room, identity.roomKey)}`;
    navigator.clipboard.writeText(shareUrl).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    });
  }

  function leaveRoom() {
    send({ type: "leave" });
    onLeave();
  }

  return (
    <main className="room-shell">
      <header className="room-header">
        <button className="room-name" onClick={copyRoom} title="Copy room link" aria-label={`Copy room link for ${identity.room}`}>
          <span>Room</span> <strong>{identity.room}</strong> <Copy size={14} />
          {copied && <em>Copied</em>}
        </button>
        <div className="room-header-actions">
          <ParticipantMenu
            participants={participants}
            selfId={selfId}
            hostId={hostId}
            isHost={isHost}
            onTransferHost={(participantId) => send({ type: "transfer-host", participantId })}
            onKick={(participantId) => send({ type: "kick", participantId })}
            hostTransferAt={hostTransferAt}
            clockOffsetMs={clockOffsetMs}
          />
          <span className="self-name">{identity.name}{isHost ? " · host" : ""}</span>
          <HowItWorks inHeader />
          <button className="leave-button" onClick={leaveRoom}><LogOut size={16} /> Leave</button>
        </div>
      </header>

      <div className={`room-stage ${compatibility ? "has-compatibility" : ""}`}>
        <div className={`media-area ${fileStatus === "verified" ? "has-video" : ""}`}>
          {fileStatus === "verified" && objectUrl ? (
            <Player
              src={objectUrl}
              fileName={expectedFile?.name || localFile?.name}
              persistenceKey={localCaptionKey(identity, expectedHash)}
              canControl={canControl}
              playback={playback}
              clockOffsetMs={clockOffsetMs}
              onControl={(next) => send({ type: "control", playback: next })}
            />
          ) : (
            !expectedFile && !isHost ? (
              <div className="waiting-stage">
                <div className="waiting-mark"><span /><span /><span /><span /></div>
                <h1>Waiting for the host</h1>
                <p>They’re selecting a video on their device.</p>
              </div>
            ) : (
              <FileGate
                fileName={expectedFile?.name}
                status={fileStatus}
                progress={hashProgress}
                error={fileError}
                restoreStatus={restoreStatus}
                onRestore={() => restoreSavedVideo(true)}
                onPickPersistent={() => pickAndChooseFile(false)}
                onChoose={chooseFile}
              />
            )
          )}
        </div>

        {fileStatus === "verified" && (
          <>
            <MediaCompatibilityNotice compatibility={compatibility} />
            <div className="below-player">
              <div className="verified-file-group">
                <div className="verified-file"><Check size={15} /> <span>Verified</span><em>{expectedFile?.name}</em></div>
                {isHost && (
                  <>
                    <button className="change-file-button" type="button" onClick={pickReplacementFile}>
                      Change local video
                    </button>
                    <input
                      ref={changeFileInputRef}
                      className="hidden-file-input"
                      type="file"
                      accept="video/*"
                      hidden
                      onChange={(event) => chooseFile(event.target.files?.[0], true)}
                    />
                  </>
                )}
              </div>
              <div className="permission-control">
                <span>Playback</span>
                <div className="segmented-control" aria-label="Who can control playback">
                  <button className={permissions === "host" ? "active" : ""} onClick={() => setControlPermission("host")} disabled={!isHost}>Host only</button>
                  <button className={permissions === "everyone" ? "active" : ""} onClick={() => setControlPermission("everyone")} disabled={!isHost}>Everyone</button>
                </div>
              </div>
            </div>
          </>
        )}
        {connection !== "connected" && (
          <p className="connecting-note">
            {connection === "replaced"
              ? "This room is open in another tab."
              : connection === "reconnecting"
                ? `Reconnecting${reconnectAttempt > 1 ? ` · attempt ${reconnectAttempt}` : ""}…`
                : "Connecting to room…"}
          </p>
        )}
        {connection === "connected" && roundTripMs !== null && roundTripMs > 500 && (
          <p className="connection-quality-note">Connection is slow · {roundTripMs} ms</p>
        )}
      </div>
      <ActivityToasts toasts={toasts} onDismiss={dismissToast} />
    </main>
  );
}
