import { useCallback, useState } from "react";
import { useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import { PERMISSIONS } from "../../../../constants/permissions";
import { selectUser } from "../../../../store/slices/authSlice";
import { selectHasFeature } from "../../../../store/slices/schoolFeaturesSlice";
import useAcademicExcellenceSettings from "./hooks/useAcademicExcellenceSettings";
import AssessmentPolicySettings from "./AssessmentPolicySettings";
import TeachingStatusSettings from "./TeachingStatusSettings";
import AdminStandardsSummary from "./AdminStandardsSummary";
import { teachingStatusBandsProblem } from "./teachingStatusChecks";
import "./AdminAcademicExcellenceDashboard.css";

const TABS = [
  { key: "analytics", labelKey: "adminSummary.tabs.analytics" },
  { key: "settings", labelKey: "adminSummary.tabs.settings" },
];

const AdminAcademicExcellenceDashboard = () => {
  const user = useSelector(selectUser);
  const hasCurriculumLoop = useSelector((state) => selectHasFeature(state, "curriculumLoop"));
  const { t } = useTranslation("curriculumLoop");
  const [activeTab, setActiveTab] = useState("analytics");

  const [localSettings, setLocalSettings] = useState(null);

  const { aeSettings, savingSettings, saveSettings } = useAcademicExcellenceSettings();
  const settings = localSettings ?? aeSettings;

  const hasPermission = useCallback(
    (perm) => {
      if (!user) return false;
      if (user.role === "super_admin" || user.role === "admin") return true;
      return user.permissions?.includes(perm) ?? false;
    },
    [user],
  );

  const updateSettingField = (path, value) => {
    setLocalSettings((prev) => {
      const base = prev ?? aeSettings;
      if (!base) return prev;
      const next = JSON.parse(JSON.stringify(base));
      const keys = path.split(".");
      let obj = next;
      for (let i = 0; i < keys.length - 1; i++) {
        if (!obj[keys[i]]) obj[keys[i]] = {};
        obj = obj[keys[i]];
      }
      obj[keys[keys.length - 1]] = value;
      return next;
    });
  };

  const handleSaveSettings = async () => {
    if (!settings) return;
    try {
      await saveSettings(localSettings ?? settings);
    } catch {
      /* toast */
    }
  };

  return (
    <div className="admin-academic-excellence-dashboard">
      <header className="admin-ae-header">
        <div>
          <h1>{t("adminSummary.title")}</h1>
          <p>{t("adminSummary.pageSubtitle")}</p>
        </div>
      </header>

      <nav className="admin-ae-tabs">
        {TABS.map((tab) => {
          if (tab.key === "settings" && !hasPermission(PERMISSIONS.MANAGE_ACADEMIC_EXCELLENCE_SETTINGS)) return null;
          return (
            <button
              key={tab.key}
              type="button"
              className={`admin-ae-tab${activeTab === tab.key ? " active" : ""}`}
              onClick={() => setActiveTab(tab.key)}
            >
              {t(tab.labelKey)}
            </button>
          );
        })}
      </nav>

      {activeTab === "analytics" && (
        hasCurriculumLoop ? <AdminStandardsSummary /> : <div className="admin-ae-empty">{t("adminSummary.loopOff")}</div>
      )}

      {activeTab === "settings" && hasPermission(PERMISSIONS.MANAGE_ACADEMIC_EXCELLENCE_SETTINGS) && (
        <section className="admin-ae-panel">
          <h2>{t("adminSummary.settingsHeading")}</h2>
          {settings ? (
            <div className="admin-ae-settings-grid">
              <AssessmentPolicySettings settings={settings} updateSettingField={updateSettingField} />
              <TeachingStatusSettings settings={settings} updateSettingField={updateSettingField} />

              <button
                type="button"
                className="admin-ae-btn-primary"
                style={{ marginTop: "0.75rem", justifySelf: "start" }}
                disabled={savingSettings || Boolean(teachingStatusBandsProblem(settings?.teachingStatus))}
                onClick={handleSaveSettings}
              >
                {savingSettings ? t("adminSummary.saving") : t("adminSummary.save")}
              </button>
            </div>
          ) : (
            <div className="admin-ae-empty">{t("adminSummary.settingsLoading")}</div>
          )}
        </section>
      )}
    </div>
  );
};

export default AdminAcademicExcellenceDashboard;
