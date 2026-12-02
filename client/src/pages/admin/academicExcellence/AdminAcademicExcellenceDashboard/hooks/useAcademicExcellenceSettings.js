import { useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import api from "../../../../../config/api";
import { selectUser } from "../../../../../store/slices/authSlice";

const useAcademicExcellenceSettings = () => {
  const user = useSelector(selectUser);
  const schoolId = user?.school?._id || user?.school || "";

  const [aeSettings, setAeSettings] = useState(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const loadSettings = useCallback(async () => {
    if (!schoolId) return;
    try {
      const res = await api.get(`/schools/${schoolId}/academic-excellence/settings`);
      setAeSettings(res.data?.data || null);
    } catch {
      /* non-critical: the panel shows its loading/empty state */
    }
  }, [schoolId]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const saveSettings = useCallback(async (settings) => {
    if (!schoolId) return;
    setSavingSettings(true);
    try {
      await api.patch(`/schools/${schoolId}/academic-excellence/settings`, settings);
      await loadSettings();
    } finally {
      setSavingSettings(false);
    }
  }, [schoolId, loadSettings]);

  return { schoolId, aeSettings, savingSettings, saveSettings };
};

export default useAcademicExcellenceSettings;
