// ── Render orchestration ─────────────────────────────────────
// Owns the posture ribbon (the war-room status line), the city chrome
// (title, header subtitle, clock zone, selector) and delegates each
// panel body to its domain module. Panels update independently so a
// slow source never blocks the rest of the board.

import { state, activeCity } from './state.js';
import { $, cityTime, timeAgo, escHtml } from './utils.js';
import { computePosture, sliceHealth } from './posture.js';
import { renderQuakes, strongest24h, quakes24h, lastFelt24h } from './quakes.js';
import { syncSweepPhase } from './radar.js';
import { renderWeather } from './weather.js';
import { renderTransport, transportRank, disruptedCount } from './transport.js';
import { renderFeed } from './feed.js';

const POSTURE_LABEL = {
  checking: 'CHECKING',
  unknown: 'UNKNOWN',
  partial: 'PARTIAL',
  quiet: 'NOTHING NOTABLE',
  elevated: 'ELEVATED',
  critical: 'CRITICAL',
};

/** The active city's readings, folded into one level by posture.js. */
function currentPosture() {
  const city = activeCity();
  const felt = lastFelt24h();
  return computePosture(city, state, {
    strong: strongest24h(),
    felt,
    feltAgo: felt ? timeAgo(felt.time) : '',
    transitRank: transportRank(),
    disrupted: disruptedCount(),
    transitNoun: city.transit?.label === 'Subte lines' ? 'Subte' : 'Metro',
  });
}

/** Event count, or a dash until the seismic feed has answered once. */
function quakeStat() {
  if (!state.quakes.updated) return 'quakes / 24h: not known yet';
  const n = quakes24h();
  return `${n} quake${n === 1 ? '' : 's'} / 24h`;
}

/** Update the posture ribbon in place. */
export function renderPosture() {
  const el = $('posture');
  if (!el) return;
  const p = currentPosture();
  el.dataset.level = p.level;
  el.innerHTML = `
    <span class="posture__badge">
      <span class="posture__pulse" aria-hidden="true"></span>${POSTURE_LABEL[p.level]}
    </span>
    <span class="posture__line">${escHtml(p.line)}</span>
    <span class="posture__stat">${quakeStat()}</span>
  `;
  renderOfficial();
}

/** The limits note beside the readout, with the city's own authorities. */
function renderOfficial() {
  const el = $('official');
  const city = activeCity();
  if (!el || el.dataset.city === city.id) return;
  el.dataset.city = city.id;
  const links = (city.official || []).map((o) =>
    `<a href="${escHtml(o.url)}" target="_blank" rel="noopener noreferrer">${escHtml(o.name)}</a>`);
  el.innerHTML = `Radar is not an emergency service and can be late or wrong. In an emergency, follow official instructions${links.length ? `: ${links.join(', ')}` : ''}.`;
}

/** Everything outside the panels that names the city: document title,
 *  header subtitle, clock zone, the selector's value and the transport
 *  panel's heading. Cheap and idempotent, so it runs on every render. */
export function renderCityChrome() {
  const city = activeCity();
  document.title = `Radar | ${city.short} Situation Board`;
  const sub = document.querySelector('.header-subtitle');
  if (sub) sub.textContent = `${city.short} situation board`;
  const zone = $('clockZone');
  if (zone) zone.textContent = city.short;
  const sel = $('citySelect');
  if (sel && sel.value !== city.id) sel.value = city.id;
  const transportTitle = $('transport-title');
  if (transportTitle) transportTitle.textContent = city.transit?.label || 'Transit';
}

/** Write a panel body + its meta timestamp. */
function paintPanel(id, html, slice) {
  const body = $(`${id}-body`);
  if (body) {
    body.innerHTML = html;
    // The radar's sweep must not restart with every repaint.
    if (id === 'quakes') syncSweepPhase(body);
  }
  const meta = $(`${id}-meta`);
  if (meta) {
    const health = sliceHealth(slice);
    const ago = slice?.updated ? timeAgo(slice.updated) : '';
    const [text, tone] = {
      checking: ['checking…', 'idle'],
      fresh: [ago, 'ok'],
      partial: [`incomplete · ${ago}`, 'error'],
      stale: [`out of date · ${ago}`, 'error'],
      unavailable: ['unavailable', 'error'],
    }[health];
    // A panel with no live source has nothing to be fresh or late.
    const wired = id === 'transport' ? activeCity().transit?.live
      : id === 'feed' ? activeCity().alerts?.live : true;
    meta.textContent = wired ? text : 'not covered';
    meta.dataset.tone = wired ? tone : 'idle';
  }
}

/** Full render: called on load, after each sync, and on a city switch. */
export function render(s = state) {
  renderCityChrome();
  renderPosture();
  paintPanel('quakes', renderQuakes(), s.quakes);
  paintPanel('weather', renderWeather(), s.weather);
  paintPanel('transport', renderTransport(), s.transport);
  paintPanel('feed', renderFeed(), s.feed);
  updateClock();
  updateSyncLabel();
}

/** Repaint one panel by name (used as each fetch resolves). */
export function renderPanel(name) {
  const map = {
    quakes: () => paintPanel('quakes', renderQuakes(), state.quakes),
    weather: () => paintPanel('weather', renderWeather(), state.weather),
    transport: () => paintPanel('transport', renderTransport(), state.transport),
    feed: () => paintPanel('feed', renderFeed(), state.feed),
  };
  map[name]?.();
  renderPosture();
}

/** Live clock in the header, on the active city's time. */
export function updateClock() {
  const el = $('clock');
  if (el) {
    el.textContent = cityTime(new Date(), {
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
  }
}

/** Sync button label + last-sync stamp. */
export function updateSyncLabel() {
  const el = $('syncStamp');
  if (el) el.textContent = state.lastSync ? `checked ${timeAgo(state.lastSync)}` : 'not checked yet';
}
