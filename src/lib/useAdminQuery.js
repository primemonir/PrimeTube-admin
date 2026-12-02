import { useEffect, useRef, useState } from "react";

// Lightweight SWR cache for admin GET APIs:
// - in-memory + sessionStorage persistence (survives route changes)
// - in-flight request de-duplication (same key shares one promise)
// - AbortController cancellation when the last consumer unmounts
// - stale data is returned instantly, then refreshed in the background

const memory = new Map();   // key -> { data, at }
const inflight = new Map(); // key -> { promise, controller, refs }
const STORAGE_PREFIX = "primeTubeQuery:";

function readStored(key) {
  try {
    const raw = sessionStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && "data" in parsed ? parsed : null;
  } catch { return null; }
}
function writeStored(key, entry) {
  try { sessionStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(entry)); } catch { /* quota/private mode */ }
}

export function adminQuery(key, fetcher, { ttlMs = 15000 } = {}) {
  const now = Date.now();
  const cached = memory.get(key) || readStored(key);
  if (cached && now - cached.at < ttlMs) return Promise.resolve(cached.data);
  const pending = inflight.get(key);
  if (pending) { pending.refs += 1; return pending.promise; }
  const controller = new AbortController();
  const entry = { refs: 1, controller, promise: null };
  entry.promise = (async () => {
    try {
      const data = await fetcher(controller.signal);
      const fresh = { data, at: Date.now() };
      memory.set(key, fresh);
      writeStored(key, fresh);
      return data;
    } finally {
      if (inflight.get(key) === entry) inflight.delete(key);
    }
  })();
  inflight.set(key, entry);
  return entry.promise;
}

export function releaseAdminQuery(key) {
  const pending = inflight.get(key);
  if (!pending) return;
  pending.refs -= 1;
  if (pending.refs <= 0) { try { pending.controller.abort(); } catch { /* noop */ } inflight.delete(key); }
}

export function invalidateAdminQuery(key) {
  memory.delete(key);
  try { sessionStorage.removeItem(STORAGE_PREFIX + key); } catch { /* noop */ }
}

export function useAdminQuery(key, fetcher, { ttlMs = 15000, enabled = true } = {}) {
  const [state, setState] = useState(() => {
    const cached = key ? (memory.get(key) || readStored(key)) : null;
    return { data: cached?.data ?? null, error: null, loading: Boolean(enabled && key) };
  });
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  useEffect(() => {
    if (!enabled || !key) return undefined;
    let alive = true;
    adminQuery(key, signal => fetcherRef.current(signal), { ttlMs })
      .then(data => { if (alive) setState({ data, error: null, loading: false }); })
      .catch(error => { if (alive && error?.name !== "AbortError") setState(s => ({ ...s, error, loading: false })); });
    return () => { alive = false; releaseAdminQuery(key); };
  }, [key, ttlMs, enabled]);
  return state;
}

export default useAdminQuery;
