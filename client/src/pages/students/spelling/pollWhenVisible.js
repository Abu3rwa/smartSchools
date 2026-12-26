/**
 * Runs callback every intervalMs while the page is visible, one call at a time.
 * A hidden page waits, and checks again as soon as it is shown. Returns stop().
 */
export const pollWhenVisible = (callback, intervalMs) => {
    let timerId;
    let requestInFlight = false;
    let stopped = false;

    const schedule = () => {
        window.clearTimeout(timerId);
        if (!stopped && document.visibilityState === 'visible') {
            timerId = window.setTimeout(run, intervalMs);
        }
    };

    const run = async () => {
        if (stopped || requestInFlight) return;
        if (document.visibilityState !== 'visible') {
            schedule();
            return;
        }
        requestInFlight = true;
        try {
            await callback();
        } finally {
            requestInFlight = false;
            schedule();
        }
    };

    const handleVisibilityChange = () => {
        window.clearTimeout(timerId);
        if (document.visibilityState === 'visible') void run();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    schedule();
    return () => {
        stopped = true;
        window.clearTimeout(timerId);
        document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
};

export default pollWhenVisible;
