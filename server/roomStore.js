const MAX_PARTICIPANTS = 20;

function normalizedName(name) {
  return name.trim().normalize("NFKC").toLocaleLowerCase("en-US");
}

function publicParticipant(participant) {
  return { id: participant.id, name: participant.name, ready: participant.ready };
}

function activityParticipant(participant) {
  return participant ? { id: participant.id, name: participant.name } : null;
}

export class RoomStore {
  constructor() {
    this.rooms = new Map();
  }

  getOrCreate(roomName) {
    if (!this.rooms.has(roomName)) {
      this.rooms.set(roomName, {
        name: roomName,
        hostId: null,
        participants: new Map(),
        file: null,
        permissions: "host",
        playback: { paused: true, time: 0, updatedAt: Date.now() },
      });
    }
    return this.rooms.get(roomName);
  }

  join(roomName, participant) {
    const room = this.getOrCreate(roomName);
    if (room.participants.size >= MAX_PARTICIPANTS) throw new Error("This room is full.");
    const requestedName = normalizedName(participant.name);
    const duplicateName = [...room.participants.values()].some((entry) => normalizedName(entry.name) === requestedName);
    if (duplicateName) throw new Error("That name is already in this room. Choose another.");
    participant.ready = false;
    participant.joinedAt = Date.now();
    room.participants.set(participant.id, participant);
    if (!room.hostId) room.hostId = participant.id;
    this.broadcastState(room);
    return room;
  }

  snapshot(room, selfId) {
    return {
      type: "snapshot",
      selfId,
      hostId: room.hostId,
      participants: [...room.participants.values()].map(publicParticipant),
      file: room.file,
      permissions: room.permissions,
      playback: room.playback,
    };
  }

  broadcast(room, message) {
    const payload = JSON.stringify(message);
    for (const participant of room.participants.values()) {
      if (participant.socket.readyState === 1) participant.socket.send(payload);
    }
  }

  broadcastState(room) {
    this.broadcast(room, {
      type: "room-state",
      hostId: room.hostId,
      participants: [...room.participants.values()].map(publicParticipant),
      file: room.file,
      permissions: room.permissions,
      playback: room.playback,
    });
  }

  announceJoin(room, participantId) {
    const participant = room.participants.get(participantId);
    if (participant) this.broadcast(room, { type: "activity", kind: "joined", actor: activityParticipant(participant) });
  }

  setFile(room, participantId, file) {
    if (participantId !== room.hostId) throw new Error("Only the host can choose the room’s video.");
    const name = String(file?.name || "").trim().replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 180);
    if (!file || !name || !/^[a-f0-9]{64}$/.test(file.hash) || !Number.isFinite(file.size) || !Number.isFinite(file.duration)) {
      throw new Error("Invalid file details.");
    }
    room.file = {
      hash: file.hash,
      size: file.size,
      duration: file.duration,
      name,
      version: (room.file?.version || 0) + 1,
    };
    room.playback = { paused: true, time: 0, updatedAt: Date.now() };
    for (const participant of room.participants.values()) participant.ready = false;
    this.broadcast(room, { type: "expected-file", file: room.file, playback: room.playback });
    this.broadcastState(room);
  }

  markReady(room, participantId, hash) {
    const participant = room.participants.get(participantId);
    if (!participant) return;
    participant.ready = Boolean(room.file && hash === room.file.hash);
    this.broadcastState(room);
  }

  setPermissions(room, participantId, permissions) {
    if (participantId !== room.hostId) throw new Error("Only the host can change playback controls.");
    if (!new Set(["host", "everyone"]).has(permissions)) throw new Error("Invalid playback permission.");
    room.permissions = permissions;
    this.broadcastState(room);
  }

  control(room, participantId, playback) {
    const participant = room.participants.get(participantId);
    const authorized = participantId === room.hostId || room.permissions === "everyone";
    if (!participant?.ready || !authorized) throw new Error("You cannot control playback right now.");
    if (!playback || typeof playback.paused !== "boolean" || !Number.isFinite(playback.time)) throw new Error("Invalid playback command.");
    const wasPaused = room.playback.paused;
    room.playback = {
      paused: playback.paused,
      time: Math.max(0, Math.min(playback.time, room.file?.duration || playback.time)),
      updatedAt: Date.now(),
    };
    this.broadcast(room, { type: "playback", playback: room.playback });
    if (wasPaused !== room.playback.paused) {
      this.broadcast(room, {
        type: "activity",
        kind: room.playback.paused ? "paused" : "played",
        actor: activityParticipant(participant),
      });
    }
  }

  transferHost(room, participantId, targetId) {
    if (participantId !== room.hostId) throw new Error("Only the host can transfer hosting.");
    if (targetId === participantId) throw new Error("You are already the host.");
    const actor = room.participants.get(participantId);
    const target = room.participants.get(targetId);
    if (!target) throw new Error("That person is no longer in the room.");
    room.hostId = target.id;
    this.broadcastState(room);
    this.broadcast(room, {
      type: "activity",
      kind: "host-transferred",
      actor: activityParticipant(actor),
      target: activityParticipant(target),
    });
  }

  kick(room, participantId, targetId) {
    if (participantId !== room.hostId) throw new Error("Only the host can remove people.");
    if (targetId === participantId) throw new Error("Leave the room instead.");
    const actor = room.participants.get(participantId);
    const target = room.participants.get(targetId);
    if (!target) throw new Error("That person is no longer in the room.");
    room.participants.delete(targetId);
    this.broadcastState(room);
    this.broadcast(room, {
      type: "activity",
      kind: "removed",
      actor: activityParticipant(actor),
      target: activityParticipant(target),
    });
    return target;
  }

  leave(roomName, participantId) {
    const room = this.rooms.get(roomName);
    if (!room) return;
    const participant = room.participants.get(participantId);
    if (!participant) return;
    const wasHost = room.hostId === participantId;
    room.participants.delete(participantId);
    if (room.participants.size === 0) {
      this.rooms.delete(roomName);
      return;
    }
    if (wasHost) {
      room.hostId = [...room.participants.values()].sort((a, b) => a.joinedAt - b.joinedAt)[0].id;
    }
    this.broadcastState(room);
    this.broadcast(room, { type: "activity", kind: "left", actor: activityParticipant(participant) });
    if (wasHost) {
      this.broadcast(room, {
        type: "activity",
        kind: "host-transferred",
        actor: activityParticipant(participant),
        target: activityParticipant(room.participants.get(room.hostId)),
      });
    }
  }

  tick() {
    for (const room of this.rooms.values()) {
      if (room.playback.paused) continue;
      const now = Date.now();
      const currentTime = room.playback.time + (now - room.playback.updatedAt) / 1000;
      if (room.file && currentTime >= room.file.duration) {
        room.playback = { paused: true, time: room.file.duration, updatedAt: now };
      }
      this.broadcast(room, { type: "playback", playback: room.playback });
    }
  }
}
