// Small, dependency-free guards shared by the WebSocket gateways. They live here so
// they can be tested without a database, a server or the ws package.

/**
 * The path of an upgrade request, or null when the request line is not a valid address.
 * `new URL` throws on inputs like `//[`, and an exception inside an "upgrade" listener
 * reaches the process-wide handler, which shuts the whole API down.
 */
export const upgradePathname = (request) => {
  try {
    return new URL(String(request?.url ?? "/"), "http://localhost").pathname;
  } catch {
    return null;
  }
};

/** Answers an upgrade nobody handles and closes the TCP socket, so it never hangs open. */
export const rejectUpgrade = (socket, status = "404 Not Found") => {
  try {
    if (socket.writable) socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
  } catch {
    // The peer may already be gone; destroying the socket below is what matters.
  }
  socket.destroy();
};

/**
 * Registers the last "upgrade" listener: any request whose path no gateway serves (or whose
 * address could not be read) is closed. Call it after every gateway has been initialised.
 * `servedPaths` is read on every request, so a gateway that is switched off is not served.
 */
export const installUpgradeFallback = (httpServer, servedPaths) => {
  httpServer.on("upgrade", (request, socket) => {
    const pathname = upgradePathname(request);
    if (pathname !== null && servedPaths.has(pathname)) return;
    rejectUpgrade(socket, pathname === null ? "400 Bad Request" : "404 Not Found");
  });
};

/** Live lesson session ids are MongoDB ObjectIds; anything else (objects, operators) is refused. */
export const isSessionIdShape = (value) => typeof value === "string" && /^[a-f0-9]{24}$/i.test(value);

/**
 * Runs tasks for one key strictly one after another. Two teacher clicks sent together
 * (pause and next slide) each load, change and save the session; run side by side the
 * second save could undo the first.
 */
export const createKeyedQueue = () => {
  const tails = new Map();
  const run = (key, task) => {
    const previous = tails.get(key) || Promise.resolve();
    const result = previous.then(() => task());
    const tail = result.then(() => undefined, () => undefined);
    tails.set(key, tail);
    void tail.then(() => {
      if (tails.get(key) === tail) tails.delete(key);
    });
    return result;
  };
  return { run, size: () => tails.size };
};

// A phone on a weak connection reads slower than the room writes. Past this much
// unsent data it is cheaper to drop the socket and let the client reconnect, which
// gets it the current state in one message, than to keep queueing every broadcast.
export const MAX_BUFFERED_BYTES = 1024 * 1024;
// Cursor moves are only useful if they arrive at once, so a socket that is already
// behind skips them instead of queueing more.
export const DROPPABLE_BUFFERED_BYTES = 64 * 1024;

/**
 * Decides what to do with one outgoing message: "send", "skip" (a droppable message
 * to a socket that is behind) or "drop" (the socket is too far behind to keep).
 */
export const outgoingDecision = (bufferedAmount, { droppable = false } = {}) => {
  const buffered = Number(bufferedAmount) || 0;
  if (buffered > MAX_BUFFERED_BYTES) return "drop";
  if (droppable && buffered > DROPPABLE_BUFFERED_BYTES) return "skip";
  return "send";
};

export const LIVENESS_INTERVAL_MS = 20000;

/**
 * WebSocket compression (permessage-deflate) for the live lesson socket. HTML slides shrink to
 * about a third. Small messages (acks, heartbeats, cursor moves) skip it, and no compression
 * state is kept between messages, so each of hundreds of open phones costs no extra memory.
 */
export const LIVE_SOCKET_DEFLATE = Object.freeze({
  threshold: 1024,
  serverNoContextTakeover: true,
  clientNoContextTakeover: true,
  zlibDeflateOptions: { level: 6, memLevel: 7 },
  concurrencyLimit: 10,
});

/**
 * One liveness round: a socket that never answered the last ping is ended, every other
 * socket is marked unconfirmed and pinged. A pong marks it alive again.
 */
export const runLivenessRound = (sockets) => {
  let terminated = 0;
  for (const socket of sockets) {
    if (socket.__awaitingPong) {
      terminated += 1;
      socket.terminate();
      continue;
    }
    socket.__awaitingPong = true;
    try {
      socket.ping();
    } catch {
      // A socket that is closing can throw; the next round ends it.
    }
  }
  return terminated;
};

export const markAlive = (socket) => {
  socket.__awaitingPong = false;
};
