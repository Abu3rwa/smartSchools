/**
 * The last few units and results a signed-in person opened, kept in this tab
 * only so a page they come back to can show them while fresh ones load. The
 * person's own `user` object is the key: signing out or in as someone else
 * leaves nothing to find, and every saved change empties it.
 */
const MAX_AGE_MS = 10 * 60 * 1000;
const MAX_ENTRIES = 12;

let shelves = new WeakMap();

export const forgetRecentResults = () => {
  shelves = new WeakMap();
};

export const rememberRecent = (user, key, value, now = Date.now()) => {
  if (!user || !key) return;
  const shelf = shelves.get(user) || new Map();
  shelf.delete(key);
  shelf.set(key, { value, savedAt: now });
  if (shelf.size > MAX_ENTRIES) shelf.delete(shelf.keys().next().value);
  shelves.set(user, shelf);
};

export const recallRecent = (user, key, now = Date.now()) => {
  const entry = user && key ? shelves.get(user)?.get(key) : null;
  return entry && now - entry.savedAt <= MAX_AGE_MS ? entry.value : null;
};
