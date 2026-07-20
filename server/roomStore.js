const MAX_PARTICIPANTS = 20;
const MAX_FILE_SIZE = Number.MAX_SAFE_INTEGER;
const MAX_DURATION_SECONDS = 14 * 24 * 60 * 60;
const PLAYBACK_RATES = new Set([0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]);

function normalizedName(name) {
  return String(name || "").trim().normalize("NFKC").toLocaleLowerCase("en-US");
}

function publicParticipant(participant) {
  return {
    id: participant.id,
    name: participant.name,
    ready: participant.ready,
    connected: participant.connected !== false,
    disconnectedAt: participant.disconnectedAt || null,
  };
}

function activityParticipant(participant) {
  return participant ? { id: participant.id, name: participant.name } : null;
}

function validPlayback(playback, now) {
  const rate = PLAYBACK_RATES.has(playback?.rate) ? playback.rate : 1;
  return {
    paused: playback?.paused !== false,
    time: Number.isFinite(playback?.time) ? Math.max(0, playback.time) : 0,
    rate,
    updatedAt: Number.isFinite(playback?.updatedAt) ? playback.updatedAt : now,
    revision: Number.isSafeInteger(playback?.revision) ? Math.max(0, playback.revision) : 0,
  };
}

export function isSafeDisplayName(name) {
  const value = String(name || "").trim();
  if (!value || value.length > 32) return false;
  if (/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value)) return false;
  return /\p{L}|\p{N}/u.test(value);
}

export class RoomStore {
  constructor({
    now = () => Date.now(),
    onChange = () => {},
    hostGraceMs = 15_000,
    participantRetentionMs = 120_000,
    roomRetentionMs = 6 * 60 * 60 * 1_000,
  } = {}) {
    this.rooms = new Map();
    this.now = now;
    this.onChange = onChange;
    this.hostGraceMs = hostGraceMs;
    this.participantRetentionMs = participantRetentionMs;
    this.roomRetentionMs = roomRetentionMs;
  }

  changed() {
    this.onChange(this.serialize());
  }

  getOrCreate(roomName, accessKeyHash = null) {
    if (!this.rooms.has(roomName)) {
      const now = this.now();
      this.rooms.set(roomName, {
        name: roomName,
        hostId: null,
        participants: new Map(),
        file: null,
        permissions: "host",
        playback: validPlayback(null, now),
        accessKeyHash,
        emptySince: null,
      });
    }
    return this.rooms.get(roomName);
  }

  join(roomName, participant, { accessKeyHash = null } = {}) {
    const room = this.getOrCreate(roomName, accessKeyHash);
    if (room.accessKeyHash !== accessKeyHash) {
      throw new Error("This is a private room. Open its complete shared link.");
    }
    if (room.participants.size >= MAX_PARTICIPANTS) throw new Error("This room is full.");
    if (!isSafeDisplayName(participant.name)) throw new Error("Enter a valid display name.");
    const requestedName = normalizedName(participant.name);
    const duplicateName = [...room.participants.values()].some((entry) => normalizedName(entry.name) === requestedName);
    if (duplicateName) throw new Error("That name is already in this room. Choose another.");
    participant.ready = false;
    participant.joinedAt = this.now();
    participant.connected = true;
    participant.disconnectedAt = null;
    room.emptySince = null;
    room.participants.set(participant.id, participant);
    if (!room.hostId) room.hostId = participant.id;
    this.broadcastState(room);
    this.changed();
    return room;
  }

