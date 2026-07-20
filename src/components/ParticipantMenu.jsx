import { useEffect, useRef, useState } from "react";
import { Crown, UserX, Users } from "lucide-react";

export function ParticipantMenu({ participants, selfId, hostId, isHost, onTransferHost, onKick }) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function closeFromOutside(event) {
      if (!menuRef.current?.contains(event.target)) setOpen(false);
    }
    function closeFromKeyboard(event) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", closeFromOutside);
    window.addEventListener("keydown", closeFromKeyboard);
    return () => {
      document.removeEventListener("pointerdown", closeFromOutside);
      window.removeEventListener("keydown", closeFromKeyboard);
    };
  }, [open]);

  const orderedParticipants = [...participants].sort((left, right) => {
    if (left.id === hostId) return -1;
    if (right.id === hostId) return 1;
    return left.name.localeCompare(right.name);
  });

  return (
    <div className={`participants-menu ${open ? "participants-menu-open" : ""}`} ref={menuRef}>
      <button
        className="people-count"
        type="button"
        aria-label={`${participants.length} ${participants.length === 1 ? "person" : "people"} in room`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <Users size={16} /> {participants.length}
      </button>
      <section className="participants-popover" role="dialog" aria-label="People in room">
        <div className="participants-popover-title">People · {participants.length}</div>
        <ul>
          {orderedParticipants.map((participant) => {
            const participantIsHost = participant.id === hostId;
            const isSelf = participant.id === selfId;
            return (
              <li key={participant.id}>
                <span className="participant-avatar" aria-hidden="true">{participant.name.slice(0, 1).toUpperCase()}</span>
                <span className="participant-details">
                  <strong>{participant.name}{isSelf ? " (you)" : ""}</strong>
                  <small>{participant.ready ? "Ready" : "Selecting video"}</small>
                </span>
                {participantIsHost && <Crown className="host-crown" size={15} aria-label="Host" />}
                {isHost && !isSelf && (
                  <span className="participant-actions">
                    <button type="button" title={`Make ${participant.name} host`} aria-label={`Make ${participant.name} host`} onClick={() => onTransferHost(participant.id)}><Crown size={14} /></button>
                    <button className="kick-person" type="button" title={`Remove ${participant.name}`} aria-label={`Remove ${participant.name}`} onClick={() => onKick(participant.id)}><UserX size={14} /></button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
