import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, LockKeyhole } from "lucide-react";
import { HowItWorks } from "./HowItWorks";
import { Logo } from "./Logo";
import { createPrivateRoom, normalizeRoomId, ROOM_ID_MAX_LENGTH, roomIdError } from "../lib/roomId";

export function JoinScreen({ initialRoom = "", initialRoomKey = "", initialError = "", onJoin }) {
  const [step, setStep] = useState(initialRoom ? "name" : "room");
  const [room, setRoom] = useState(initialRoom);
  const [name, setName] = useState("");
  const [roomKey, setRoomKey] = useState(initialRoomKey);
  const [error, setError] = useState(initialError);

  useEffect(() => {
    setRoom(initialRoom);
    setRoomKey(initialRoomKey);
    setStep(initialRoom ? "name" : "room");
    setError(initialError);
  }, [initialError, initialRoom, initialRoomKey]);

  function submit(event) {
    event.preventDefault();
    const safeRoom = normalizeRoomId(room);
    const roomError = roomIdError(safeRoom);
    if (step === "room" && !roomError) {
      setError("");
      setRoom(safeRoom);
      setStep("name");
      return;
    }
    if (roomError) {
      setError(roomError);
      return;
    }
    const safeName = name.trim().slice(0, 32);
    if (safeRoom && safeName) onJoin({ room: safeRoom, name: safeName, roomKey });
  }

  function makePrivateRoom() {
    const created = createPrivateRoom();
    setRoom(created.room);
    setRoomKey(created.roomKey);
    setError("");
    setStep("name");
  }

  return (
    <main className="entry-screen">
      <HowItWorks />
      <section className="entry-panel">
        <Logo />
        <form onSubmit={submit} className="entry-form">
          {step === "room" ? (
            <>
              <h1>What room are you joining?</h1>
              <label>
                <span>Room name</span>
                <input autoFocus autoComplete="off" value={room} onChange={(event) => { setRoom(event.target.value); setRoomKey(""); setError(""); }} placeholder="movie-night" maxLength={ROOM_ID_MAX_LENGTH} aria-invalid={Boolean(error)} aria-describedby={error ? "room-error" : "room-hint"} required />
                {error ? <p className="entry-error" id="room-error" role="alert">{error}</p> : <p className="entry-hint" id="room-hint">Letters, numbers, and hyphens</p>}
              </label>
              <button className="private-room-button" type="button" onClick={makePrivateRoom}>
                <LockKeyhole size={14} /> Create a private room
              </button>
            </>
          ) : (
            <>
              <h1>What should we call you?</h1>
              <label>
                <span>Your name</span>
                <input autoFocus autoComplete="name" value={name} onChange={(event) => { setName(event.target.value); setError(""); }} placeholder="Alex" maxLength={32} aria-invalid={Boolean(error)} aria-describedby={error ? "name-error" : undefined} required />
                {error && <p className="entry-error" id="name-error" role="alert">{error}</p>}
              </label>
            </>
          )}
          <button className="primary-button entry-button" type="submit">
            Continue <ArrowRight size={18} strokeWidth={2} />
          </button>
          {step === "name" && !initialRoom && <button className="back-button" type="button" onClick={() => { setError(""); setRoomKey(""); setStep("room"); }}><ArrowLeft size={15} /> Back</button>}
        </form>
      </section>
    </main>
  );
}
