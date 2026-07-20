import { useCallback, useEffect, useRef, useState } from "react";
import {
  HEARTBEAT_INTERVAL_MS,
  HEARTBEAT_TIMEOUT_MS,
  reconnectDelay,
} from "../lib/reconnect";
import { getRoomSessionId } from "../lib/roomSession";

const REPLACEABLE_MESSAGES = new Set(["control", "file-ready", "set-permissions"]);

function socketUrl() {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws`;
}

function queueMessage(outbox, message) {
  if (REPLACEABLE_MESSAGES.has(message.type)) {
    const existing = outbox.findIndex((entry) => entry.type === message.type);
    if (existing >= 0) outbox.splice(existing, 1);
  }
  outbox.push(message);
  if (outbox.length > 50) outbox.shift();
}

export function useRoomSocket({ room, name, roomKey = "", onMessage }) {
  const socketRef = useRef(null);
  const onMessageRef = useRef(onMessage);
  const reconnectTimerRef = useRef(null);
  const socketTimerCleanupRef = useRef(() => {});
  const attemptRef = useRef(0);
  const clockSamplesRef = useRef(0);
  const joinedRef = useRef(false);
  const outboxRef = useRef([]);
  const [connection, setConnection] = useState("connecting");
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [roundTripMs, setRoundTripMs] = useState(null);
  const [reconnectAttempt, setReconnectAttempt] = useState(0);

  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  useEffect(() => {
    if (!room || !name) return undefined;

    let disposed = false;
    let superseded = false;
    let requestedReconnectDelay = null;
    const sessionId = getRoomSessionId(room, name);
    clockSamplesRef.current = 0;

    function clearReconnectTimer() {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    function flushOutbox(ws) {
      while (outboxRef.current.length && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(outboxRef.current.shift()));
      }
    }

    function scheduleReconnect(connect) {
      if (disposed || reconnectTimerRef.current) return;
      joinedRef.current = false;
      setConnection("reconnecting");
      if (navigator.onLine === false) return;
      const delay = reconnectDelay(attemptRef.current);
      attemptRef.current += 1;
      setReconnectAttempt(attemptRef.current);
      reconnectTimerRef.current = window.setTimeout(() => {
        reconnectTimerRef.current = null;
        connect();
      }, delay);
    }

    function connect() {
      if (disposed || (socketRef.current && socketRef.current.readyState !== WebSocket.CLOSED)) return;

      clearReconnectTimer();
      setConnection(attemptRef.current ? "reconnecting" : "connecting");
      const ws = new WebSocket(socketUrl());
      socketRef.current = ws;
      joinedRef.current = false;
      let lastMessageAt = Date.now();
      let heartbeatTimer = null;
      let watchdogTimer = null;

      function clearSocketTimers() {
        window.clearInterval(heartbeatTimer);
        window.clearInterval(watchdogTimer);
      }
      socketTimerCleanupRef.current = clearSocketTimers;

      ws.addEventListener("open", () => {
        lastMessageAt = Date.now();
        ws.send(JSON.stringify({ type: "join", room, name, roomKey, sessionId }));
        ws.send(JSON.stringify({ type: "heartbeat", sentAt: Date.now() }));
        heartbeatTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "heartbeat", sentAt: Date.now() }));
        }, HEARTBEAT_INTERVAL_MS);
        watchdogTimer = window.setInterval(() => {
          if (Date.now() - lastMessageAt > HEARTBEAT_TIMEOUT_MS && ws.readyState === WebSocket.OPEN) {
            ws.close(4000, "Heartbeat timeout");
          }
        }, HEARTBEAT_INTERVAL_MS);
      });

      ws.addEventListener("message", (event) => {
        lastMessageAt = Date.now();
        try {
          const message = JSON.parse(event.data);
          if (message.type === "heartbeat-ack") {
            if (Number.isFinite(message.clientSentAt) && Number.isFinite(message.serverTime)) {
              const receivedAt = Date.now();
              const rtt = Math.max(0, receivedAt - message.clientSentAt);
              const offset = message.serverTime - (message.clientSentAt + rtt / 2);
              const firstSample = clockSamplesRef.current === 0;
              setRoundTripMs((current) => firstSample || current === null ? rtt : Math.round((current * 0.7) + (rtt * 0.3)));
              setClockOffsetMs((current) => firstSample ? Math.round(offset) : Math.round((current * 0.7) + (offset * 0.3)));
              clockSamplesRef.current += 1;
            }
            return;
          }
          if (message.type === "service-restart") {
            requestedReconnectDelay = Number.isFinite(message.retryAfter) ? Math.max(0, message.retryAfter) : 0;
            setConnection("reconnecting");
            return;
          }
          if (message.type === "session-replaced") {
            superseded = true;
            setConnection("replaced");
            return;
          }
          if (message.type === "snapshot") {
            joinedRef.current = true;
            attemptRef.current = 0;
            setReconnectAttempt(0);
            setConnection("connected");
            onMessageRef.current?.(message);
            flushOutbox(ws);
            return;
          }
          onMessageRef.current?.(message);
        } catch {
          // Ignore malformed server frames.
        }
      });

      ws.addEventListener("close", () => {
        clearSocketTimers();
        if (socketRef.current !== ws) return;
        socketRef.current = null;
        if (!disposed && !superseded) {
          joinedRef.current = false;
          if (requestedReconnectDelay !== null) {
            reconnectTimerRef.current = window.setTimeout(() => {
              reconnectTimerRef.current = null;
              requestedReconnectDelay = null;
              connect();
            }, requestedReconnectDelay);
          } else {
            scheduleReconnect(connect);
          }
        }
      });

      ws.addEventListener("error", () => {
        if (!disposed) setConnection("reconnecting");
      });
    }

    function reconnectNow() {
      if (disposed || socketRef.current?.readyState === WebSocket.OPEN) return;
      clearReconnectTimer();
      attemptRef.current = 0;
      connect();
    }

    function disconnectOffline() {
      if (disposed) return;
      setConnection("reconnecting");
      socketRef.current?.close(4000, "Browser offline");
    }

    connect();
    window.addEventListener("online", reconnectNow);
    window.addEventListener("offline", disconnectOffline);
    document.addEventListener("visibilitychange", reconnectNow);

    return () => {
      disposed = true;
      window.removeEventListener("online", reconnectNow);
      window.removeEventListener("offline", disconnectOffline);
      document.removeEventListener("visibilitychange", reconnectNow);
      clearReconnectTimer();
      socketTimerCleanupRef.current();
      joinedRef.current = false;
      outboxRef.current = [];
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [room, name, roomKey]);

  const send = useCallback((message) => {
    if (joinedRef.current && socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify(message));
      return true;
    }
    queueMessage(outboxRef.current, message);
    return false;
  }, []);

  return { connection, send, clockOffsetMs, roundTripMs, reconnectAttempt };
}
