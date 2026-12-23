import { io } from "socket.io-client";
import {
  getApiBaseUrl,
  getRuntimeApiUrl,
  getSocketOriginFromApi,
} from "./config";
import {
  getToken,
  getRefreshToken,
  refreshAccessToken,
  clearSession,
  emitSessionExpired,
} from "./session";
import { LICENCE_ERROR_CODES, reportLicenceError } from "./api";

// Derived from the (possibly runtime-overridden) API URL so a deployment or
// desktop settings change only has to configure VITE_API_URL.
export function resolveSocketUrl() {
  // A runtime override (desktop Server settings) always wins so the socket
  // follows the same backend as the REST client.
  if (!getRuntimeApiUrl() && import.meta.env.VITE_SOCKET_URL) {
    return String(import.meta.env.VITE_SOCKET_URL).replace(/\/+$/, "");
  }
  return getSocketOriginFromApi(getApiBaseUrl());
}

const AUTH_ERROR_CODES = new Set([
  "TOKEN_EXPIRED",
  "TOKEN_INVALID",
  "TOKEN_MISSING",
]);

let socket = null;
let socketUrl = "";
let authRetryInFlight = false;
let authRetryUsed = false;
let lastTransportErrorAt = 0;

function isAuthError(error) {
  if (AUTH_ERROR_CODES.has(error?.data?.code)) return true;
  return /token|authentication|unauthorized/i.test(String(error?.message || ""));
}

function expireSession() {
  clearSession();
  emitSessionExpired();
  if (socket) socket.disconnect();
}

// Runs at most once per connection burst. A successful `connect` resets the
// guard; a second rejection after a successful refresh signs the user out.
async function handleAuthError() {
  if (authRetryInFlight) return;

  if (authRetryUsed) {
    expireSession();
    return;
  }

  authRetryUsed = true;
  authRetryInFlight = true;
  try {
    if (!getRefreshToken()) {
      throw Object.assign(new Error("No refresh token available"), {
        code: "NO_REFRESH_TOKEN",
      });
    }
    await refreshAccessToken();
    // The auth callback reads the freshly stored token on the next handshake.
    if (socket && !socket.connected) socket.connect();
  } catch {
    expireSession();
  } finally {
    authRetryInFlight = false;
  }
}

function createSocket() {
  socketUrl = resolveSocketUrl();
  const instance = io(socketUrl, {
    autoConnect: false,
    // Read the token at handshake time so reconnects and token refreshes never
    // reuse a stale credential captured when the socket was created.
    auth: (callback) => callback({ token: getToken() || "" }),
    transports: ["websocket"],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 15000,
    randomizationFactor: 0.5,
    timeout: 20000,
  });

  instance.on("connect", () => {
    authRetryUsed = false;
  });

  instance.on("connect_error", (error) => {
    if (isAuthError(error)) {
      handleAuthError();
      return;
    }

    // Licence/password blocks reported by the socket handshake switch the UI
    // to the activation / blocked / password-change screens just like REST.
    const code = error?.data?.code;
    if (LICENCE_ERROR_CODES.includes(code)) {
      reportLicenceError(code, error?.data?.message || "");
      return;
    }
    if (code && code.startsWith("LICENCE_")) return;

    const now = Date.now();
    if (now - lastTransportErrorAt > 15000) {
      lastTransportErrorAt = now;
      console.warn(
        "Socket connection error:",
        error?.message || "unknown error"
      );
    }
  });

  return instance;
}

export function getSocket() {
  const desiredUrl = resolveSocketUrl();
  if (socket && socketUrl !== desiredUrl) {
    socket.disconnect();
    socket = null;
  }
  if (!socket) socket = createSocket();
  // Never open a connection without a token: the server would reject it and
  // the resulting loop is exactly what produced the original console error.
  if (getToken() && !socket.connected && !socket.active) socket.connect();
  return socket;
}

export function connectSocket() {
  if (!getToken()) return null;
  const instance = getSocket();
  if (!instance.connected && !instance.active) instance.connect();
  return instance;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
  socketUrl = "";
  authRetryInFlight = false;
  authRetryUsed = false;
}
