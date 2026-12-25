import axios from "axios";
import toast from "react-hot-toast";
import i18n from "../i18n/index.js";
import { rateLimitCopyKey } from "../utils/apiErrorCopy.js";
import { API_URL } from "./apiBase.js";
import { createSharedGet } from "../utils/sharedGet.js";
import { noteDataChange } from "../utils/dataChanges.js";

export { API_URL };

// Create axios instance
const api = axios.create({
  baseURL: API_URL,
  timeout: 60000,
  headers: {
    "Content-Type": "application/json",
  },
});

// For the small lists several components need while a page starts. A request
// with an abort signal belongs to one caller, so it must use api.get instead.
export const sharedGet = createSharedGet(
  (url, config) => api.get(url, config),
  () => `${localStorage.getItem("token")}|${i18n.language}`,
);

let isRefreshing = false;
let refreshSubscribers = [];

const TOAST_COOLDOWN_MS = {
  permission: 15000,
  rateLimit: 60000,
  server: 60000,
  timeout: 60000,
  network: 65000,
};

const lastToastAt = new Map();

const shouldShowToast = (key, cooldownMs) => {
  const now = Date.now();
  const lastShown = lastToastAt.get(key) || 0;
  if (now - lastShown < cooldownMs) return false;
  lastToastAt.set(key, now);
  return true;
};

const showRateLimitedErrorToast = (key, message, cooldownMs, id) => {
  if (!shouldShowToast(key, cooldownMs)) return;
  toast.error(message, id ? { id } : undefined);
};

// A rate-limit refusal is shown from the code the server sent, not from its
// English sentence, so an Arabic teacher reads Arabic.
const rateLimitMessage = (code) => {
  const key = rateLimitCopyKey(code);
  const message = i18n.t(`rateLimit.${key}`, { defaultValue: "" });
  if (message && message !== `rateLimit.${key}`) return message;
  return "Too many requests. Please wait a moment and try again.";
};

const isSilentBackgroundRequest = (requestUrl = "") => {
  const url = String(requestUrl || "");
  return (
    url.includes("/behavior/events") || url.includes("/behavior/sessions/")
  );
};

const subscribeTokenRefresh = (callback) => {
  refreshSubscribers.push(callback);
};

const onRefreshed = (nextToken) => {
  refreshSubscribers.forEach((callback) => callback(nextToken));
  refreshSubscribers = [];
};

// Requests made before anyone is signed in. Their 401s mean "wrong details",
// not "session expired".
const AUTH_ENTRY_PATHS = ["/auth/login", "/auth/register", "/auth/forgot-password", "/auth/reset-password"];
const isAuthEntryRequest = (url = "") => AUTH_ENTRY_PATHS.some((path) => String(url).includes(path));

const clearAuthStorage = () => {
  localStorage.removeItem("token");
  localStorage.removeItem("refreshToken");
  localStorage.removeItem("user");
};

// Request interceptor - add auth token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("token");
    const behaviorSessionId = localStorage.getItem("behavior_session_id");
    const currentAcademicYear = localStorage.getItem("currentAcademicYear");
    const requestUrl = config.url || "";
    if (String(config.method || "get").toLowerCase() !== "get") sharedGet.forget();
    noteDataChange(config);
    const isAuthRequest =
      requestUrl.startsWith("/auth/") || requestUrl.includes("/auth/");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    if (behaviorSessionId) {
      config.headers["x-session-id"] = behaviorSessionId;
    }
    if (currentAcademicYear && !isAuthRequest) {
      config.headers["x-academic-year"] = currentAcademicYear;
    } else if (isAuthRequest && config.headers["x-academic-year"]) {
      delete config.headers["x-academic-year"];
    }
    const selectedSemester = localStorage.getItem("selectedSemester");
    if (selectedSemester && selectedSemester !== "null" && !isAuthRequest) {
      config.headers["x-academic-semester"] = selectedSemester;
    }
    // The server localizes domain errors from this header; the app's chosen
    // language wins over the browser locale.
    config.headers["Accept-Language"] = i18n.language || "en";
    // Session billing cuts days and months on the user's own clock. Sent as a
    // query value, not a header, so no CORS change is needed.
    if (String(config.url || "").startsWith("/finance/billing")) {
      try {
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (zone) config.params = { ...(config.params || {}), tz: zone };
      } catch {
        // Older browsers: the server falls back to the school's zone.
      }
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  },
);

