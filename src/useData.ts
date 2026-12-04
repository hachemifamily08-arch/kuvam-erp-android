import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

/** Charge une liste depuis l'API, avec rechargement manuel et toutes les 30 s. */
export function useData<T>(path: string | null, refreshMs = 30_000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!path) return;
    try { setData(await api<T>(path)); setError(null); } catch (e) { setError((e as Error).message); }
  }, [path]);
  useEffect(() => {
    void load();
    if (!refreshMs) return;
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(); }, refreshMs);
    return () => clearInterval(t);
  }, [load, refreshMs]);
  return { data, error, reload: load };
}
