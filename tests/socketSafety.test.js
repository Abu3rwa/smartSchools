import assert from "node:assert/strict";
import { createServer } from "node:http";
import { connect } from "node:net";
import test from "node:test";

import {
  DROPPABLE_BUFFERED_BYTES,
  MAX_BUFFERED_BYTES,
  createKeyedQueue,
  installUpgradeFallback,
  isSessionIdShape,
  markAlive,
  outgoingDecision,
  runLivenessRound,
  upgradePathname,
} from "../realtime/socketSafety.js";

test("upgradePathname reads normal addresses and returns null for unreadable ones", () => {
  assert.equal(upgradePathname({ url: "/ws/live-lessons" }), "/ws/live-lessons");
  assert.equal(upgradePathname({ url: "/ws?x=1" }), "/ws");
  assert.equal(upgradePathname({ url: "//[" }), null);
  assert.doesNotThrow(() => upgradePathname({}));
  assert.doesNotThrow(() => upgradePathname(undefined));
});

test("isSessionIdShape accepts only a 24-character hex id", () => {
  assert.equal(isSessionIdShape("64b7f0c2a1b2c3d4e5f60718"), true);
  assert.equal(isSessionIdShape({ $ne: null }), false);
  assert.equal(isSessionIdShape("64b7f0c2a1b2c3d4e5f6071"), false);
  assert.equal(isSessionIdShape("zzb7f0c2a1b2c3d4e5f60718"), false);
  assert.equal(isSessionIdShape(undefined), false);
});

test("outgoingDecision sends, skips droppable messages to a lagging socket, and drops a stuck one", () => {
  assert.equal(outgoingDecision(0), "send");
  assert.equal(outgoingDecision(DROPPABLE_BUFFERED_BYTES + 1), "send");
  assert.equal(outgoingDecision(DROPPABLE_BUFFERED_BYTES + 1, { droppable: true }), "skip");
  assert.equal(outgoingDecision(MAX_BUFFERED_BYTES + 1), "drop");
  assert.equal(outgoingDecision(MAX_BUFFERED_BYTES + 1, { droppable: true }), "drop");
  assert.equal(outgoingDecision(undefined), "send");
});

test("createKeyedQueue runs one key's tasks in order and other keys side by side", async () => {
  const queue = createKeyedQueue();
  const order = [];
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const first = queue.run("a", async () => {
    await wait(30);
    order.push("a1");
  });
  const second = queue.run("a", async () => {
    order.push("a2");
  });
  const other = queue.run("b", async () => {
    order.push("b1");
  });
  await Promise.all([first, second, other]);
  assert.deepEqual(order, ["b1", "a1", "a2"]);
  await wait(0);
  assert.equal(queue.size(), 0);
});

test("createKeyedQueue keeps going after a task fails and passes the error to its caller", async () => {
  const queue = createKeyedQueue();
  await assert.rejects(queue.run("a", async () => { throw new Error("boom"); }), /boom/);
  assert.equal(await queue.run("a", async () => "next"), "next");
});

test("runLivenessRound pings live sockets and ends sockets that never answered", () => {
  const make = () => {
    const socket = { pings: 0, ended: false };
    socket.ping = () => { socket.pings += 1; };
    socket.terminate = () => { socket.ended = true; };
    return socket;
  };
  const answering = make();
  const silent = make();
  markAlive(answering);
  markAlive(silent);
  assert.equal(runLivenessRound([answering, silent]), 0);
  assert.equal(answering.pings, 1);
  assert.equal(silent.pings, 1);
  markAlive(answering); // its pong arrived
  assert.equal(runLivenessRound([answering, silent]), 1);
  assert.equal(silent.ended, true);
  assert.equal(answering.ended, false);
  assert.equal(answering.pings, 2);
});

const sendRaw = (port, requestText) => new Promise((resolve, reject) => {
  const client = connect(port, "127.0.0.1", () => client.write(requestText));
  let reply = "";
  client.on("data", (chunk) => { reply += chunk; });
  client.on("close", () => resolve(reply));
  client.on("error", reject);
  client.setTimeout(3000, () => {
    client.destroy();
    reject(new Error("The server left the connection open."));
  });
});

test("a malformed upgrade address is closed and the server keeps serving", async (t) => {
  const crashes = [];
  const onUncaught = (error) => crashes.push(error);
  process.on("uncaughtException", onUncaught);
  t.after(() => process.off("uncaughtException", onUncaught));

  const server = createServer((request, response) => response.end("ok"));
  let served = 0;
  // A gateway that handles only its own path, as both real gateways do.
  server.on("upgrade", (request, socket) => {
    if (upgradePathname(request) !== "/ws") return;
    served += 1;
    socket.end("HTTP/1.1 101 Switching Protocols\r\n\r\n");
  });
  installUpgradeFallback(server, new Set(["/ws"]));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { port } = server.address();
  const upgrade = (path) =>
    `GET ${path} HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`;

  const bad = await sendRaw(port, upgrade("//["));
  assert.match(bad, /^HTTP\/1\.1 400/);
  const unknown = await sendRaw(port, upgrade("/somewhere-else"));
  assert.match(unknown, /^HTTP\/1\.1 404/);
  const good = await sendRaw(port, upgrade("/ws"));
  assert.match(good, /^HTTP\/1\.1 101/);
  assert.equal(served, 1);

  const plain = await sendRaw(port, "GET / HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n");
  assert.match(plain, /ok$/);
  assert.deepEqual(crashes, []);
});
