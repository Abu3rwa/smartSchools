import { useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import api from "../../../../../config/api";
import { selectUser } from "../../../../../store/slices/authSlice";

const useAcademicExcellenceSettings = () => {
  const user = useSelector(selectUser);
  const schoolId = user?.school?._id || user?.school || "";

  const [aeSettings, setAeSettings] = useState(null);
  // null, "failed" or "denied"
  const [loadError, setLoadError] = useState(null);

  const loadSettings = useCallback(async () => {
    if (!schoolId) return;
    setLoadError(null);
    try {
      const res = await api.get(`/schools/${schoolId}/academic-excellence/settings`);
      if (!res.data?.data) throw new Error("The settings response was empty");
      setAeSettings(res.data.data);
    } catch (error) {
      setLoadError(error?.response?.status === 403 ? "denied" : "failed");
    }
  }, [schoolId]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  // The server answers a save with the settings it now holds.
  const saveSettings = useCallback(async (update) => {
    const res = await api.patch(`/schools/${schoolId}/academic-excellence/settings`, update);
    if (!res.data?.data) throw new Error("The save response was empty");
    setAeSettings(res.data.data);
  }, [schoolId]);

  return { aeSettings, loadError, loadSettings, saveSettings };
};

export default useAcademicExcellenceSettings;
