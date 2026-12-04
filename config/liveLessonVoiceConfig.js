import process from "node:process";
import { parseBooleanEnv } from "./booleanEnv.js";
import logger from "../utils/logger.js";

// Google's public STUN servers: free, no account, no uptime guarantee. They only help two
// browsers find each other; voice never passes through them.
export const GOOGLE_STUN_URLS = Object.freeze([
  "stun:stun.l.google.com:19302",
  "stun:stun1.l.google.com:19302",
]);

export const isLiveLessonVoiceEnabled = (env = process.env) =>
  parseBooleanEnv(env.LIVE_LESSON_VOICE_ENABLED);

// Cameras ride on the voice connections, so this switch only takes effect while lesson voice
// is enabled. Off by default: video stays hidden until a school chooses to turn it on.
export const isLiveLessonVideoEnabled = (env = process.env) =>
  parseBooleanEnv(env.LIVE_LESSON_VIDEO_ENABLED);

// Cloudflare Realtime TURN: free allowance shared with their SFU (1,000 GB/month at the time
// of writing), and credentials expire after at most 48 hours. A 24-hour credential covers a
// whole lesson day and is replaced an hour before it expires, so a lesson never starts on a
// stale one.
export const TURN_CREDENTIAL_TTL_SECONDS = 86400;
export const TURN_CREDENTIAL_RENEW_BEFORE_SECONDS = 3600;
// A lesson join waits for this request, so a hung Cloudflare call must not hold it for minutes.
export const TURN_REQUEST_TIMEOUT_MS = 5000;

const credentialsUrl = (keyId) =>
  `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`;

// Cloudflare documents a single object; accepting an array too keeps this working if they
// return several servers. Only real TURN entries are forwarded and everything else dropped.
const normalizeTurnServers = (iceServers) => {
  const entries = Array.isArray(iceServers) ? iceServers : iceServers ? [iceServers] : [];
  return entries
    .filter(
      (entry) => entry && typeof entry.username === "string" && typeof entry.credential === "string",
    )
    .map((entry) => ({
      urls: (Array.isArray(entry.urls) ? entry.urls : [entry.urls]).filter(
        (url) => typeof url === "string" && url.startsWith("turn"),
      ),
      username: entry.username,
      credential: entry.credential,
    }))
    .filter((entry) => entry.urls.length > 0);
};

// The URL, the token and the short-lived credentials are never put in a message: a warning
// that carried them would leave a working TURN account in the server logs.
const requestTurnServers = async ({ keyId, apiToken, fetchImpl }) => {
  let response;
  try {
    response = await fetchImpl(credentialsUrl(keyId), {
      method: "POST",
      headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: TURN_CREDENTIAL_TTL_SECONDS }),
      signal: AbortSignal.timeout(TURN_REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new Error("The TURN credential request did not complete.");
  }
  if (!response?.ok) {
    throw new Error(`The TURN credential request failed (HTTP ${response?.status ?? "unknown"}).`);
  }
  let body;
  try {
    body = await response.json();
  } catch {
    throw new Error("The TURN credential response was not JSON.");
  }
  const servers = normalizeTurnServers(body?.iceServers);
  if (servers.length === 0) throw new Error("The TURN credential response had no usable servers.");
  return servers;
};

// Keyed by TURN key id so changing the key never serves the previous key's credentials.
// An entry holds either a finished result (servers + freshUntil) or an in-flight request.
const turnCache = new Map();

/** Test seam: drop cached credentials so each test starts from a cold cache. */
export const resetLiveLessonTurnCache = () => turnCache.clear();

export const getLiveLessonIceServers = async ({
  env = process.env,
  fetchImpl = globalThis.fetch,
  now = Date.now,
} = {}) => {
  const stun = [{ urls: [...GOOGLE_STUN_URLS] }];
  const keyId = env.LIVE_LESSON_TURN_KEY_ID?.trim();
  const apiToken = env.LIVE_LESSON_TURN_API_TOKEN?.trim();
  // Without both values voice works as before, over STUN only.
  if (!keyId || !apiToken) return stun;

  let cached = turnCache.get(keyId);
  const fresh = Boolean(cached?.servers) && (cached?.freshUntil ?? 0) > now();
  if (!fresh && !cached?.pending) {
    const pending = requestTurnServers({ keyId, apiToken, fetchImpl }).then(
      (servers) => {
        turnCache.set(keyId, {
          servers,
          freshUntil:
            now() + (TURN_CREDENTIAL_TTL_SECONDS - TURN_CREDENTIAL_RENEW_BEFORE_SECONDS) * 1000,
        });
        return servers;
      },
      (error) => {
        turnCache.delete(keyId);
        logger.warn("Live lesson voice: TURN credentials are unavailable; using STUN only.", {
          reason: error.message,
        });
        throw error;
      },
    );
    cached = { pending };
    turnCache.set(keyId, cached);
  }
  if (fresh) return [...stun, ...cached.servers];
  try {
    return [...stun, ...(await cached.pending)];
  } catch {
    // The warning above is enough; voice still works wherever STUN can connect.
    return stun;
  }
};
