import { useCallback, useState } from "react";
import { useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import ConfirmDialog from "../../../../components/common/ConfirmDialog";
import { PERMISSIONS } from "../../../../constants/permissions";
import { selectUser } from "../../../../store/slices/authSlice";
import { selectHasFeature } from "../../../../store/slices/schoolFeaturesSlice";
import useAcademicExcellenceSettings from "./hooks/useAcademicExcellenceSettings";
import AcademicExcellenceSettings from "./settings/AcademicExcellenceSettings";
import useLeaveGuard from "./settings/useLeaveGuard";
import AdminStandardsSummary from "./AdminStandardsSummary";
import "./AdminAcademicExcellenceDashboard.css";

const TABS = [
  { key: "analytics", labelKey: "adminSummary.tabs.analytics" },
  { key: "settings", labelKey: "adminSummary.tabs.settings" },
];

const SETTINGS_HASH = "#ae-settings-";

const AdminAcademicExcellenceDashboard = () => {
  const user = useSelector(selectUser);
  const hasCurriculumLoop = useSelector((state) => selectHasFeature(state, "curriculumLoop"));
  const { t } = useTranslation("curriculumLoop");
  const [activeTab, setActiveTab] = useState(
    () => (window.location.hash.startsWith(SETTINGS_HASH) ? "settings" : "analytics"),
  );
  const [settingsDirty, setSettingsDirty] = useState(false);
  const leaveGuard = useLeaveGuard(settingsDirty);

  const { aeSettings, loadError, loadSettings, saveSettings } = useAcademicExcellenceSettings();

  const hasPermission = useCallback(
    (perm) => {
      if (!user) return false;
      if (user.role === "super_admin" || user.role === "admin") return true;
      return user.permissions?.includes(perm) ?? false;
    },
    [user],
  );

  const canOpenSettings = hasPermission(PERMISSIONS.MANAGE_ACADEMIC_EXCELLENCE_SETTINGS);
  // The server accepts saves only from an account acting as an admin.
  const canEditSettings = user?.role === "admin" || user?.role === "super_admin";
  const onSettings = activeTab === "settings";

  const renderSettings = () => {
    if (!canOpenSettings || loadError === "denied") {
      return (
        <div className="admin-ae-empty" role="alert">
          <h2>{t("settings.noPermission.title")}</h2>
          <p>{t("settings.noPermission.body")}</p>
        </div>
      );
    }
    if (loadError) {
      return (
        <div className="admin-ae-error" role="alert">
          <p>{t("settings.loadFailed")}</p>
          <button type="button" className="admin-ae-btn" onClick={loadSettings}>{t("settings.retry")}</button>
        </div>
      );
    }
    if (!aeSettings) return <div className="admin-ae-loading" role="status">{t("settings.loading")}</div>;
    return (
      <AcademicExcellenceSettings
        saved={aeSettings}
        readOnly={!canEditSettings}
        userId={user?._id || user?.id}
        onSave={saveSettings}
        onDirtyChange={setSettingsDirty}
      />
    );
  };

  return (
    <div className="admin-academic-excellence-dashboard">
      <header className="admin-ae-header">
        <div>
          <h1>{onSettings ? t("settings.title") : t("adminSummary.title")}</h1>
          <p>{onSettings ? t("settings.subtitle") : t("adminSummary.pageSubtitle")}</p>
        </div>
      </header>

      <nav className="admin-ae-tabs">
        {TABS.map((tab) => {
          if (tab.key === "settings" && !canOpenSettings) return null;
          return (
            <button
              key={tab.key}
              type="button"
              className={`admin-ae-tab${activeTab === tab.key ? " active" : ""}`}
              aria-current={activeTab === tab.key ? "page" : undefined}
              onClick={() => {
                if (tab.key !== activeTab) leaveGuard.guard(() => setActiveTab(tab.key));
              }}
            >
              {t(tab.labelKey)}
            </button>
          );
        })}
      </nav>

      {activeTab === "analytics" && (
        hasCurriculumLoop ? <AdminStandardsSummary /> : <div className="admin-ae-empty">{t("adminSummary.loopOff")}</div>
      )}

      {onSettings && renderSettings()}

      <div className="ae-set-dialog">
        <ConfirmDialog
          open={leaveGuard.asking}
          title={t("settings.leave.title")}
          message={t("settings.leave.body")}
          confirmLabel={t("settings.leave.confirm")}
          cancelLabel={t("settings.leave.back")}
          closeLabel={t("settings.review.close")}
          onConfirm={leaveGuard.leave}
          onCancel={leaveGuard.stay}
        />
      </div>
    </div>
  );
};

export default AdminAcademicExcellenceDashboard;
