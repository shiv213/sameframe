import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import path from "node:path";
import express from "express";
import { WebSocket, WebSocketServer } from "ws";
import { RoomPersistence } from "./persistence.js";
import { isSafeDisplayName, RoomStore } from "./roomStore.js";
import { isValidRoomId } from "../src/lib/roomId.js";

const DEFAULT_PORT = Number(process.env.PORT) || 8787;
const SESSION_ID_PATTERN = /^[a-zA-Z0-9_-]{20,128}$/;
const ROOM_KEY_PATTERN = /^[a-zA-Z0-9_-]{24,128}$/;
const MAX_MESSAGES_PER_WINDOW = 300;
const MESSAGE_WINDOW_MS = 10_000;
const HEARTBEAT_INTERVAL_MS = 20_000;
const distPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist");

function hashRoomKey(roomKey) {
  if (!roomKey) return null;
  if (!ROOM_KEY_PATTERN.test(roomKey)) throw new Error("This private room link is invalid.");
  return createHash("sha256").update(roomKey).digest("hex");
}

function sameHash(left, right) {
  if (left === null || right === null) return left === right;
  if (!/^[a-f0-9]{64}$/i.test(left || "") || !/^[a-f0-9]{64}$/i.test(right || "")) return false;
  return timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

function allowedOriginsFromEnvironment() {
  return new Set(
    String(process.env.ALLOWED_ORIGINS || "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  );
}

export function isAllowedWebSocketOrigin(request, extraAllowedOrigins = new Set()) {
  const origin = request.headers.origin;
  if (!origin) return process.env.NODE_ENV !== "production";
  try {
    const parsed = new URL(origin);
    if (parsed.host === request.headers.host && (parsed.protocol === "http:" || parsed.protocol === "https:")) return true;
    return extraAllowedOrigins.has(parsed.origin);
  } catch {
    return false;
  }
}

function securityHeaders(_request, response, next) {
  const contentSecurityPolicy = [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' https://fonts.googleapis.com",
    "style-src-attr 'unsafe-inline'",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data:",
    "media-src 'self' blob:",
    "connect-src 'self' ws: wss: https:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ];
  if (process.env.NODE_ENV === "production") contentSecurityPolicy.push("upgrade-insecure-requests");
  response.setHeader("Content-Security-Policy", contentSecurityPolicy.join("; "));
  response.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  next();
}

function send(socket, message) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

function sendError(socket, message) {
  send(socket, { type: "error", message });
}

function messageAllowed(participant, now) {
  if (!participant.messageWindowStartedAt || now - participant.messageWindowStartedAt >= MESSAGE_WINDOW_MS) {
    participant.messageWindowStartedAt = now;
    participant.messageCount = 0;
  }
  participant.messageCount += 1;
  return participant.messageCount <= MAX_MESSAGES_PER_WINDOW;
}

export async function createSameFrameServer({
  port = DEFAULT_PORT,
  persistencePath = process.env.ROOM_STATE_PATH
    || (process.env.NODE_ENV === "production" ? path.resolve("data/rooms.json") : ""),
  hostGraceMs = Number(process.env.HOST_RECONNECT_GRACE_MS) || 15_000,
  participantRetentionMs = Number(process.env.PARTICIPANT_RETENTION_MS) || 120_000,
  roomRetentionMs = Number(process.env.ROOM_RETENTION_MS) || 6 * 60 * 60 * 1_000,
  now = () => Date.now(),
  allowedOrigins = allowedOriginsFromEnvironment(),
} = {}) {
  const persistence = new RoomPersistence(persistencePath);
  const rooms = new RoomStore({
    now,
    hostGraceMs,
    participantRetentionMs,
    roomRetentionMs,
    onChange: (snapshot) => persistence.schedule(snapshot),
  });
  rooms.restore(await persistence.load());

  const app = express();
  const server = createServer(app);
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 16 * 1024,
    perMessageDeflate: false,
  });
  const participantsBySocket = new Map();
  let heartbeatSequence = 0;
  let shuttingDown = false;

  app.disable("x-powered-by");
  app.use(securityHeaders);
  app.get("/health", (_request, response) => response.json({ ok: true }));
  if (process.env.NODE_ENV === "production") {
    app.use(express.static(distPath, {
      immutable: true,
      maxAge: "1y",
      setHeaders(response, filePath) {
        if (filePath.endsWith("index.html") || filePath.endsWith("service-worker.js") || filePath.endsWith("manifest.webmanifest")) {
          response.setHeader("Cache-Control", "no-cache, no-transform");
        }
      },
    }));
    app.use((_request, response) => {
      response.setHeader("Cache-Control", "no-cache, no-transform");
      response.sendFile(path.join(distPath, "index.html"));
    });
  }

  server.on("upgrade", (request, socket, head) => {
    let pathname = "";
    try {
      pathname = new URL(request.url, "http://sameframe.invalid").pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (shuttingDown || pathname !== "/ws" || !isAllowedWebSocketOrigin(request, allowedOrigins)) {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (webSocket) => wss.emit("connection", webSocket, request));
  });

  wss.on("connection", (socket) => {
    const participant = {
      id: randomUUID(),
      socket,
      roomName: null,
      name: null,
      alive: true,
      messageCount: 0,
      messageWindowStartedAt: now(),
    };
    participantsBySocket.set(socket, participant);
    socket.on("pong", () => { participant.alive = true; });

    socket.on("message", (data) => {
      try {
        if (!messageAllowed(participant, now())) {
          socket.close(1008, "Message rate exceeded");
          return;
        }
        const message = JSON.parse(data.toString());
        if (!message || typeof message.type !== "string") throw new Error("Invalid room command.");
        if (message.type === "heartbeat") {
          participant.alive = true;
          send(socket, {
            type: "heartbeat-ack",
            clientSentAt: Number.isFinite(message.sentAt) ? message.sentAt : null,
            serverTime: now(),
            sequence: ++heartbeatSequence,
          });
          return;
        }
        if (message.type === "join") {
          try {
            if (participant.roomName) throw new Error("You are already in a room.");
            const roomName = String(message.room || "");
            const name = String(message.name || "").trim();
            const sessionId = String(message.sessionId || "");
            const accessKeyHash = hashRoomKey(String(message.roomKey || ""));
            if (!isValidRoomId(roomName) || !isSafeDisplayName(name) || !SESSION_ID_PATTERN.test(sessionId)) {
              throw new Error("Enter a valid room and name.");
            }
            participant.name = name;
            participant.sessionId = sessionId;
            const existingRoom = rooms.rooms.get(roomName);
            if (existingRoom && !sameHash(existingRoom.accessKeyHash, accessKeyHash)) {
              throw new Error("This is a private room. Open its complete shared link.");
            }
            const resumed = rooms.resume(roomName, participant, { accessKeyHash });
            const room = resumed?.room || rooms.join(roomName, participant, { accessKeyHash });
            participant.roomName = roomName;
            send(socket, rooms.snapshot(room, participant.id));
            if (resumed?.previousSocket && resumed.previousSocket !== socket) {
              send(resumed.previousSocket, { type: "session-replaced" });
              resumed.previousSocket.close(4000, "Session resumed elsewhere");
            }
            if (!resumed) rooms.announceJoin(room, participant.id);
          } catch (error) {
            participant.roomName = null;
            participant.name = null;
            send(socket, { type: "join-rejected", message: error.message || "Unable to join that room." });
          }
          return;
        }

        if (!participant.roomName) throw new Error("Join a room first.");
        const room = rooms.rooms.get(participant.roomName);
        if (!room) throw new Error("That room no longer exists.");
        if (message.type === "leave") {
          rooms.leave(participant.roomName, participant.id, { explicit: true });
          participant.roomName = null;
          socket.close(1000, "Left room");
        } else if (message.type === "set-file") {
          rooms.setFile(room, participant.id, message.file);
        } else if (message.type === "file-ready") {
          rooms.markReady(room, participant.id, message.hash);
        } else if (message.type === "set-permissions") {
          rooms.setPermissions(room, participant.id, message.permissions);
        } else if (message.type === "control") {
          rooms.control(room, participant.id, message.playback);
        } else if (message.type === "transfer-host") {
          rooms.transferHost(room, participant.id, String(message.participantId || ""));
        } else if (message.type === "kick") {
          const removedParticipant = rooms.kick(room, participant.id, String(message.participantId || ""));
          send(removedParticipant.socket, { type: "removed", message: "The host removed you from the room." });
          removedParticipant.roomName = null;
          removedParticipant.socket?.close(4001, "Removed by host");
        } else {
          throw new Error("Unknown room command.");
        }
      } catch (error) {
        sendError(socket, error.message || "Something went wrong.");
      }
    });

    socket.on("close", () => {
      participantsBySocket.delete(socket);
      if (!participant.roomName) return;
      const current = rooms.rooms.get(participant.roomName)?.participants.get(participant.id);
      if (current === participant && current.socket === socket) rooms.disconnect(participant.roomName, participant.id);
    });
  });

  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      const participant = participantsBySocket.get(socket);
      if (participant && !participant.alive) {
        socket.terminate();
        continue;
      }
      if (participant) participant.alive = false;
      socket.ping();
    }
  }, HEARTBEAT_INTERVAL_MS);
  heartbeat.unref?.();

  const syncTick = setInterval(() => rooms.tick(), 2_000);
  syncTick.unref?.();

  async function listen() {
    if (server.listening) return server.address();
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, () => {
        server.off("error", reject);
        resolve();
      });
    });
    return server.address();
  }

  async function close({ restart = false } = {}) {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(heartbeat);
    clearInterval(syncTick);
    await persistence.close();
    for (const socket of wss.clients) {
      send(socket, { type: "service-restart", retryAfter: 250 });
      socket.close(restart ? 1012 : 1001, restart ? "Service restart" : "Server closing");
    }
    await new Promise((resolve) => {
      if (!server.listening) {
        resolve();
        return;
      }
      server.close(() => resolve());
      setTimeout(resolve, 5_000).unref?.();
    });
    wss.close();
  }

  return { app, server, wss, rooms, persistence, listen, close };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const runtime = await createSameFrameServer();
  const address = await runtime.listen();
  console.log(`SameFrame listening on http://localhost:${address.port}`);
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.once(signal, async () => {
      await runtime.close({ restart: signal === "SIGTERM" });
      process.exit(0);
    });
  }
}
