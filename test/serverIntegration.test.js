import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { WebSocket } from "ws";
import { createSameFrameServer, isAllowedWebSocketOrigin } from "../server/index.js";

function websocketClient(url, origin) {
  const messages = [];
  const waiters = [];
  const socket = new WebSocket(url, { origin });
  socket.on("message", (payload) => {
    const message = JSON.parse(payload.toString());
    messages.push(message);
    for (const waiter of [...waiters]) {
      if (waiter.predicate(message)) {
        waiters.splice(waiters.indexOf(waiter), 1);
        clearTimeout(waiter.timer);
        waiter.resolve(message);
      }
    }
  });
  function waitFor(predicate, timeoutMs = 2_000) {
    const existing = messages.find(predicate);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const waiter = {
        predicate,
        resolve,
        timer: setTimeout(() => {
          waiters.splice(waiters.indexOf(waiter), 1);
          reject(new Error("Timed out waiting for WebSocket message."));
        }, timeoutMs),
      };
      waiters.push(waiter);
    });
  }
  return {
    socket,
    messages,
    waitFor,
    async open() {
      if (socket.readyState === WebSocket.OPEN) return;
      await new Promise((resolve, reject) => {
        socket.once("open", resolve);
        socket.once("error", reject);
      });
    },
    send(message) {
      socket.send(JSON.stringify(message));
    },
    async close() {
      if (socket.readyState >= WebSocket.CLOSING) return;
      socket.close();
      await new Promise((resolve) => socket.once("close", resolve));
    },
  };
}

test("WebSocket origin checks accept same-origin browsers and reject cross-site origins", () => {
  assert.equal(isAllowedWebSocketOrigin({ headers: { origin: "https://sameframe.io", host: "sameframe.io" } }), true);
  assert.equal(isAllowedWebSocketOrigin({ headers: { origin: "https://evil.example", host: "sameframe.io" } }), false);
  assert.equal(
    isAllowedWebSocketOrigin(
      { headers: { origin: "https://preview.example", host: "sameframe.io" } },
      new Set(["https://preview.example"]),
    ),
    true,
  );
});

test("HTTP responses include browser security policy without exposing room counts", async () => {
  const runtime = await createSameFrameServer({ port: 0, persistencePath: "" });
  try {
    const address = await runtime.listen();
    const response = await fetch(`http://127.0.0.1:${address.port}/health`);
    const body = await response.json();
    assert.deepEqual(body, { ok: true });
    assert.match(response.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    assert.match(response.headers.get("content-security-policy"), /script-src 'self' 'wasm-unsafe-eval'/);
    assert.doesNotMatch(response.headers.get("content-security-policy"), /(?:^| )'unsafe-eval'(?:;| |$)/);
    assert.match(response.headers.get("permissions-policy"), /microphone=\(\)/);
    assert.equal(response.headers.get("x-powered-by"), null);
  } finally {
    await runtime.close();
  }
});

test("abusive WebSocket message rates are closed with a policy error", async () => {
  const runtime = await createSameFrameServer({ port: 0, persistencePath: "" });
  const address = await runtime.listen();
  const origin = `http://127.0.0.1:${address.port}`;
  const client = websocketClient(`ws://127.0.0.1:${address.port}/ws`, origin);
  try {
    await client.open();
    client.send({ type: "join", room: "rate-limit", name: "Alex", sessionId: "r".repeat(32) });
    await client.waitFor((message) => message.type === "snapshot");
    const closed = new Promise((resolve) => client.socket.once("close", (code) => resolve(code)));
    for (let index = 0; index < 301; index += 1) {
      client.send({ type: "heartbeat", sentAt: Date.now() });
    }
    assert.equal(await closed, 1008);
  } finally {
    await client.close();
    await runtime.close();
  }
});

test("an immediate reconnect resumes the same participant and replaces the old socket", async () => {
  const runtime = await createSameFrameServer({ port: 0, persistencePath: "" });
  const address = await runtime.listen();
  const origin = `http://127.0.0.1:${address.port}`;
  const url = `ws://127.0.0.1:${address.port}/ws`;
  const first = websocketClient(url, origin);
  const replacement = websocketClient(url, origin);
  try {
    await first.open();
    first.send({ type: "join", room: "reconnect", name: "Alex", sessionId: "a".repeat(32) });
    const initial = await first.waitFor((message) => message.type === "snapshot");

    await replacement.open();
    replacement.send({ type: "join", room: "reconnect", name: "alex", sessionId: "a".repeat(32) });
    const resumed = await replacement.waitFor((message) => message.type === "snapshot");
    await first.waitFor((message) => message.type === "session-replaced");

    assert.equal(resumed.selfId, initial.selfId);
    assert.equal(resumed.hostId, initial.hostId);
    assert.equal(resumed.participants.length, 1);
  } finally {
    await replacement.close();
    await first.close();
    await runtime.close();
  }
});

test("compact room state survives a graceful server restart", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "sameframe-server-"));
  const persistencePath = path.join(directory, "rooms.json");
  let firstRuntime;
  let secondRuntime;
  let firstClient;
  let resumedClient;
  try {
    firstRuntime = await createSameFrameServer({ port: 0, persistencePath });
    const firstAddress = await firstRuntime.listen();
    const firstOrigin = `http://127.0.0.1:${firstAddress.port}`;
    firstClient = websocketClient(`ws://127.0.0.1:${firstAddress.port}/ws`, firstOrigin);
    await firstClient.open();
    firstClient.send({ type: "join", room: "durable", name: "Alex", sessionId: "d".repeat(32) });
    await firstClient.waitFor((message) => message.type === "snapshot");
    firstClient.send({
      type: "set-file",
      file: { hash: "f".repeat(64), size: 123, duration: 60, name: "movie.mp4" },
    });
    await firstClient.waitFor((message) => message.type === "expected-file");
    await firstRuntime.close({ restart: true });
    firstRuntime = null;

    secondRuntime = await createSameFrameServer({ port: 0, persistencePath });
    const secondAddress = await secondRuntime.listen();
    const secondOrigin = `http://127.0.0.1:${secondAddress.port}`;
    resumedClient = websocketClient(`ws://127.0.0.1:${secondAddress.port}/ws`, secondOrigin);
    await resumedClient.open();
    resumedClient.send({ type: "join", room: "durable", name: "Alex", sessionId: "d".repeat(32) });
    const snapshot = await resumedClient.waitFor((message) => message.type === "snapshot");

    assert.equal(snapshot.file.name, "movie.mp4");
    assert.equal(snapshot.file.hash, "f".repeat(64));
    assert.equal(snapshot.selfId, snapshot.hostId);
    assert.equal(snapshot.participants.length, 1);
  } finally {
    await resumedClient?.close();
    await firstClient?.close();
    await secondRuntime?.close();
    await firstRuntime?.close();
    await rm(directory, { recursive: true, force: true });
  }
});
