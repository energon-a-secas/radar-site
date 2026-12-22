// ── Posture ──────────────────────────────────────────────────
// Turns the state of each feed into one readout. Pure: no DOM, no
// network, so tests/posture.test.mjs can hold it to its one rule:
//
//   Silence is not safety. The board says "nothing notable" only when
//   every feed it watches for this city has answered recently. A feed
//   that is loading, stale or unreachable is named instead.

/** A reading older than this is no longer "now", whatever its status. */
export const STALE_MS = 10 * 60000;

/** One slice's trust level:
 *   checking     first answer still pending
 *   fresh        answered recently and completely
 *   partial      answered recently, but one of its sources did not
 *   stale        holds a reading that is too old or whose refresh failed
 *   unavailable  never answered */
export function sliceHealth(slice, now = Date.now()) {
  if (!slice?.updated) return slice?.status === 'error' ? 'unavailable' : 'checking';
  if (slice.status === 'error' || now - slice.updated > STALE_MS) return 'stale';
  return slice.status === 'partial' ? 'partial' : 'fresh';
}

/** The feeds this board can actually read for a city. */
export function watchedFeeds(city) {
  const feeds = [{ key: 'quakes', label: 'earthquakes' }];
  if (city.transit?.live) feeds.push({ key: 'transport', label: 'transit' });
  if (city.alerts?.live) feeds.push({ key: 'feed', label: 'official notices' });
  return feeds;
}

export function listNames(names) {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

const HEALTH_WORDS = {
  checking: 'still checking',
  partial: 'incomplete',
  stale: 'out of date',
  unavailable: 'unavailable',
};

/** "official notices unavailable · transit still checking" */
function gapLine(gaps) {
  return Object.keys(HEALTH_WORDS)
    .map((h) => {
      const names = gaps.filter((g) => g.health === h).map((g) => g.label);
      return names.length ? `${listNames(names)} ${HEALTH_WORDS[h]}` : '';
    })
    .filter(Boolean)
    .join(' · ');
}

const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * @param slices  { quakes, transport, feed } as held in state
 * @param signals { strong, felt, feltAgo, transitRank, disrupted, transitNoun }
 *                readings, already limited to the last 24h
 */
export function computePosture(city, slices, signals, now = Date.now()) {
  const watched = watchedFeeds(city)
    .map((f) => ({ ...f, health: sliceHealth(slices[f.key], now) }));
  const gaps = watched.filter((f) => f.health !== 'fresh');
  const { strong, felt, feltAgo, transitRank = 0, disrupted = 0, transitNoun = 'Metro' } = signals;

  // Known bad news always shows, even while other feeds are missing.
  const mag = strong ? strong.mag : 0;
  let level = null;
  if (mag >= 5.5 || transitRank >= 2 || (felt && felt.mag >= 5)) level = 'critical';
  else if (mag >= 4.5 || transitRank >= 1 || felt) level = 'elevated';

  const bits = [];
  if (felt) bits.push(`M${felt.mag.toFixed(1)} likely felt in ${city.short} ${feltAgo}`);
  else if (strong) bits.push(`Strongest quake M${strong.mag.toFixed(1)} in 24h`);
  if (disrupted > 0) bits.push(`${disrupted} ${transitNoun} line${disrupted > 1 ? 's' : ''} affected`);

  if (level) {
    if (gaps.length) bits.push(capital(gapLine(gaps)));
    return { level, line: bits.join(' · '), gaps };
  }

  if (gaps.length) {
    const all = (h) => gaps.length === watched.length && gaps.every((g) => g.health === h);
    if (all('checking')) {
      return { level: 'checking', line: 'Checking live sources. Nothing is confirmed yet.', gaps };
    }
    const noneUsable = watched.every((f) => f.health === 'checking' || f.health === 'unavailable');
    bits.push(capital(gapLine(gaps)));
    return {
      level: noneUsable ? 'unknown' : 'partial',
      line: `${bits.join(' · ')}. Not an all-clear.`,
      gaps,
    };
  }

  if (!bits.length) bits.push('No quakes reported in range in 24h');
  const unread = [
    city.transit && !city.transit.live && 'transit',
    !city.alerts?.live && 'official notices',
  ].filter(Boolean);
  if (unread.length) bits.push(`${capital(listNames(unread))} not covered here`);
  return { level: 'quiet', line: bits.join(' · '), gaps };
}
