// Rules every signed-in request and socket applies to a decoded access token.

// Refresh tokens carry `type: 'refresh'` and must never act as access tokens,
// which they could whenever JWT_REFRESH_SECRET is not set (both are then
// signed with JWT_SECRET).
export const isRefreshTokenPayload = (decoded) => decoded?.type === 'refresh';

// A user's sessions end when they log out or change or reset their password:
// `sessionsValidAfter` is set to that moment, and any token issued in an
// earlier second stops working.
export const isIssuedBeforeSessionsEnded = (decoded, user) => {
    const endedAt = user?.sessionsValidAfter ? new Date(user.sessionsValidAfter).getTime() : 0;
    if (!Number.isFinite(endedAt) || endedAt <= 0) return false;
    const issuedAt = Number(decoded?.iat || 0);
    return issuedAt < Math.floor(endedAt / 1000);
};
