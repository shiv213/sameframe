import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import path from "node:path";
import express from "express";
import { WebSocket, WebSocketServer } from "ws";
import { RoomStore } from "./roomStore.js";
import { isValidRoomId } from "../src/lib/roomId.js";

const PORT = Number(process.env.PORT) || 8787;
const app = express();
const server = createServer(app);
const rooms = new RoomStore();
const distPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist");

app.disable("x-powered-by");
app.get("/health", (_request, response) => response.json({ ok: true, rooms: rooms.rooms.size }));
if (process.env.NODE_ENV === "production") {
  app.use(express.static(distPath));
  app.use((_request, response) => response.sendFile(path.join(distPath, "index.html")));
}

const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 16 * 1024 });

function sendError(socket, message) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "error", message }));
}

wss.on("connection", (socket) => {
  const participant = { id: randomUUID(), socket, roomName: null, name: null, alive: true };
  socket.on("pong", () => { participant.alive = true; });

  socket.on("message", (data) => {
    try {
      const message = JSON.parse(data.toString());
      if (message.type === "join") {
        try {
          if (participant.roomName) throw new Error("You are already in a room.");
          const roomName = String(message.room || "");
          const name = String(message.name || "").trim().slice(0, 32);
          if (!isValidRoomId(roomName) || !name) throw new Error("Enter a valid room and name.");
          participant.name = name;
          const room = rooms.join(roomName, participant);
          participant.roomName = roomName;
          socket.send(JSON.stringify(rooms.snapshot(room, participant.id)));
          rooms.announceJoin(room, participant.id);
        } catch (error) {
          participant.roomName = null;
          participant.name = null;
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "join-rejected", message: error.message || "Unable to join that room." }));
          }
        }
        return;
      }

      if (!participant.roomName) throw new Error("Join a room first.");
      const room = rooms.rooms.get(participant.roomName);
      if (!room) throw new Error("That room no longer exists.");
      if (message.type === "set-file") rooms.setFile(room, participant.id, message.file);
      else if (message.type === "file-ready") rooms.markReady(room, participant.id, message.hash);
      else if (message.type === "set-permissions") rooms.setPermissions(room, participant.id, message.permissions);
      else if (message.type === "control") rooms.control(room, participant.id, message.playback);
      else if (message.type === "transfer-host") rooms.transferHost(room, participant.id, String(message.participantId || ""));
      else if (message.type === "kick") {
        const removedParticipant = rooms.kick(room, participant.id, String(message.participantId || ""));
        if (removedParticipant.socket.readyState === WebSocket.OPEN) {
          removedParticipant.socket.send(JSON.stringify({ type: "removed", message: "The host removed you from the room." }));
        }
        removedParticipant.roomName = null;
        removedParticipant.socket.close(4001, "Removed by host");
      }
      else throw new Error("Unknown room command.");
    } catch (error) {
      sendError(socket, error.message || "Something went wrong.");
    }
  });

  socket.on("close", () => {
    if (participant.roomName) rooms.leave(participant.roomName, participant.id);
  });
});

const heartbeat = setInterval(() => {
  for (const socket of wss.clients) {
    const participant = [...rooms.rooms.values()].flatMap((room) => [...room.participants.values()]).find((entry) => entry.socket === socket);
    if (participant && !participant.alive) {
      socket.terminate();
      continue;
    }
    if (participant) participant.alive = false;
    socket.ping();
  }
}, 30_000);

const syncTick = setInterval(() => rooms.tick(), 4_000);
wss.on("close", () => { clearInterval(heartbeat); clearInterval(syncTick); });

server.listen(PORT, () => console.log(`SameFrame listening on http://localhost:${PORT}`));
