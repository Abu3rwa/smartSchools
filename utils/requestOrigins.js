import process from "node:process";

// Fallback defaults kept for backward compatibility with deployments that set no env origins.
const fallbackOrigins = ["http://localhost:5173", "https://schoolos-is02.onrender.com"];

const normalizeOrigins = (origins) => (
  origins
    .map((origin) => (typeof origin === "string" ? origin.trim() : origin))
    .filter(Boolean)
);

export const allowedOrigins = normalizeOrigins([
  process.env.CLIENT_URL,
  ...(process.env.ALLOWED_ORIGINS || "").split(","),
  ...fallbackOrigins,
]);

// Firebase Hosting site IDs in the same project; each site serves its own origin.
const firebaseSiteIds = normalizeOrigins([
  process.env.FIREBASE_PROJECT_ID || "smile3-8c8c5",
  ...(process.env.FIREBASE_HOSTING_SITES || "classhope").split(","),
]);

const allowedFirebaseOrigins = normalizeOrigins(
  firebaseSiteIds.flatMap((site) => [
    `https://${site}.web.app`,
    `https://${site}.firebaseapp.com`,
  ])
);

// Destinations the browser may be sent back to after OAuth. Sign-in can start
// from any of the project's hosting sites, not just the canonical CLIENT_URL.
export const clientRedirectOrigins = normalizeOrigins([
  process.env.FRONTEND_URL,
  ...allowedOrigins,
  ...allowedFirebaseOrigins,
  "https://schoolworkso.onrender.com",
]);

export const isAllowedRequestOrigin = (origin) => {
  // Requests without an Origin header are non-browser clients (health checks,
  // server-to-server, curl). They are never anonymous: every one of these paths
  // still authenticates a bearer token before it can read or write anything.
  if (!origin) return true;
  return allowedOrigins.includes(origin) || allowedFirebaseOrigins.includes(origin);
};