// Response interceptor - handle errors
api.interceptors.response.use(
  (response) => {
    noteDataChange(response.config);
    return response;
  },
  async (error) => {
    const originalRequest = error.config || {};
    const status = error.response?.status;
    const requestUrl = String(originalRequest.url || "");
    const silent = Boolean(originalRequest.skipErrorToast);

    // Ignore canceled requests and telemetry requests to avoid noisy UX.
    if (
      error.code === "ERR_CANCELED" ||
      isSilentBackgroundRequest(requestUrl)
    ) {
      return Promise.reject(error);
    }

    if (error.response?.data?.code === "GMAIL_REAUTH_REQUIRED") {
      window.dispatchEvent(new CustomEvent("google-reauth-required"));
      return Promise.reject(error);
    }

    // A quick check that waits for its practice is a next step, not a refusal:
    // the page names the practice, so no error message pops up over it.
    if (error.response?.data?.code === "SUPPORT_RECHECK_LOCKED") {
      return Promise.reject(error);
    }

    if (status === 401 && localStorage.getItem("supportPreview") === "true") {
      return Promise.reject(error);
    }

    // A 401 from signing in (wrong password) or from a call that opted out is
    // the caller's to show; it is not an expired session, so never reload.
    if (status === 401 && (originalRequest?.skipAuthRedirect || isAuthEntryRequest(requestUrl))) {
      return Promise.reject(error);
    }

    if (
      status === 401 &&
      !requestUrl.includes("/auth/refresh") &&
      !originalRequest._retry
    ) {
      const refreshToken = localStorage.getItem("refreshToken");
      if (!refreshToken) {
        clearAuthStorage();
        window.location.href = "/login";
        return Promise.reject(error);
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          subscribeTokenRefresh((nextToken) => {
            if (!nextToken) {
              reject(error);
              return;
            }
            originalRequest.headers = originalRequest.headers || {};
            originalRequest.headers.Authorization = `Bearer ${nextToken}`;
            resolve(api(originalRequest));
          });
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshResponse = await axios.post(
          `${API_URL}/auth/refresh`,
          { refreshToken },
          { headers: { "Content-Type": "application/json" } },
        );

        const nextToken = refreshResponse?.data?.data?.token;
        const nextRefreshToken = refreshResponse?.data?.data?.refreshToken;
        if (!nextToken) {
          throw new Error("Token refresh failed");
        }

        localStorage.setItem("token", nextToken);
        if (nextRefreshToken) {
          localStorage.setItem("refreshToken", nextRefreshToken);
        }

        onRefreshed(nextToken);
        originalRequest.headers = originalRequest.headers || {};
        originalRequest.headers.Authorization = `Bearer ${nextToken}`;
        return api(originalRequest);
      } catch (refreshError) {
        onRefreshed(null);
        clearAuthStorage();
        window.location.href = "/login";
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    if (status === 401) {
      clearAuthStorage();
      window.location.href = "/login";
    }

    // FE-003: Provide user feedback for common error categories. Deliberately
    // silent for callers that handle the failure themselves (e.g. retries).
    if (!silent) {
      if (status === 403) {
        // The server knows why (module disabled, plan locked, wrong role), so
        // show its reason instead of a blanket "no permission" sentence.
        const serverMessage = error.response?.data?.message;
        showRateLimitedErrorToast(
          "permission-403",
          serverMessage || "You do not have permission to perform this action.",
          TOAST_COOLDOWN_MS.permission,
          "permission-403",
        );
      } else if (status === 429) {
        showRateLimitedErrorToast(
          "rate-limit-429",
          rateLimitMessage(error.response?.data?.code),
          TOAST_COOLDOWN_MS.rateLimit,
          "rate-limit-429",
        );
      } else if (status >= 500) {
        showRateLimitedErrorToast(
          "server-5xx",
          "Server error. Please try again later.",
          TOAST_COOLDOWN_MS.server,
          "server-5xx",
        );
      } else if (error.code === "ECONNABORTED") {
        showRateLimitedErrorToast(
          "timeout",
          "Request timed out. Please check your connection and try again.",
          TOAST_COOLDOWN_MS.timeout,
          "timeout",
        );
      } else if (!error.response) {
        showRateLimitedErrorToast(
          "network-offline",
          "Unable to reach the school server. Please try again in a moment.",
          TOAST_COOLDOWN_MS.network,
          "network-offline",
        );
      }
    }

    return Promise.reject(error);
  },
);

export default api;
