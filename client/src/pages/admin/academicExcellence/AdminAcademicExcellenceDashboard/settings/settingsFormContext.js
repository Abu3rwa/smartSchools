import { createContext, useContext } from "react";

export const SettingsFormContext = createContext(null);

export const useSettingsForm = () => useContext(SettingsFormContext);
