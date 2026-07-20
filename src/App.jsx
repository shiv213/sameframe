import { useEffect, useState } from "react";
import { JoinScreen } from "./components/JoinScreen";
import { RoomScreen } from "./components/RoomScreen";
import { roomIdFromPathname, roomKeyFromHash, roomUrlPath } from "./lib/roomId";
import { clearSavedIdentity, loadSavedIdentity, saveIdentity } from "./lib/roomSession";

export default function App() {
  const initialRoom = roomIdFromPathname(window.location.pathname);
  const initialRoomKey = roomKeyFromHash(window.location.hash);
  const [identity, setIdentity] = useState(() => loadSavedIdentity(initialRoom, undefined, initialRoomKey));
  const [joinRetry, setJoinRetry] = useState(() => ({ room: initialRoom, roomKey: initialRoomKey, error: "" }));

  useEffect(() => {
    function followLocation() {
      const room = roomIdFromPathname(window.location.pathname);
      const roomKey = roomKeyFromHash(window.location.hash);
      setIdentity(loadSavedIdentity(room, undefined, roomKey));
      setJoinRetry({ room, roomKey, error: "" });
    }
    window.addEventListener("popstate", followLocation);
    return () => window.removeEventListener("popstate", followLocation);
  }, []);

  function joinRoom(nextIdentity) {
    setJoinRetry({ room: nextIdentity.room, roomKey: nextIdentity.roomKey || "", error: "" });
    window.history.pushState(null, "", roomUrlPath(nextIdentity.room, nextIdentity.roomKey));
    saveIdentity(nextIdentity);
    setIdentity(nextIdentity);
  }

  function leaveRoom() {
    clearSavedIdentity();
    window.history.pushState(null, "", "/");
    setJoinRetry({ room: "", roomKey: "", error: "" });
    setIdentity(null);
  }

  return identity ? (
    <RoomScreen
      identity={identity}
      onLeave={leaveRoom}
      onJoinRejected={(message) => {
        clearSavedIdentity();
        setJoinRetry({ room: identity.room, roomKey: identity.roomKey || "", error: message });
        setIdentity(null);
      }}
    />
  ) : (
    <JoinScreen
      initialRoom={joinRetry.room}
      initialRoomKey={joinRetry.roomKey}
      initialError={joinRetry.error}
      onJoin={joinRoom}
    />
  );
}
