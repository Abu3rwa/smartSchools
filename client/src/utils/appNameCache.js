// The product name comes from the public landing content, a large document the
// signed-in pages have no other use for. It is read once a day and kept here.
const KEY = 'app.name.v1';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export const readAppName = (storage = globalThis.localStorage, now = Date.now()) => {
    try {
        const saved = JSON.parse(storage.getItem(KEY));
        if (typeof saved?.name !== 'string' || !saved.name) return null;
        return { name: saved.name, isFresh: now - saved.savedAt < MAX_AGE_MS };
    } catch {
        return null;
    }
};

export const saveAppName = (name, storage = globalThis.localStorage, now = Date.now()) => {
    try {
        storage.setItem(KEY, JSON.stringify({ name, savedAt: now }));
    } catch {
        // Without storage the name is simply read again next time.
    }
};
