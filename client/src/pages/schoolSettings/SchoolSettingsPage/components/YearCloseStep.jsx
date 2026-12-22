import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../../../../components/common/ConfirmDialog';
import useYearClosing from '../hooks/useYearClosing';

const K = 'schoolSettings:schoolYear.close';
const statusOf = (year) => {
  if (year.isCurrent) return 'current';
  if (year.clearedAt) return 'cleared';
  if (year.clearingUnfinished) return 'clearing';
  return year.closedAt ? 'closed' : 'open';
};

const YearRow = ({ t, year, busy, onAsk }) => {
  const status = statusOf(year);
  return (
    <li className="year-close-row">
      <div>
        <strong><bdi dir="ltr">{year.academicYear}</bdi></strong>
        <span className={`year-close-badge is-${status}`}>{t(`${K}.status.${status}`)}</span>
        <p className="text-muted">
          {status === 'cleared'
            ? t(`${K}.summariesKept`, { count: year.summaryCount })
            : t(`${K}.holds`, { marks: year.details.marksCount, standards: year.details.standardsCount })}
        </p>
        {status === 'open' && year.studentsStillThere > 0 && (
          <p className="year-close-warning">{t(`${K}.studentsStillThere`, { count: year.studentsStillThere })}</p>
        )}
        {status === 'clearing' && <p className="year-close-warning">{t(`${K}.clearingUnfinished`)}</p>}
        {status === 'closed' && !year.matches && <p className="year-close-warning">{t(`${K}.refreshNeeded`)}</p>}
      </div>
      <div className="year-step-actions">
        {status === 'open' && (
          <button type="button" className="btn btn-primary" disabled={busy || year.studentsStillThere > 0} onClick={() => onAsk('close', year)}>{t(`${K}.close`)}</button>
        )}
        {status === 'clearing' && (
          <button type="button" className="btn btn-danger" disabled={busy} onClick={() => onAsk('clear-details', year)}>{t(`${K}.finishClearing`)}</button>
        )}
        {status === 'closed' && (
          <>
            {!year.matches && (
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onAsk('close', year)}>{t(`${K}.refresh`)}</button>
            )}
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => onAsk('reopen', year)}>{t(`${K}.reopen`)}</button>
            {year.matches && (
              <button type="button" className="btn btn-danger" disabled={busy} onClick={() => onAsk('clear-details', year)}>{t(`${K}.clear`)}</button>
            )}
          </>
        )}
      </div>
    </li>
  );
};

/** Last step of the year change: lock past years and keep only their summaries. */
const YearCloseStep = ({ currentYear }) => {
  const { t } = useTranslation(['schoolSettings', 'common']);
  const { years, failed, busyYear, load, act } = useYearClosing({ currentYear, t });
  const [asking, setAsking] = useState(null);
  const [typed, setTyped] = useState('');
  const ask = (action, year) => {
    setTyped('');
    setAsking({ action, year });
  };
  const text = (part) => (asking ? t(`${K}.dialogs.${asking.action}.${part}`, {
    year: asking.year.academicYear,
    marks: asking.year.details.marksCount,
    standards: asking.year.details.standardsCount
  }) : '');
  const needsTyping = asking && asking.action !== 'close';
  const typedOk = !needsTyping
    || (asking.action === 'reopen' ? Boolean(typed.trim()) : typed.trim() === asking.year.academicYear);

  const confirm = async () => {
    const done = await act({
      academicYear: asking.year.academicYear,
      action: asking.action,
      body: asking.action === 'reopen' ? { reason: typed.trim() } : { confirmYear: typed.trim() },
      successText: text('done')
    });
    if (done) setAsking(null);
  };

  return (
    <div className="wizard-step">
      <h4>{t(`${K}.title`)}</h4>
      <p className="text-muted">{t(`${K}.subtitle`)}</p>
      {failed && (
        <div className="year-close-warning" role="alert">
          {t(`${K}.loadFailed`)} <button type="button" className="btn btn-secondary" onClick={load}>{t(`${K}.retry`)}</button>
        </div>
      )}
      {!failed && !years && <p className="text-muted">{t(`${K}.loading`)}</p>}
      {years?.length > 0 && (
        <ul className="year-close-list">
          {years.map((year) => <YearRow key={year.academicYear} t={t} year={year} busy={Boolean(busyYear)} onAsk={ask} />)}
        </ul>
      )}
      <ConfirmDialog
        open={Boolean(asking)}
        title={text('title')}
        message={text('body')}
        confirmLabel={text('confirm')}
        busyLabel={t(`${K}.working`)}
        cancelLabel={t('common:actions.cancel')}
        closeLabel={t('common:actions.close')}
        tone={asking?.action === 'clear-details' ? 'danger' : 'primary'}
        busy={Boolean(busyYear)}
        confirmDisabled={!typedOk}
        onConfirm={confirm}
        onCancel={() => setAsking(null)}
      >
        {needsTyping && (
          <label className="year-close-typed">
            <span>{text('typeLabel')}</span>
            <input type="text" value={typed} onChange={(event) => setTyped(event.target.value)} maxLength={500} autoComplete="off" />
          </label>
        )}
      </ConfirmDialog>
    </div>
  );
};

export default YearCloseStep;
