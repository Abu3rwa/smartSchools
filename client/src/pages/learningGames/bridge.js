export const BRIDGE_VERSION = 1;

export const GAME_MESSAGE_TYPES = ["ready", "progress", "complete"];

/**
 * Anything the iframe posts is untrusted: it must come from this iframe's own
 * window, carry the bridge marker, and use a known message type.
 */
export function readGameMessage(event, expectedSource) {
  if (!event || !event.data || typeof event.data !== "object") return null;
  if (expectedSource && event.source !== expectedSource) return null;
  const data = event.data;
  if (data.lg !== BRIDGE_VERSION) return null;
  if (!GAME_MESSAGE_TYPES.includes(data.type)) return null;
  return {
    type: data.type,
    payload: data.payload && typeof data.payload === "object" ? data.payload : {},
  };
}

export function buildHostMessage(type, payload = {}) {
  return { lg: BRIDGE_VERSION, type, payload };
}

/**
 * The iframe is sandboxed without allow-same-origin, so postMessage is the only
 * channel. Playwright/jsdom can't reach across, but the pure helpers above can.
 */
export function sendToGame(iframe, type, payload = {}) {
  const frameWindow = iframe?.contentWindow;
  if (!frameWindow) return false;
  frameWindow.postMessage(buildHostMessage(type, payload), "*");
  return true;
}

export function clampPercent(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(100, Math.round(number)));
}
