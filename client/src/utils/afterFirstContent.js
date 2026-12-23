const START_WINDOW_MS = 8000;
const START_DELAY_MS = 2500;

/**
 * Runs background work (badges, connection checks) after the page's own data
 * had a clear run at the network. Later in the session it runs at once.
 * Returns a cancel function.
 */
export const afterFirstContent = (task) => {
    if (performance.now() > START_WINDOW_MS) {
        task();
        return () => {};
    }

    let idleId = null;
    const timerId = window.setTimeout(() => {
        if (typeof window.requestIdleCallback === 'function') {
            idleId = window.requestIdleCallback(task, { timeout: 1500 });
        } else {
            task();
        }
    }, START_DELAY_MS);

    return () => {
        window.clearTimeout(timerId);
        if (idleId !== null) window.cancelIdleCallback(idleId);
    };
};
