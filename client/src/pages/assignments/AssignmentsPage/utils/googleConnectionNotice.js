const NOTICE_BY_CODE = {
  NOT_CONNECTED: 'notConnected',
  MISSING_SCOPES: 'expired',
  AUTH_REVOKED: 'expired',
  AUTH_REFRESH_FAILED: 'expired',
  FORM_NOT_ACCESSIBLE: 'wrongAccount'
};

/**
 * What to tell a teacher whose sync failed because of a Google account.
 * Returns null for any other failure.
 */
export const googleConnectionNotice = (error) => {
  const { code, data } = error?.response?.data || {};
  const notice = NOTICE_BY_CODE[code];
  if (!notice || !data?.connectAccount) return null;
  if (data.connectAccount === 'owner') return { messageKey: 'owner', canConnect: false };
  return { messageKey: notice, canConnect: true };
};
