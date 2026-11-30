import { useTranslation } from 'react-i18next';
import {
  HiOutlineChatAlt2,
  HiOutlineChevronLeft,
  HiOutlineClipboardList,
  HiOutlineExclamationCircle,
  HiOutlineRefresh,
  HiOutlineUserGroup
} from 'react-icons/hi';
import { useTutorConversations } from './hooks/useTutorConversations.js';
import './TutorConversationsPage.css';

const formatWhen = (value, language) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(language === 'ar' ? 'ar' : 'en', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  }).format(date);
};

const STAGES = ['try', 'hint', 'answer', 'solution', 'feedback'];

export default function TutorConversationsPage() {
  const { t, i18n } = useTranslation(['tutor']);
  const {
    classes,
    tab,
    setTab,
    classId,
    setClassId,
    studentId,
    setStudentId,
    rows,
    students,
    loading,
    failed,
    retry,
    activeId,
    setActiveId,
    thread,
    threadLoading,
    threadFailed,
    retryThread,
    homeworkRows,
    homeworkLoading,
    homeworkFailed,
    retryHomework,
    homeworkActiveId,
    setHomeworkActiveId,
    homeworkSession,
    homeworkSessionLoading,
    homeworkSessionFailed,
    retryHomeworkSession
  } = useTutorConversations();

  const language = i18n.language === 'ar' ? 'ar' : 'en';
  const active = rows.find((row) => row.id === activeId) || null;
  const homeworkActive = homeworkRows.find((row) => row.id === homeworkActiveId) || null;
  const session = homeworkSession?.session || null;

  const sourceLabel = (row) => {
    if (row.sourceKind === 'lesson') {
      return row.sourceTitle
        ? t('tutor:homework.source.lesson', { title: row.sourceTitle })
        : t('tutor:homework.subjectGuess.other');
    }
    return t(`tutor:homework.subjectGuess.${row.subjectGuess || 'other'}`, {
      defaultValue: t('tutor:homework.subjectGuess.other')
    });
  };

  const modeBadges = (modes = []) => modes.map((mode) => (
    <span key={mode} className={`tc-badge is-${mode}`}>
      {t(`tutor:homework.mode.${mode}`, { defaultValue: mode })}
    </span>
  ));

  const doneCount = (item) => (Number(item?.solved) || 0) + (Number(item?.explained) || 0);

  return (
    <div className="tc-page">
      <header className="tc-head">
        <div>
          <h1>{t('tutor:teacher.title')}</h1>
          <p>{t('tutor:teacher.subtitle')}</p>
        </div>
      </header>

      <div className="tc-tabs" role="tablist" aria-label={t('tutor:teacher.tabs.aria')}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'conversations'}
          className={`tc-tab${tab === 'conversations' ? ' is-active' : ''}`}
          onClick={() => setTab('conversations')}
        >
          {t('tutor:teacher.tabs.conversations')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'homework'}
          className={`tc-tab${tab === 'homework' ? ' is-active' : ''}`}
          onClick={() => setTab('homework')}
        >
          {t('tutor:teacher.tabs.homework')}
        </button>
      </div>

      <div className="tc-toolbar">
        <label>
          <span>{t('tutor:teacher.classFilter')}</span>
          <select value={classId} onChange={(event) => setClassId(event.target.value)}>
            <option value="">{t('tutor:teacher.allClasses')}</option>
            {classes.map((row) => (
              <option key={row._id} value={row._id}>{row.name}</option>
            ))}
          </select>
        </label>
        <label>
          <span>{t('tutor:teacher.studentFilter')}</span>
          <select value={studentId} onChange={(event) => setStudentId(event.target.value)}>
            <option value="">{t('tutor:teacher.allStudents')}</option>
            {students.map((row) => (
              <option key={row.id} value={row.id}>{row.name}</option>
            ))}
          </select>
        </label>
      </div>

      {tab === 'homework' && (
        <p className="tc-mode-note">
          {t('tutor:teacher.homework.modeNote')}
          <span className="tc-note-sub">{t('tutor:teacher.homework.readOnly')}</span>
        </p>
      )}

      {tab === 'conversations' && (
        <div className="tc-body">
        <section className="tc-list" aria-label={t('tutor:teacher.listTitle')}>
          <div className="tc-list-head">
            <h2>{t('tutor:teacher.listTitle')}</h2>
            <span>{rows.length}</span>
          </div>

          {loading && <p className="tc-muted">{t('tutor:teacher.loading')}</p>}

          {!loading && failed && (
            <div className="tc-state">
              <p>{t('tutor:teacher.loadFailed')}</p>
              <button type="button" className="btn btn-secondary btn-sm" onClick={retry}>
                <HiOutlineRefresh size={15} aria-hidden="true" />
                {t('tutor:retry')}
              </button>
            </div>
          )}

          {!loading && !failed && rows.length === 0 && (
            <div className="tc-state">
              <HiOutlineChatAlt2 size={28} aria-hidden="true" />
              <strong>{t('tutor:teacher.emptyTitle')}</strong>
              <p>{t('tutor:teacher.emptyBody')}</p>
            </div>
          )}

          {!loading && !failed && rows.map((row) => (
            <button
              key={row.id}
              type="button"
              className={`tc-row${row.id === activeId ? ' is-active' : ''}`}
              onClick={() => setActiveId(row.id)}
            >
              <span className="tc-row-top">
                <strong>{row.studentName || t('tutor:teacher.student')}</strong>
                <span className="tc-row-when">{formatWhen(row.lastMessageAt, language)}</span>
              </span>
              <span className="tc-row-meta">
                {[row.subject, row.className].filter(Boolean).join(' · ')}
                {row.messageCount > 0 && ` · ${t('tutor:teacher.questions', { n: row.messageCount })}`}
              </span>
              {row.preview && <span className="tc-row-preview">{row.preview}</span>}
            </button>
          ))}
        </section>

        <section className="tc-thread" aria-label={t('tutor:teacher.threadTitle')}>
          {!activeId && (
            <div className="tc-state tc-state--roomy">
              <HiOutlineUserGroup size={30} aria-hidden="true" />
              <p>{t('tutor:teacher.pickOne')}</p>
            </div>
          )}

          {activeId && (
            <>
              <header className="tc-thread-head">
                <button type="button" className="tc-back" onClick={() => setActiveId('')}>
                  <HiOutlineChevronLeft size={15} aria-hidden="true" />
                  {t('tutor:teacher.backToList')}
                </button>
                <div>
                  <h2>{active?.studentName || thread?.studentName || ''}</h2>
                  <p>{[active?.subject || thread?.subject, active?.className].filter(Boolean).join(' · ')}</p>
                </div>
              </header>

              {threadLoading && <p className="tc-muted">{t('tutor:teacher.loadingThread')}</p>}

              {!threadLoading && threadFailed && (
                <div className="tc-state">
                  <p>{t('tutor:teacher.loadFailed')}</p>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={retryThread}>
                    <HiOutlineRefresh size={15} aria-hidden="true" />
                    {t('tutor:retry')}
                  </button>
                </div>
              )}

              {!threadLoading && !threadFailed && thread && (
                <div className="tc-messages">
                  {thread.messages.length === 0 && <p className="tc-muted">{t('tutor:teacher.emptyThread')}</p>}
                  {thread.messages.map((message) => (
                    <article key={message.id} className={`tc-msg is-${message.role}`}>
                      <span className="tc-msg-who">
                        {message.role === 'tutor' ? t('tutor:teacher.tutorLabel') : t('tutor:teacher.studentLabel')}
                        {message.at && ` · ${formatWhen(message.at, language)}`}
                      </span>
                      <div className="tc-bubble" dir="auto">
                        {String(message.text || '').split(/\n{2,}/).map((paragraph, index) => (
                          <p key={index}>{paragraph}</p>
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
        </div>
      )}

      {tab === 'homework' && (
        <div className="tc-body">
          <section className="tc-list" aria-label={t('tutor:teacher.homework.listTitle')}>
            <div className="tc-list-head">
              <h2>{t('tutor:teacher.homework.listTitle')}</h2>
              <span>{homeworkRows.length}</span>
            </div>

            {homeworkLoading && <p className="tc-muted">{t('tutor:teacher.homework.loading')}</p>}

            {!homeworkLoading && homeworkFailed && (
              <div className="tc-state">
                <p>{t('tutor:teacher.homework.loadFailed')}</p>
                <button type="button" className="btn btn-secondary btn-sm" onClick={retryHomework}>
                  <HiOutlineRefresh size={15} aria-hidden="true" />
                  {t('tutor:retry')}
                </button>
              </div>
            )}

            {!homeworkLoading && !homeworkFailed && homeworkRows.length === 0 && (
              <div className="tc-state">
                <HiOutlineClipboardList size={28} aria-hidden="true" />
                <strong>{t('tutor:teacher.homework.emptyTitle')}</strong>
                <p>{t('tutor:teacher.homework.emptyBody')}</p>
              </div>
            )}

            {!homeworkLoading && !homeworkFailed && homeworkRows.map((row) => (
              <button
                key={row.id}
                type="button"
                className={`tc-row${row.id === homeworkActiveId ? ' is-active' : ''}`}
                onClick={() => setHomeworkActiveId(row.id)}
              >
                <span className="tc-row-top">
                  <strong>{row.studentName || t('tutor:teacher.student')}</strong>
                  <span className="tc-row-when">
                    {formatWhen(row.lastMessageAt || row.createdAt, language)}
                  </span>
                </span>
                <span className="tc-row-meta">
                  {[sourceLabel(row), row.className].filter(Boolean).join(' · ')}
                  {row.problemCount > 0 && ` · ${t('tutor:teacher.homework.progress', {
                    done: doneCount(row),
                    total: row.problemCount
                  })}`}
                </span>
                <span className="tc-badges">
                  {modeBadges(row.modesUsed)}
                  {row.safetyFlagCount > 0 && (
                    <span className="tc-badge is-flag">
                      <HiOutlineExclamationCircle size={12} aria-hidden="true" />
                      {t('tutor:teacher.homework.safetyBadge', { n: row.safetyFlagCount })}
                    </span>
                  )}
                  {row.status === 'active' && (
                    <span className="tc-badge is-active">{t('tutor:teacher.homework.active')}</span>
                  )}
                </span>
              </button>
            ))}
          </section>

          <section className="tc-thread" aria-label={t('tutor:teacher.homework.threadTitle')}>
            {!homeworkActiveId && (
              <div className="tc-state tc-state--roomy">
                <HiOutlineUserGroup size={30} aria-hidden="true" />
                <p>{t('tutor:teacher.homework.pickSession')}</p>
              </div>
            )}

            {homeworkActiveId && (
              <>
                <header className="tc-thread-head">
                  <button type="button" className="tc-back" onClick={() => setHomeworkActiveId('')}>
                    <HiOutlineChevronLeft size={15} aria-hidden="true" />
                    {t('tutor:teacher.backToList')}
                  </button>
                  <div>
                    <h2>{homeworkSession?.student?.name || homeworkActive?.studentName || ''}</h2>
                    <p>
                      {[homeworkActive?.className || homeworkSession?.student?.className, homeworkActive?.sourceTitle]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </header>

                {homeworkSessionLoading && (
                  <p className="tc-muted">{t('tutor:teacher.homework.loadingThread')}</p>
                )}

                {!homeworkSessionLoading && homeworkSessionFailed && (
                  <div className="tc-state">
                    <p>{t('tutor:teacher.homework.loadFailedSession')}</p>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={retryHomeworkSession}>
                      <HiOutlineRefresh size={15} aria-hidden="true" />
                      {t('tutor:retry')}
                    </button>
                  </div>
                )}

                {!homeworkSessionLoading && !homeworkSessionFailed && session && (
                  <>
                    <div className="tc-hw-meta">
                      <span>{t('tutor:teacher.homework.progress', {
                        done: doneCount({
                          solved: session.problems.filter((problem) => problem.status === 'solved').length,
                          explained: session.problems.filter((problem) => problem.status === 'explained').length
                        }),
                        total: session.problems.length
                      })}</span>
                      {modeBadges(session.modesUsed)}
                      {session.safetyFlags.map((flag) => (
                        <span key={flag} className="tc-badge is-flag">
                          <HiOutlineExclamationCircle size={12} aria-hidden="true" />
                          {t(`tutor:teacher.homework.flags.${flag}`, { defaultValue: flag })}
                        </span>
                      ))}
                      {session.purgedAt && (
                        <span className="tc-badge is-flag">{t('tutor:teacher.homework.purgedBadge')}</span>
                      )}
                    </div>

                    {session.purgedAt && (
                      <p className="tc-muted tc-muted--inline">{t('tutor:teacher.homework.purged')}</p>
                    )}

                    <div className="tc-hw-problems">
                      <h3 className="tc-hw-label">{t('tutor:teacher.homework.problemsTitle')}</h3>
                      <ul>
                        {session.problems.map((problem) => (
                          <li key={problem.index}>
                            <div className="tc-row-top">
                              <strong>
                                {problem.label || t('tutor:teacher.homework.problemN', {
                                  n: Number(problem.index) + 1
                                })}
                              </strong>
                              <span className={`tc-status is-${problem.status}`}>
                                {t(`tutor:homework.status.${problem.status}`, { defaultValue: problem.status })}
                              </span>
                            </div>
                            {problem.text && <p dir="auto">{problem.text}</p>}
                            {problem.maxTriesReached && (
                              <span className="tc-flag-line">{t('tutor:teacher.homework.struggled')}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="tc-messages">
                      {session.messages.length === 0 && (
                        <p className="tc-muted">{t('tutor:teacher.homework.emptyThread')}</p>
                      )}
                      {session.messages.map((message) => (
                        <article key={message.id} className={`tc-msg is-${message.role}`}>
                          <span className="tc-msg-who">
                            {message.role === 'tutor'
                              ? t('tutor:teacher.tutorLabel')
                              : t('tutor:teacher.studentLabel')}
                            {message.mode && ` · ${t(`tutor:homework.mode.${message.mode}`, { defaultValue: message.mode })}`}
                            {STAGES.includes(message.stage) && ` · ${t(`tutor:homework.stage.${message.stage}`)}`}
                            {message.problemIndex != null && ` · ${t('tutor:teacher.homework.problemN', {
                              n: Number(message.problemIndex) + 1
                            })}`}
                            {message.at && ` · ${formatWhen(message.at, language)}`}
                          </span>
                          {message.text && (
                            <div className={`tc-bubble${message.safetyFlag ? ' is-flagged' : ''}`} dir="auto">
                              {String(message.text).split(/\n{2,}/).map((paragraph, index) => (
                                <p key={index}>{paragraph}</p>
                              ))}
                            </div>
                          )}
                          {message.safetyFlag && (
                            <span className="tc-flag-line">
                              <HiOutlineExclamationCircle size={13} aria-hidden="true" />
                              {t(`tutor:teacher.homework.flags.${message.safetyFlag}`, {
                                defaultValue: message.safetyFlag
                              })}
                            </span>
                          )}
                        </article>
                      ))}
                    </div>
                  </>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
