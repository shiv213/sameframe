import { useEffect, useState } from "react";
import { JoinScreen } from "./components/JoinScreen";
import { RoomScreen } from "./components/RoomScreen";
import { roomIdFromPathname, roomPath } from "./lib/roomId";

export default function App() {
  const [identity, setIdentity] = useState(null);
  const [joinRetry, setJoinRetry] = useState(() => ({ room: roomIdFromPathname(window.location.pathname), error: "" }));

  useEffect(() => {
    function followLocation() {
      setIdentity(null);
      setJoinRetry({ room: roomIdFromPathname(window.location.pathname), error: "" });
    }
    window.addEventListener("popstate", followLocation);
    return () => window.removeEventListener("popstate", followLocation);
  }, []);

  function joinRoom(nextIdentity) {
    setJoinRetry({ room: nextIdentity.room, error: "" });
    window.history.pushState(null, "", roomPath(nextIdentity.room));
    setIdentity(nextIdentity);
  }

  function leaveRoom() {
    window.history.pushState(null, "", "/");
    setJoinRetry({ room: "", error: "" });
    setIdentity(null);
  }

  return identity ? (
    <RoomScreen
      identity={identity}
      onLeave={leaveRoom}
      onJoinRejected={(message) => {
        setJoinRetry({ room: identity.room, error: message });
        setIdentity(null);
      }}
    />
  ) : (
    <JoinScreen initialRoom={joinRetry.room} initialError={joinRetry.error} onJoin={joinRoom} />
  );
}
