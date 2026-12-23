import axios from "axios";
import { getApiBaseUrl, getDesktopBridge } from "./config";

// Single source of truth for the session. Keeping token access here lets the
// REST client and the shared socket refresh in lockstep.
//
// In the Electron desktop app tokens are persisted through the main process
// using Electron safeStorage (OS-backed encryption) when available; browsers
// and systems without safeStorage fall back to localStorage.
const TOKEN_KEY = "token";
const REFRESH_TOKEN_KEY = "refreshToken";
const USER_KEY = "user";
const AGENCY_KEY = "agency";

const sessionExpiredHandlers = new Set();
let refreshPromise = null;

function secureStoreAvailable() {
  const bridge = getDesktopBridge();
  try {
    return Boolean(bridge?.secureStore?.isAvailable?.());
  } catch {
    return false;
  }
}

function readStored(key) {
  const bridge = getDesktopBridge();
  if (secureStoreAvailable() && bridge?.secureStore?.getItem) {
    try {
      const value = bridge.secureStore.getItem(key);
      if (value !== null && value !== undefined) return value;
    } catch {
      // Fall through to localStorage.
    }
  }
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key, value) {
  const bridge = getDesktopBridge();
  let wroteSecure = false;
  if (secureStoreAvailable() && bridge?.secureStore?.setItem) {
    try {
      bridge.secureStore.setItem(key, String(value));
      wroteSecure = true;
    } catch {
      // Fall back to localStorage below.
    }
  }
  try {
    if (wroteSecure) {
      // Avoid leaving a stale plaintext copy when secure storage is active.
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, String(value));
    }
  } catch {
    if (!wroteSecure) throw new Error("Unable to persist session");
  }
}

function removeStored(key) {
  const bridge = getDesktopBridge();
  if (bridge?.secureStore?.removeItem) {
    try {
      bridge.secureStore.removeItem(key);
    } catch {
      // Ignore and still clear localStorage.
    }
  }
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing else to clear.
  }
}

export function getToken() {
  return readStored(TOKEN_KEY);
}

export function getRefreshToken() {
  return readStored(REFRESH_TOKEN_KEY);
}

export function getStoredUser() {
  try {
    const raw = readStored(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredUser(user) {
  if (user) writeStored(USER_KEY, JSON.stringify(user));
  else removeStored(USER_KEY);
}

export function getStoredAgency() {
  try {
    const raw = readStored(AGENCY_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredAgency(agency) {
  if (agency) writeStored(AGENCY_KEY, JSON.stringify(agency));
  else removeStored(AGENCY_KEY);
}

export function setTokens({ token, refreshToken } = {}) {
  if (token) writeStored(TOKEN_KEY, token);
  else removeStored(TOKEN_KEY);
  if (refreshToken) writeStored(REFRESH_TOKEN_KEY, refreshToken);
  else removeStored(REFRESH_TOKEN_KEY);
}

export function setSession({ token, refreshToken, user, agency } = {}) {
  setTokens({ token, refreshToken });
  setStoredUser(user);
  if (agency !== undefined) setStoredAgency(agency);
}

export function clearSession() {
  removeStored(TOKEN_KEY);
  removeStored(REFRESH_TOKEN_KEY);
  removeStored(USER_KEY);
  removeStored(AGENCY_KEY);
}

export function onSessionExpired(handler) {
  sessionExpiredHandlers.add(handler);
  return () => sessionExpiredHandlers.delete(handler);
}

export function emitSessionExpired() {
  sessionExpiredHandlers.forEach((handler) => {
    try {
      handler();
    } catch {
      // One faulty listener must not stop the remaining listeners.
    }
  });
}

export function isAuthFailure(error) {
  const status = error?.response?.status;
  return (
    status === 400 ||
    status === 401 ||
    status === 403 ||
    error?.code === "NO_REFRESH_TOKEN"
  );
}

// Exchanges the refresh token for a new access token. Concurrent callers share
// one request so a burst of 401s/socket errors only refreshes once.
export function refreshAccessToken() {
  if (refreshPromise) return refreshPromise;

  const refreshToken = getRefreshToken();
  if (!refreshToken) {
    return Promise.reject(
      Object.assign(new Error("No refresh token available"), {
        code: "NO_REFRESH_TOKEN",
      })
    );
  }

  // Refresh can be the first request after the free Render service went to
  // sleep, so it gets the same long cold-start timeout as api.js.
  refreshPromise = axios
    .post(
      `${getApiBaseUrl()}/auth/refresh`,
      { refreshToken },
      { timeout: 60000 }
    )
    .then(({ data }) => {
      if (!data?.token) {
        throw new Error("Refresh response did not include a token");
      }
      setTokens({ token: data.token, refreshToken: data.refreshToken });
      if (data.user) setStoredUser(data.user);
      if (data.agency !== undefined) setStoredAgency(data.agency);
      return data.token;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
}
