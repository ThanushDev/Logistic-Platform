// Central place for the API/Socket base URL and runtime desktop settings.
//
// Resolution order:
//   1. Electron runtime override (saved from the in-app Server Settings screen)
//   2. Build-time VITE_API_URL
//   3. Production default (documented Render service URL)
//   4. Local development default (http://localhost:4000/api)

// Documented default Render backend. Override with VITE_API_URL at build time
// if your Render service uses a different name.
export const DEFAULT_PRODUCTION_API_URL = "https://logistics-engine.onrender.com/api";
export const DEFAULT_DEV_API_URL = "http://localhost:4000/api";

const RUNTIME_API_KEY = "logix_api_url";

export function getDesktopBridge() {
  if (typeof window === "undefined") return null;
  return window.logixDesktop || null;
}

export function isDesktop() {
  return Boolean(getDesktopBridge()?.isDesktop);
}

export function normalizeApiUrl(value) {
  if (typeof value !== "string") return "";
  let trimmed = value.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (!/^https?:\/\//i.test(trimmed)) trimmed = `https://${trimmed}`;
  try {
    const url = new URL(trimmed);
    if (!/^https?:$/.test(url.protocol)) return "";
    return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
  } catch {
    return "";
  }
}

export function getRuntimeApiUrl() {
  const bridge = getDesktopBridge();
  if (!bridge?.runtime?.getApiUrl) return "";
  try {
    return normalizeApiUrl(bridge.runtime.getApiUrl());
  } catch {
    return "";
  }
}

export function getBuildApiUrl() {
  const configured = normalizeApiUrl(import.meta.env.VITE_API_URL || "");
  if (configured) return configured;
  return import.meta.env.PROD ? DEFAULT_PRODUCTION_API_URL : DEFAULT_DEV_API_URL;
}

export function getApiBaseUrl() {
  return getRuntimeApiUrl() || getBuildApiUrl();
}

export function setRuntimeApiUrl(value) {
  const normalized = normalizeApiUrl(value);
  const bridge = getDesktopBridge();
  if (bridge?.runtime?.setApiUrl) {
    bridge.runtime.setApiUrl(normalized);
  } else {
    try {
      if (normalized) localStorage.setItem(RUNTIME_API_KEY, normalized);
      else localStorage.removeItem(RUNTIME_API_KEY);
    } catch {
      // Storage can be unavailable in private/locked-down contexts.
    }
  }
  return normalized;
}

export function resetRuntimeApiUrl() {
  return setRuntimeApiUrl("");
}

export function getSocketOriginFromApi(apiUrl = getApiBaseUrl()) {
  try {
    return new URL(apiUrl, window.location.origin).origin;
  } catch {
    return import.meta.env.PROD
      ? new URL(DEFAULT_PRODUCTION_API_URL).origin
      : "http://localhost:4000";
  }
}
