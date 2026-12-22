// ── CSN day catalogue parser ───────────────────────────────
// sismologia.cl lists events per UTC day at /sismicidad/catalogo/. The
// home page table dropped its coordinates, so the catalogue is the only
// listing the board can place on a map. Pure, so the shape is testable:
//   local time + place | UTC time | lat <br> lon | depth | magnitude

const ORIGIN = 'https://www.sismologia.cl';

/** Catalogue URL for the UTC day of an instant. */
export function catalogueUrl(epochMs) {
  const iso = new Date(epochMs).toISOString().slice(0, 10);
  const [y, m, d] = iso.split('-');
  return `${ORIGIN}/sismicidad/catalogo/${y}/${m}/${y}${m}${d}.html`;
}

const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

/** Rows that do not parse completely are dropped rather than guessed. */
export function parseCatalogue(html) {
  const items = [];
  for (const [, row] of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => c[1]);
    if (cells.length < 5) continue;
    const place = text(cells[0]).replace(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\s*/, '');
    const time = Date.parse(`${text(cells[1]).replace(' ', 'T')}Z`);
    const [lat, lon] = text(cells[2]).split(' ').map(Number);
    const depth = parseFloat(text(cells[3]));
    const mag = parseFloat(text(cells[4]));
    if (![time, lat, lon, mag].every(Number.isFinite)) continue;
    const path = cells[0].match(/href="(\/[^"]+)"/)?.[1];
    items.push({
      id: path?.match(/(\d+)\.html$/)?.[1] || String(time),
      mag, place, time, lat, lon,
      depth: Number.isFinite(depth) ? depth : 0,
      url: ORIGIN + (path || '/'),
    });
  }
  return items;
}
