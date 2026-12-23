import axios from "axios";
import { getApiBaseUrl } from "./config";
import {
  getToken,
  getRefreshToken,
  refreshAccessToken,
  clearSession,
  emitSessionExpired,
  isAuthFailure,
} from "./session";

const api = axios.create({
  headers: { "Content-Type": "application/json" },
});

// ── Cold-start handling ─────────────────────────────────────────────────────
// Render's free tier sleeps idle services. The first request after sleep can
// take up to ~60s while the instance boots. We give the first request a long
// timeout, retry network/timeout/502/503/504 failures with backoff, and expose
// a "waking" state so the UI can show the "Waking up the server..." overlay.
export const FIRST_REQUEST_TIMEOUT_MS = 60000;
export const REQUEST_TIMEOUT_MS = 20000;
const MAX_WAKE_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 1500;

const wakeListeners = new Set();
let wakeState = { waking: false, attempt: 0, message: "" };
let serverAwake = false;

export function getServerWakeState() {
  return wakeState;
}

export function onServerWakeChange(handler) {
  wakeListeners.add(handler);
  return () => wakeListeners.delete(handler);
}

function setWakeState(patch) {
  wakeState = { ...wakeState, ...patch };
  wakeListeners.forEach((handler) => {
    try {
      handler(wakeState);
    } catch {
      // Listener failures must not break requests.
    }
  });
}

// ── Licence / password state events ─────────────────────────────────────────
export const LICENCE_ERROR_CODES = [
  "LICENCE_NOT_ACTIVATED",
  "LICENCE_SUSPENDED",
  "LICENCE_EXPIRED",
  "PASSWORD_CHANGE_REQUIRED",
];

const licenceErrorHandlers = new Set();

export function onLicenceError(handler) {
  licenceErrorHandlers.add(handler);
  return () => licenceErrorHandlers.delete(handler);
}

function emitLicenceError(code, message) {
  licenceErrorHandlers.forEach((handler) => {
    try {
      handler({ code, message });
    } catch {
      // Ignore listener errors.
    }
  });
}

// Lets the socket layer report the same licence/password blocks as REST.
export function reportLicenceError(code, message = "") {
  if (LICENCE_ERROR_CODES.includes(code)) emitLicenceError(code, message);
}

// Prefer the backend's safe { message } payload, while staying compatible with
// older { error } responses and network failures.
export function getApiErrorMessage(error, fallback = "Request failed") {
  if (error?.code === "ECONNABORTED" && !error?.response) {
    return "The server is taking longer than expected to wake up. Please try again.";
  }
  if (!error?.response && error?.message === "Network Error") {
    return "Unable to reach the server. Check your connection and try again.";
  }
  return (
    error?.response?.data?.message ||
    error?.response?.data?.error ||
    error?.message ||
    fallback
  );
}

export function getApiErrorCode(error) {
  return error?.response?.data?.code || "";
}

function isAuthEndpoint(url = "") {
  return /\/auth\/(login|register|refresh|forgot-password|reset-password)/.test(
    url
  );
}

function isWakeRetryable(error) {
  if (!error || !error.config && !error.isAxiosError) return false;
  if (error.response) {
    return [502, 503, 504].includes(error.response.status);
  }
  return (
    error.code === "ECONNABORTED" ||
    error.code === "ERR_NETWORK" ||
    error.code === "ETIMEDOUT"
  );
}

function canRetryWake(error) {
  const config = error?.config;
  if (!config) return false;
  const method = String(config.method || "get").toLowerCase();
  const url = config.url || "";
  // Only retry read requests and the two idempotent auth handshakes. Writes
  // are never replayed automatically to avoid duplicate side effects.
  const safeMethod =
    method === "get" || /\/auth\/(login|refresh)$/.test(url);
  return safeMethod;
}

api.interceptors.request.use((config) => {
  config.baseURL = getApiBaseUrl();
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  if (!config.timeout) {
    config.timeout = serverAwake ? REQUEST_TIMEOUT_MS : FIRST_REQUEST_TIMEOUT_MS;
  }
  if (!serverAwake && !config.__skipWakeOverlay) {
    setWakeState({
      waking: true,
      attempt: config.__retryCount || 0,
      message: "Waking up the server...",
    });
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    serverAwake = true;
    if (wakeState.waking) {
      setWakeState({ waking: false, attempt: 0, message: "" });
    }
    return response;
  },
  async (error) => {
    // Ignore canceled requests (AbortController / StrictMode re-mounts)
    if (axios.isCancel(error) || error.code === "ERR_CANCELED") {
      return Promise.reject(error);
    }

    const { config, response } = error;
    const status = response?.status;
    const url = config?.url || "";

    // Wake-up retry with exponential backoff (network/timeout or proxy 502-504).
    const retryCount = config?.__retryCount || 0;
    if (
      canRetryWake(error) &&
      isWakeRetryable(error) &&
      retryCount < MAX_WAKE_RETRIES
    ) {
      config.__retryCount = retryCount + 1;
      config.timeout = FIRST_REQUEST_TIMEOUT_MS;
      setWakeState({
        waking: true,
        attempt: retryCount + 1,
        message: "Waking up the server...",
      });
      await new Promise((resolve) =>
        setTimeout(resolve, RETRY_BASE_DELAY_MS * 2 ** retryCount)
      );
      return api(config);
    }

    // Any HTTP response means the server is awake.
    if (response) serverAwake = true;
    if (wakeState.waking) {
      setWakeState({ waking: false, attempt: 0, message: "" });
    }

    // Surface licence/password blocks so the app can switch screens.
    if (status === 403 && config) {
      const code = response?.data?.code;
      if (LICENCE_ERROR_CODES.includes(code)) {
        emitLicenceError(code, response?.data?.message || "");
      }
    }

    // Try exactly one refresh for an expired access token, then replay the
    // original request with the new token. Auth endpoints are excluded so a
    // failed login/refresh cannot recursively refresh itself.
    const canRetry =
      status === 401 &&
      config &&
      !config.__isRetry &&
      !isAuthEndpoint(url) &&
      Boolean(getRefreshToken());

    if (canRetry) {
      try {
        const token = await refreshAccessToken();
        config.__isRetry = true;
        config.headers = {
          ...config.headers,
          Authorization: `Bearer ${token}`,
        };
        return api(config);
      } catch (refreshError) {
        if (isAuthFailure(refreshError)) {
          clearSession();
          emitSessionExpired();
        } else {
          console.error("Token refresh failed:", refreshError.message);
        }
        return Promise.reject(refreshError);
      }
    }

    // Legacy sessions (or a refresh token that was rejected) cannot recover;
    // clear them once instead of leaving the UI in a half-authenticated state.
    if (
      status === 401 &&
      !isAuthEndpoint(url) &&
      (config?.__isRetry || !getRefreshToken())
    ) {
      clearSession();
      emitSessionExpired();
    }

    // Expected auth failures are already surfaced in the UI (login/reset
    // forms), so logging them again only duplicates console noise.
    const expectedAuthFailure =
      status === 401 ||
      status === 403 ||
      (isAuthEndpoint(url) && status >= 400 && status < 500);
    if (!expectedAuthFailure) {
      const backendMessage = response?.data?.message || response?.data?.error;
      const method = String(config?.method || "get").toUpperCase();
      console.error(
        `API Error [${status ?? "network"}] ${method} ${url}: ${
          backendMessage || error.message || "Request failed"
        }`
      );
    }

    return Promise.reject(error);
  }
);

export default api;
