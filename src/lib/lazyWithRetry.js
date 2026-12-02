import { lazy } from "react";

// Lazy chunk loading with exponential-backoff retries. After a deploy, a
// stale cached shell can request chunk files that no longer exist; a few
// retries (and one clean reload as the last resort) recover without the
// user ever seeing the error boundary.
export function lazyWithRetry(importer, { retries = 3, baseDelayMs = 400 } = {}) {
  return lazy(async () => {
    let lastError;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        return await importer();
      } catch (error) {
        lastError = error;
        if (attempt < retries) {
          await new Promise(resolve => setTimeout(resolve, baseDelayMs * 2 ** attempt));
        }
      }
    }
    try {
      const key = "primeTubeChunkReloadedAt";
      const last = Number(sessionStorage.getItem(key) || 0);
      if (Date.now() - last > 30000) {
        sessionStorage.setItem(key, String(Date.now()));
        window.location.reload();
        return new Promise(() => {});
      }
    } catch { /* storage unavailable — fall through to the error boundary */ }
    throw lastError;
  });
}

export default lazyWithRetry;
