/**
 * One network request for identical GETs that are asked for at the same time.
 *
 * Several components need the same small lists while a page starts. They all get
 * the promise of the first request instead of sending their own. Nothing is
 * kept once the response arrives, so this can never serve old data later.
 *
 * A write forgets the requests in flight: a list asked for after a save must
 * not be answered by a request that left before it.
 */
export const createSharedGet = (get, readScope = () => '') => {
    let inFlight = new Map();

    const sharedGet = (url, config = {}) => {
        const key = JSON.stringify([readScope(), url, config.params || null]);
        const running = inFlight.get(key);
        if (running) return running;

        const owner = inFlight;
        const request = get(url, config).finally(() => {
            if (owner.get(key) === request) owner.delete(key);
        });
        owner.set(key, request);
        return request;
    };

    sharedGet.forget = () => {
        inFlight = new Map();
    };

    return sharedGet;
};