  resume(roomName, participant, { accessKeyHash = null } = {}) {
    const room = this.rooms.get(roomName);
    if (!room || !participant.sessionId) return null;
    if (room.accessKeyHash !== accessKeyHash) {
      throw new Error("This is a private room. Open its complete shared link.");
    }
    const existing = [...room.participants.values()].find((entry) => entry.sessionId === participant.sessionId);
    if (!existing) return null;
    if (normalizedName(existing.name) !== normalizedName(participant.name)) {
      throw new Error("This saved room session belongs to another name.");
    }

    const previousSocket = existing.socket || null;
    existing.roomName = null;
    participant.id = existing.id;
    participant.name = existing.name;
    participant.ready = existing.ready;
    participant.joinedAt = existing.joinedAt;
    participant.roomName = roomName;
    participant.connected = true;
    participant.disconnectedAt = null;
    room.emptySince = null;
    room.participants.set(participant.id, participant);
    if (!room.hostId) room.hostId = participant.id;
    this.broadcastState(room);
    this.changed();
    return { room, previousSocket };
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
      hostTransferAt: this.hostTransferAt(room),
      serverTime: this.now(),
    };
  }

  broadcast(room, message) {
    const payload = JSON.stringify({ ...message, serverTime: message.serverTime ?? this.now() });
    for (const participant of room.participants.values()) {
      if (participant.socket?.readyState === 1) participant.socket.send(payload);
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
      hostTransferAt: this.hostTransferAt(room),
    });
  }

  announceJoin(room, participantId) {
    const participant = room.participants.get(participantId);
    if (participant) this.broadcast(room, { type: "activity", kind: "joined", actor: activityParticipant(participant) });
  }

  setFile(room, participantId, file) {
    if (participantId !== room.hostId) throw new Error("Only the host can choose the room’s video.");
    const name = String(file?.name || "").trim().replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 180);
    if (
      !file
      || !name
      || !/^[a-f0-9]{64}$/.test(file.hash)
      || !Number.isSafeInteger(file.size)
      || file.size < 0
      || file.size > MAX_FILE_SIZE
      || !Number.isFinite(file.duration)
      || file.duration <= 0
      || file.duration > MAX_DURATION_SECONDS
    ) {
      throw new Error("Invalid file details.");
    }
    room.file = {
      hash: file.hash,
      size: file.size,
      duration: file.duration,
      name,
      version: (room.file?.version || 0) + 1,
    };
    room.playback = validPlayback({ revision: (room.playback?.revision || 0) + 1 }, this.now());
    for (const participant of room.participants.values()) participant.ready = false;
    this.broadcast(room, { type: "expected-file", file: room.file, playback: room.playback });
    this.broadcastState(room);
    this.changed();
  }

  markReady(room, participantId, hash) {
    const participant = room.participants.get(participantId);
    if (!participant) return;
    participant.ready = Boolean(room.file && hash === room.file.hash);
    this.broadcastState(room);
    this.changed();
  }

  setPermissions(room, participantId, permissions) {
    if (participantId !== room.hostId) throw new Error("Only the host can change playback controls.");
    if (permissions !== "host" && permissions !== "everyone") throw new Error("Invalid playback permission.");
    room.permissions = permissions;
    this.broadcastState(room);
    this.changed();
  }

  control(room, participantId, playback) {
    const participant = room.participants.get(participantId);
    const authorized = participantId === room.hostId || room.permissions === "everyone";
    if (!participant?.ready || !authorized) throw new Error("You cannot control playback right now.");
    if (!playback || typeof playback.paused !== "boolean" || !Number.isFinite(playback.time)) {
      throw new Error("Invalid playback command.");
    }
    const rate = playback.rate ?? room.playback.rate ?? 1;
    if (!PLAYBACK_RATES.has(rate)) throw new Error("Invalid playback speed.");
    const wasPaused = room.playback.paused;
    room.playback = {
      paused: playback.paused,
      time: Math.max(0, Math.min(playback.time, room.file?.duration || playback.time)),
      rate,
      updatedAt: this.now(),
      revision: (room.playback.revision || 0) + 1,
    };
    this.broadcast(room, { type: "playback", playback: room.playback });
    if (wasPaused !== room.playback.paused) {
      this.broadcast(room, {
        type: "activity",
        kind: room.playback.paused ? "paused" : "played",
        actor: activityParticipant(participant),
      });
    }
    this.changed();
  }

  transferHost(room, participantId, targetId) {
    if (participantId !== room.hostId) throw new Error("Only the host can transfer hosting.");
    if (targetId === participantId) throw new Error("You are already the host.");
    const actor = room.participants.get(participantId);
    const target = room.participants.get(targetId);
    if (!target?.connected) throw new Error("That person is not connected.");
    room.hostId = target.id;
    this.broadcastState(room);
    this.broadcast(room, {
      type: "activity",
      kind: "host-transferred",
      actor: activityParticipant(actor),
      target: activityParticipant(target),
    });
    this.changed();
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
    this.changed();
    return target;
  }

  disconnect(roomName, participantId) {
    const room = this.rooms.get(roomName);
    const participant = room?.participants.get(participantId);
    if (!room || !participant || participant.connected === false) return;
    participant.connected = false;
    participant.disconnectedAt = this.now();
    participant.socket = null;
    this.broadcastState(room);
    this.changed();
  }

  leave(roomName, participantId, { explicit = false } = {}) {
    const room = this.rooms.get(roomName);
    if (!room) return;
    const participant = room.participants.get(participantId);
    if (!participant) return;
    const wasHost = room.hostId === participantId;
    room.participants.delete(participantId);
    if (room.participants.size === 0) {
      if (explicit) this.rooms.delete(roomName);
      else {
        room.hostId = null;
        room.emptySince = this.now();
      }
      this.changed();
      return;
    }
    if (wasHost && !this.assignNextHost(room, participant)) {
      room.hostId = [...room.participants.values()].sort((left, right) => left.joinedAt - right.joinedAt)[0]?.id || null;
    }
    this.broadcastState(room);
    this.broadcast(room, { type: "activity", kind: "left", actor: activityParticipant(participant) });
    this.changed();
  }

  hostTransferAt(room) {
    const host = room.participants.get(room.hostId);
    const hasConnectedAlternative = [...room.participants.values()].some((participant) => (
      participant.id !== room.hostId && participant.connected
    ));
    if (!host || host.connected !== false || !hasConnectedAlternative) return null;
    return host.disconnectedAt + this.hostGraceMs;
  }

  assignNextHost(room, previousHost) {
    const nextHost = [...room.participants.values()]
      .filter((participant) => participant.connected)
      .sort((left, right) => left.joinedAt - right.joinedAt)[0];
    if (!nextHost) return false;
    room.hostId = nextHost.id;
    this.broadcast(room, {
      type: "activity",
      kind: "host-transferred",
      actor: activityParticipant(previousHost),
      target: activityParticipant(nextHost),
    });
    return true;
  }

  tick() {
    const now = this.now();
    for (const room of this.rooms.values()) {
      if (!room.playback.paused) {
        const currentTime = room.playback.time + ((now - room.playback.updatedAt) / 1000) * room.playback.rate;
        if (room.file && currentTime >= room.file.duration) {
          room.playback = {
            ...room.playback,
            paused: true,
            time: room.file.duration,
            updatedAt: now,
            revision: (room.playback.revision || 0) + 1,
          };
          this.changed();
        }
        this.broadcast(room, { type: "playback", playback: room.playback });
      }

      const host = room.participants.get(room.hostId);
      const transferAt = this.hostTransferAt(room);
      if (transferAt && now >= transferAt && this.assignNextHost(room, host)) {
        this.broadcastState(room);
        this.changed();
      }

      for (const participant of [...room.participants.values()]) {
        if (participant.connected === false && now - participant.disconnectedAt >= this.participantRetentionMs) {
          this.leave(room.name, participant.id);
        }
      }
    }

    for (const [roomName, room] of this.rooms) {
      if (room.emptySince && now - room.emptySince >= this.roomRetentionMs) {
        this.rooms.delete(roomName);
        this.changed();
      }
    }
  }

  serialize() {
    return {
      version: 1,
      savedAt: this.now(),
      rooms: [...this.rooms.values()].map((room) => ({
        name: room.name,
        hostId: room.hostId,
        file: room.file,
        permissions: room.permissions,
        playback: room.playback,
        accessKeyHash: room.accessKeyHash,
        emptySince: room.emptySince,
        participants: [...room.participants.values()].map((participant) => ({
          id: participant.id,
          name: participant.name,
          sessionId: participant.sessionId,
          ready: participant.ready,
          joinedAt: participant.joinedAt,
          connected: false,
          disconnectedAt: participant.disconnectedAt || this.now(),
        })),
      })),
    };
  }

  restore(snapshot) {
    if (snapshot?.version !== 1 || !Array.isArray(snapshot.rooms)) return;
    const now = this.now();
    for (const saved of snapshot.rooms) {
      if (!saved?.name || this.rooms.has(saved.name)) continue;
      const participants = new Map();
      for (const participant of saved.participants || []) {
        if (!participant?.id || !participant.sessionId || !isSafeDisplayName(participant.name)) continue;
        participants.set(participant.id, {
          ...participant,
          socket: null,
          roomName: saved.name,
          connected: false,
          disconnectedAt: now,
        });
      }
      const room = {
        name: saved.name,
        hostId: participants.has(saved.hostId) ? saved.hostId : null,
        participants,
        file: saved.file || null,
        permissions: saved.permissions === "everyone" ? "everyone" : "host",
        playback: validPlayback(saved.playback, now),
        accessKeyHash: saved.accessKeyHash || null,
        emptySince: saved.emptySince || (participants.size ? null : now),
      };
      this.rooms.set(room.name, room);
    }
  }
}
