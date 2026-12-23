import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import api, { onLicenceError } from "../services/api";
import { getApiErrorMessage } from "../services/api";
import {
  getToken,
  getStoredUser,
  getStoredAgency,
  setSession,
  setStoredUser,
  setStoredAgency,
  clearSession,
  onSessionExpired,
} from "../services/session";
import { disconnectSocket } from "../services/websocket";

const AuthContext = createContext(null);

const AGENCY_ROLES = ["agency_owner", "dispatcher", "driver"];

function loadUser() {
  const user = getStoredUser();
  // A persisted user without a token cannot authenticate REST or socket calls.
  return user && getToken() ? user : null;
}

const CODE_TO_STATUS = {
  LICENCE_NOT_ACTIVATED: "pending_activation",
  LICENCE_SUSPENDED: "suspended",
  LICENCE_EXPIRED: "expired",
};

export function AuthProvider({ children }) {
  const initialUser = useMemo(loadUser, []);
  const [user, setUser] = useState(initialUser);
  const [agency, setAgencyState] = useState(() =>
    initialUser ? getStoredAgency() : null
  );
  const [licenceError, setLicenceError] = useState(null);
  const [loading, setLoading] = useState(false);
  // True while we verify a persisted session against /auth/me on app start.
  const [hydrating, setHydrating] = useState(Boolean(initialUser));

  const applyAgency = useCallback((nextAgency) => {
    setAgencyState(nextAgency || null);
    setStoredAgency(nextAgency || null);
  }, []);

  const applyPayload = useCallback(
    (data, { keepTokens = false } = {}) => {
      if (!data) return null;
      const nextUser = data.user || null;
      if (nextUser) {
        setUser(nextUser);
        setStoredUser(nextUser);
      }
      if (data.agency !== undefined) applyAgency(data.agency);
      if (!keepTokens && data.token) {
        setSession({
          token: data.token,
          refreshToken: data.refreshToken,
          user: nextUser,
          agency: data.agency !== undefined ? data.agency : agency,
        });
      }
      if (data.agency && data.agency.status === "active") {
        setLicenceError(null);
      }
      return nextUser;
    },
    [agency, applyAgency]
  );

  useEffect(() => {
    if (user) setStoredUser(user);
  }, [user]);

  // The socket/REST layer emits this after a refresh failure so the app
  // returns to the login screen instead of retrying invalid credentials.
  useEffect(
    () =>
      onSessionExpired(() => {
        disconnectSocket();
        clearSession();
        setUser(null);
        setAgencyState(null);
        setLicenceError(null);
        setHydrating(false);
      }),
    []
  );

  // Licence/password blocks returned by any API call switch the UI to the
  // activation / blocked / forced-password-change screens.
  useEffect(
    () =>
      onLicenceError(({ code, message }) => {
        if (code === "PASSWORD_CHANGE_REQUIRED") {
          setUser((prev) => {
            if (!prev || prev.must_change_password) return prev;
            const next = { ...prev, must_change_password: true };
            setStoredUser(next);
            return next;
          });
          return;
        }
        const status = CODE_TO_STATUS[code];
        setLicenceError({ code, message: message || "Licence unavailable." });
        if (status) {
          setAgencyState((prev) => {
            const next = {
              ...(prev || {}),
              status,
              activated: status === "active" ? prev?.activated : false,
            };
            setStoredAgency(next);
            return next;
          });
        }
      }),
    []
  );

  // Verify the persisted session once on boot so licence status and
  // must_change_password are always fresh (and to wake the API if asleep).
  const refreshSession = useCallback(async () => {
    if (!getToken()) return null;
    try {
      const { data } = await api.get("/auth/me");
      applyPayload(data, { keepTokens: true });
      return data;
    } catch {
      return null;
    } finally {
      setHydrating(false);
    }
  }, [applyPayload]);

  useEffect(() => {
    if (!initialUser) {
      setHydrating(false);
      return;
    }
    refreshSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = useCallback(
    async (email, password) => {
      setLoading(true);
      try {
        const { data } = await api.post("/auth/login", { email, password });
        setLicenceError(null);
        setSession({
          token: data.token,
          refreshToken: data.refreshToken,
          user: data.user,
          agency: data.agency ?? null,
        });
        setUser(data.user);
        setAgencyState(data.agency ?? null);
        return data.user;
      } catch (err) {
        const msg = getApiErrorMessage(err, "Login failed");
        throw new Error(msg);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const changePassword = useCallback(
    async (currentPassword, newPassword) => {
      const { data } = await api.post("/auth/change-password", {
        currentPassword,
        newPassword,
      });
      setLicenceError(null);
      setSession({
        token: data.token,
        refreshToken: data.refreshToken,
        user: data.user,
        agency: data.agency ?? agency ?? null,
      });
      setUser(data.user);
      if (data.agency !== undefined) setAgencyState(data.agency);
      return data;
    },
    [agency]
  );

  const activateLicence = useCallback(
    async (key) => {
      const { data } = await api.post("/license/activate", { key });
      setLicenceError(null);
      applyAgency(data.agency);
      return data.agency;
    },
    [applyAgency]
  );

  const logout = useCallback(() => {
    disconnectSocket();
    clearSession();
    setUser(null);
    setAgencyState(null);
    setLicenceError(null);
    setHydrating(false);
  }, []);

  const value = {
    user,
    agency,
    licenceError,
    mustChangePassword: Boolean(user?.must_change_password),
    isAgencyRole: Boolean(user && AGENCY_ROLES.includes(user.role)),
    hydrating,
    loading,
    login,
    logout,
    changePassword,
    activateLicence,
    refreshSession,
    setAgency: applyAgency,
    clearLicenceError: () => setLicenceError(null),
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
