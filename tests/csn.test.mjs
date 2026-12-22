import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogueUrl, parseCatalogue } from '../worker/src/csn.js';

const ROW = `<table><tr><th>Fecha Local / Lugar</th></tr><tr>
  <td><a href="/sismicidad/informes/2026/12/398880.html">2026-12-21 19:07:00</a><br>32 km al NO de Tirúa</td>
  <td>2026-12-21 22:07:00</td><td>-38.197<br> -73.815</td><td>30 km</td>
  <td class="magnitud">3.5 Mlv</td></tr></table>`;

test('reads a catalogue row in UTC with its coordinates', () => {
  assert.deepEqual(parseCatalogue(ROW), [{
    id: '398880', mag: 3.5, place: '32 km al NO de Tirúa',
    time: Date.UTC(2026, 11, 21, 22, 7), lat: -38.197, lon: -73.815, depth: 30,
    url: 'https://www.sismologia.cl/sismicidad/informes/2026/12/398880.html',
  }]);
});

test('an unrelated page yields nothing rather than guesses', () => {
  assert.deepEqual(parseCatalogue('<table><tr><td>a</td><td>b</td></tr></table>'), []);
});

test('the catalogue is addressed by UTC day', () => {
  assert.equal(catalogueUrl(Date.UTC(2026, 11, 22, 1)), 'https://www.sismologia.cl/sismicidad/catalogo/2026/12/20261222.html');
});
