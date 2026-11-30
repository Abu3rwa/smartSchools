const ReteachActionMenu = ({
  t,
  busy,
  onPlanLesson,
  onAssignPractice,
  onScheduleRecheck
}) => (
  <div className="unit-results-reteach" role="group" aria-label={t('reteach.menuLabel')}>
    <button
      type="button"
      className="teacher-ae-btn unit-results-reteach-action"
      disabled={busy}
      onClick={onPlanLesson}
    >
      {t('reteach.planLesson')}
    </button>
    <button
      type="button"
      className="teacher-ae-btn unit-results-reteach-action"
      disabled={busy}
      onClick={onAssignPractice}
    >
      {t('reteach.assignPractice')}
    </button>
    <button
      type="button"
      className="teacher-ae-btn unit-results-reteach-action"
      disabled={busy}
      onClick={onScheduleRecheck}
    >
      {t('reteach.scheduleRecheck')}
    </button>
  </div>
);

export default ReteachActionMenu;
