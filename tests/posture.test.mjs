import test from 'node:test';
import assert from 'node:assert/strict';
import { computePosture, sliceHealth, STALE_MS } from '../js/posture.js';

const NOW = 1_800_000_000_000;
const SANTIAGO = { short: 'Santiago', transit: { live: 'metro.cl' }, alerts: { live: true } };
const BOGOTA = { short: 'Bogotá', transit: null, alerts: { live: false } };
const ok = { status: 'ok', updated: NOW };
const idle = { status: 'loading', updated: null };
const down = { status: 'error', updated: null };
const run = (city, slices, signals = {}) =>
  computePosture(city, { quakes: ok, transport: ok, feed: ok, ...slices }, signals, NOW);

test('before any feed answers the board is checking, never clear', () => {
  const p = run(SANTIAGO, { quakes: idle, transport: idle, feed: idle });
  assert.equal(p.level, 'checking');
});

test('one missing feed is enough to withhold the all-clear, and is named', () => {
  for (const [key, word] of [['quakes', /earthquakes/i], ['transport', /transit/i], ['feed', /official notices/i]]) {
    for (const slice of [idle, down, { status: 'partial', updated: NOW }, { status: 'ok', updated: NOW - STALE_MS - 1 }]) {
      const p = run(SANTIAGO, { [key]: slice });
      assert.equal(p.level, 'partial', key);
      assert.match(p.line, word);
      assert.match(p.line, /not an all-clear/i);
    }
  }
});

test('nothing reachable reads as unknown', () => {
  assert.equal(run(SANTIAGO, { quakes: down, transport: down, feed: down }).level, 'unknown');
});

test('only a full set of fresh answers reads as nothing notable', () => {
  assert.equal(run(SANTIAGO, {}).level, 'quiet');
});

test('known bad news shows even while other feeds are missing', () => {
  const p = run(SANTIAGO, { feed: down }, { strong: { mag: 5.7 } });
  assert.equal(p.level, 'critical');
  assert.match(p.line, /official notices unavailable/i);
});

test('a city with unwired feeds says what it does not cover', () => {
  assert.match(run(BOGOTA, {}).line, /Official notices not covered here/);
});

test('a failed refresh keeps the reading but calls it stale', () => {
  assert.equal(sliceHealth({ status: 'error', updated: NOW - 1000 }, NOW), 'stale');
});
