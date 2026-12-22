import { useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import googleClassroomService from '../../../../services/googleClassroomService';

/** Tells the teacher which Google account a sync needs, and starts connecting it. */
const GoogleConnectionNotice = ({ notice }) => {
  const { t } = useTranslation(['assignments']);
  const [connecting, setConnecting] = useState(false);

  const connect = async () => {
    setConnecting(true);
    try {
      const response = await googleClassroomService.getAuthUrl();
      window.location.assign(response.authUrl);
    } catch (error) {
      toast.error(error.response?.data?.message || t('assignments:googleForms.errors.connect'));
      setConnecting(false);
    }
  };

  return (
    <div className="gfr-connect" role="alert">
      <p>{t(`assignments:googleForms.connection.${notice.messageKey}`)}</p>
      {notice.canConnect && (
        <button type="button" className="btn btn-primary btn-sm" disabled={connecting} onClick={connect}>
          {t(`assignments:googleForms.${notice.messageKey === 'notConnected' ? 'connect' : 'reconnect'}`)}
        </button>
      )}
    </div>
  );
};

export default GoogleConnectionNotice;
