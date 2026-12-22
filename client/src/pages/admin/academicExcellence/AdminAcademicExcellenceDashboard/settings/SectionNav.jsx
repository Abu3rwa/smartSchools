import { SECTION_IDS } from "./settingsModel";
import { useSettingsForm } from "./settingsFormContext";

const SectionNav = ({ active, editedSections, errorSections }) => {
  const { goToSection, t } = useSettingsForm();
  const title = (id) => t(`settings.sections.${id}.title`);
  const mark = (id) => {
    if (errorSections.has(id)) return "error";
    return editedSections.has(id) ? "edited" : null;
  };

  return (
    <nav className="ae-set-nav" aria-label={t("settings.nav.label")}>
      <ul>
        {SECTION_IDS.map((id) => (
          <li key={id}>
            <a
              href={`#ae-settings-${id}`}
              aria-current={active === id ? "true" : undefined}
              onClick={(event) => { event.preventDefault(); goToSection(id); }}
            >
              <span>{title(id)}</span>
              {mark(id) && <span className={`ae-set-nav-mark is-${mark(id)}`}>{t(`settings.nav.${mark(id)}`)}</span>}
            </a>
          </li>
        ))}
      </ul>
      <label className="ae-set-nav-select">
        <span>{t("settings.nav.jump")}</span>
        <select className="ae-set-input ae-set-select" value={active} onChange={(event) => goToSection(event.target.value, { keepFocus: true })}>
          {SECTION_IDS.map((id) => (
            <option key={id} value={id}>{mark(id) ? `${title(id)} (${t(`settings.nav.${mark(id)}`)})` : title(id)}</option>
          ))}
        </select>
      </label>
    </nav>
  );
};

export default SectionNav;
