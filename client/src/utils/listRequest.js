/**
 * Remembers which request filled a shared list, so a page can ask for "the
 * class list" without sending the request the layout has just sent.
 *
 * The owner (account and role) is part of the answer: after a role switch or a
 * new sign-in the list always counts as missing.
 */
export const LIST_FRESH_MS = 60 * 1000;

export const listOwner = (state) => {
    const user = state?.auth?.user;
    return `${user?._id || user?.id || ''}:${user?.role || ''}`;
};

export const listKey = (params) => JSON.stringify(
    Object.entries(params || {})
        .filter(([, value]) => value !== undefined && value !== null && value !== '')
        .sort(([a], [b]) => a.localeCompare(b))
);

export const startListRequest = ({ arg, requestId, owner }) => ({
    owner,
    key: listKey(arg),
    requestId,
    loadedAt: null
});

export const isListCurrent = (request, { owner, params, now = Date.now() }) => {
    if (!request || request.owner !== owner || request.key !== listKey(params)) return false;
    return request.loadedAt === null || now - request.loadedAt < LIST_FRESH_MS;
};
