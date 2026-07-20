import { useCallback, useEffect, useRef, useState } from "react";

function socketUrl() {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws`;
}

export function useRoomSocket({ room, name, onMessage, onDisconnect }) {
  const socketRef = useRef(null);
  const onMessageRef = useRef(onMessage);
  const onDisconnectRef = useRef(onDisconnect);
  const [connection, setConnection] = useState("connecting");

  useEffect(() => {
    onMessageRef.current = onMessage;
    onDisconnectRef.current = onDisconnect;
  }, [onMessage, onDisconnect]);

  useEffect(() => {
    if (!room || !name) return undefined;

    let closedByClient = false;
    const ws = new WebSocket(socketUrl());
    socketRef.current = ws;
    setConnection("connecting");

    ws.addEventListener("open", () => {
      setConnection("connected");
      ws.send(JSON.stringify({ type: "join", room, name }));
    });
    ws.addEventListener("message", (event) => {
      try {
        onMessageRef.current?.(JSON.parse(event.data));
      } catch {
        // Ignore malformed server frames.
      }
    });
    ws.addEventListener("close", () => {
      setConnection("disconnected");
      if (!closedByClient) onDisconnectRef.current?.();
    });
    ws.addEventListener("error", () => setConnection("disconnected"));

    return () => {
      closedByClient = true;
      ws.close();
      socketRef.current = null;
    };
  }, [room, name]);

  const send = useCallback((message) => {
    if (socketRef.current?.readyState !== WebSocket.OPEN) return false;
    socketRef.current.send(JSON.stringify(message));
    return true;
  }, []);

  return { connection, send };
}
