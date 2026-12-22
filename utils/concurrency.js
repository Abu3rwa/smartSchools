/** Runs `worker` over every item, at most `limit` at a time, keeping the item order. */
export const mapWithConcurrency = async (items, limit, worker) => {
    const results = new Array(items.length);
    let next = 0;
    const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (next < items.length) {
            const index = next;
            next += 1;
            results[index] = await worker(items[index], index);
        }
    });
    await Promise.all(runners);
    return results;
};
