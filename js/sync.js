// ── Sync engine ──────────────────────────────────────────────
// Fires all data sources concurrently for the active city. Each one
// repaints its own panel the moment it resolves, so the board fills
// progressively instead of waiting on the slowest feed.
//
// A city switch mid-sync starts a new run; the superseded run's
// responses are dropped on arrival so Santiago's readings never land in
// a board that now says Bogotá.

import { state, save, activeCity } from './state.js';
import { fetchQuakes, fetchWeather, fetchAir, fetchTransport, fetchFeed } from './api.js';
import { renderPanel, updateSyncLabel } from './render.js';
import { showToast } from './utils.js';
import { listNames, watchedFeeds } from './posture.js';

// The run currently in flight: { city } identity, or null when idle.
let active = null;

/** Run one full sync cycle across every source for the active city. */
export async function syncAll({ toast = false } = {}) {
  const city = activeCity();
  if (active && active.city === city.id) return;   // already syncing this city

  const run = { city: city.id };
  active = run;
  const live = () => active === run;               // a newer run supersedes us
  markLoading();

  const jobs = [
    (async () => {
      const res = await fetchQuakes(city);
      if (!live()) return;
      // Only a source that answered may replace what is on the board: a
      // failed refresh keeps the last reading and marks it out of date.
      if (res.sources.length) settle('quakes', { items: res.items }, res.error ? 'partial' : 'ok');
      else fail('quakes');
    })(),
    (async () => {
      const [wx, air] = await Promise.all([fetchWeather(city), fetchAir(city)]);
      if (!live()) return;
      if (wx.current) {
        settle('weather', { current: wx.current, daily: wx.daily, hourly: wx.hourly, air });
      } else fail('weather');
    })(),
    (async () => {
      const t = await fetchTransport(city);
      if (!live()) return;
      // An answer with no lines in it is not a status report.
      if (t.error || (t.live && !t.lines.length)) fail('transport');
      else settle('transport', { lines: t.lines, notes: t.notes, source: t.source });
    })(),
    (async () => {
      const f = await fetchFeed(city);
      if (!live()) return;
      if (f.error) fail('feed');
      else settle('feed', { items: f.items, failed: f.failed }, f.complete ? 'ok' : 'partial');
    })(),
  ];

  await Promise.allSettled(jobs);
  if (!live()) return;                             // a newer run owns the board now
  state.lastSync = Date.now();
  save(state);
  updateSyncLabel();
  active = null;
  if (toast) {
    const down = watchedFeeds(city).filter((f) => state[f.key].status === 'error');
    showToast(down.length
      ? `Could not reach: ${listNames(down.map((f) => f.label))}`
      : `${city.short} board synced`);
  }
}

function settle(key, data, status = 'ok') {
  Object.assign(state[key], data, { status, updated: Date.now() });
  renderPanel(key);
}

/** `updated` stays put: it dates the reading, not the attempt. */
function fail(key) {
  state[key].status = 'error';
  renderPanel(key);
}

function markLoading() {
  for (const key of ['quakes', 'weather', 'transport', 'feed']) {
    if (!state[key].updated) {
      state[key].status = 'loading';
      renderPanel(key);
    }
  }
}
