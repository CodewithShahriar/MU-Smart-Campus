import { useEffect } from "react";
import { useData } from "./store";

let authCheckRequest: Promise<void> | null = null;
let refreshSubscribers = 0;
let refreshTimer: number | null = null;

function checkAuthOnce() {
  if (useData.getState().authChecked) return Promise.resolve();
  if (!authCheckRequest) {
    authCheckRequest = (async () => {
      try {
        const response = await fetch("/api/auth/me", { cache: "no-store" });
        if (!response.ok) { useData.setState({ authChecked: true }); return; }
        const { data } = await response.json();
        useData.setState({ authed: true, facultyEmail: data.email, role: data.role, authChecked: true });
      } catch {
        useData.setState({ authChecked: true });
      } finally {
        authCheckRequest = null;
      }
    })();
  }
  return authCheckRequest;
}

export function useInitData() {
  const load = useData((s) => s.load);
  const loaded = useData((s) => s.loaded);
  const loading = useData((s) => s.loading);
  const error = useData((s) => s.error);
  useEffect(() => {
    void checkAuthOnce();
  }, []);
  useEffect(() => {
    if (!loaded && !loading) load();
  }, [loaded, loading, load]);
  useEffect(() => {
    refreshSubscribers += 1;
    if (refreshTimer === null) refreshTimer = window.setInterval(() => { void useData.getState().load(true); }, 30_000);
    return () => {
      refreshSubscribers -= 1;
      if (refreshSubscribers === 0 && refreshTimer !== null) {
        window.clearInterval(refreshTimer);
        refreshTimer = null;
      }
    };
  }, []);
  return { loaded, loading, error };
}
