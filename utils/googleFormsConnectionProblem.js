const RECONNECT_CODES = new Set(['NOT_CONNECTED', 'MISSING_SCOPES', 'AUTH_REVOKED', 'AUTH_REFRESH_FAILED']);

const GOOGLE_REFUSALS = {
    401: { code: 'AUTH_REVOKED', message: 'Google Forms access was revoked or expired. Reconnect your account.' },
    403: { code: 'FORM_NOT_ACCESSIBLE', message: "The connected Google account can't open this form. Connect the account that created it." },
    404: { code: 'FORM_NOT_ACCESSIBLE', message: "The connected Google account can't open this form. Connect the account that created it." }
};

/**
 * Turns a sync failure that connecting a Google account would solve into an
 * answer the screen can act on. Any other failure returns null.
 *
 * Responses are read with the account of whoever created the form, so
 * connecting only helps when that is the person asking.
 */
export const googleFormsConnectionProblem = (error, { ownerUserId, actorId }) => {
    const problem = RECONNECT_CODES.has(error?.code)
        ? { code: error.code, message: error.message }
        : GOOGLE_REFUSALS[error?.response?.status];
    if (!problem) return null;

    if (ownerUserId && String(ownerUserId) !== String(actorId)) {
        return {
            code: problem.code,
            message: 'The teacher who created this form needs to reconnect their Google account before responses can be synced.',
            connectAccount: 'owner'
        };
    }
    return { ...problem, connectAccount: 'self' };
};
