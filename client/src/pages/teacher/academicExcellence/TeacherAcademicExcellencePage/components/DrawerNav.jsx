import { positionIn } from '../utils/cellDrawerPresentation';

const NavButton = ({ glyph, label, disabled, onClick }) => (
  <button
    type="button"
    className="ae-nav-btn"
    aria-label={label}
    aria-disabled={disabled ? 'true' : undefined}
    title={label}
    onClick={disabled ? undefined : onClick}
  >
    <span className="ae-nav-glyph" aria-hidden="true">{glyph}</span>
  </button>
);

/**
 * Moves through the grid without closing the panel: students (↑ ↓) and the
 * standards the grid shows (← →). A button at the end of its list stays
 * focusable but does nothing, so keyboard focus is never lost.
 */
const DrawerNav = ({
  t,
  studentId,
  standardId,
  studentOrder,
  standardOrder,
  prevStudent,
  nextStudent,
  prevStandard,
  nextStandard,
  onMove
}) => {
  const studentPos = positionIn(studentOrder, studentId);
  const standardPos = positionIn(standardOrder, standardId);
  return (
    <nav
      className="ae-drawer-nav"
      aria-label={t('unitResults.drawer.nav.label')}
      title={t('unitResults.drawer.nav.keys')}
    >
      <div className="ae-nav-group" role="group" aria-label={t('unitResults.drawer.nav.students')}>
        <NavButton
          glyph="↑"
          label={t('unitResults.drawer.nav.prevStudent')}
          disabled={!prevStudent}
          onClick={() => onMove('student', prevStudent)}
        />
        <span className="ae-nav-pos" aria-live="polite">
          {studentPos ? t('unitResults.drawer.nav.studentPos', { n: studentPos.index, total: studentPos.total }) : ''}
        </span>
        <NavButton
          glyph="↓"
          label={t('unitResults.drawer.nav.nextStudent')}
          disabled={!nextStudent}
          onClick={() => onMove('student', nextStudent)}
        />
      </div>
      <div className="ae-nav-group" role="group" aria-label={t('unitResults.drawer.nav.standards')}>
        <NavButton
          glyph="‹"
          label={t('unitResults.drawer.nav.prevStandard')}
          disabled={!prevStandard}
          onClick={() => onMove('standard', prevStandard)}
        />
        <span className="ae-nav-pos" aria-live="polite">
          {standardPos ? t('unitResults.drawer.nav.standardPos', { n: standardPos.index, total: standardPos.total }) : ''}
        </span>
        <NavButton
          glyph="›"
          label={t('unitResults.drawer.nav.nextStandard')}
          disabled={!nextStandard}
          onClick={() => onMove('standard', nextStandard)}
        />
      </div>
    </nav>
  );
};

export default DrawerNav;
