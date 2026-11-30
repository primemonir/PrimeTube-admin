/**
 * Pure helpers that turn real Admin API payloads into Dashboard values.
 * They never invent numbers: missing or malformed data yields null.
 */
const isCount = value => Number.isSafeInteger(value) && value >= 0;

export function summarizeAnalytics(payload) {
  const days = Array.isArray(payload?.days) ? payload.days.filter(day => day && typeof day.date === 'string') : [];
  if (!days.length) return { available: false, series: [], latest: null, totals: null };
  const series = [...days]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(day => ({
      date: day.date.slice(0, 10),
      activeUsers: isCount(day.activeUsers) ? day.activeUsers : null,
      sessions: isCount(day.sessions) ? day.sessions : null,
      crashes: isCount(day.crashes) ? day.crashes : null,
    }));
  const sum = key => series.reduce((total, day) => total + (day[key] || 0), 0);
  return {
    available: true,
    series,
    latest: series[series.length - 1],
    totals: { sessions: sum('sessions'), crashes: sum('crashes') },
  };
}

export function summarizeReleases(payload) {
  const releases = Array.isArray(payload?.releases) ? payload.releases : [];
  const latest = releases.find(item => item && typeof item.versionName === 'string' && /^\d+\.\d+\.\d+/.test(item.versionName));
  if (!latest) return { available: false, latest: null, count: releases.length };
  const rollout = Number.isInteger(latest.rolloutPercent) && latest.rolloutPercent >= 0 && latest.rolloutPercent <= 100 ? latest.rolloutPercent : null;
  return {
    available: true,
    count: releases.length,
    latest: {
      versionName: latest.versionName.slice(0, 32),
      rolloutPercent: rollout,
      status: typeof latest.status === 'string' ? latest.status.slice(0, 24) : null,
    },
  };
}

export function describeLoadError(error) {
  const status = error?.status;
  if (status === 403) return 'Your role cannot view this data';
  if (status === 401) return 'Session expired — sign in again';
  return 'Unable to load right now';
}
