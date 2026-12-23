import { AppState, GeoPoint, Link, Tower, Zone } from '../types/network';

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportJsonBackup(state: AppState): void {
  downloadTextFile(
    `mihwar-backup-${new Date().toISOString().slice(0, 10)}.json`,
    JSON.stringify(state, null, 2),
    'application/json;charset=utf-8'
  );
}

export function exportTowersCsv(towers: Tower[]): void {
  const header = ['id', 'name', 'code', 'role', 'structure', 'lat', 'lng', 'height_m', 'owner_name', 'status', 'power_source'];
  const rows = towers.map((t) =>
    header.map((k) => {
      const val = String((t as unknown as Record<string, unknown>)[k] ?? '');
      return `"${val.replace(/"/g, '""')}"`;
    }).join(',')
  );
  downloadTextFile('towers-export.csv', '\uFEFF' + [header.join(','), ...rows].join('\n'), 'text/csv;charset=utf-8');
}

export function exportKml(towers: Tower[], links: Link[], zones: Zone[]): void {
  const tMap = new Map(towers.map((t) => [t.id, t]));
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const towerMarks = towers
    .map(
      (t) => `<Placemark>
  <name>${esc(t.name)}</name>
  <description>${esc(`Role: ${t.role} | Height: ${t.height_m}m | Status: ${t.status}`)}</description>
  <Point><coordinates>${t.lng},${t.lat},${t.height_m}</coordinates></Point>
</Placemark>`
    )
    .join('\n');

  const linkMarks = links
    .map((l) => {
      const a = tMap.get(l.from_tower_id);
      const b = tMap.get(l.to_tower_id);
      if (!a || !b) return '';
      return `<Placemark>
  <name>${esc(l.name)}</name>
  <description>${esc(`${l.kind.toUpperCase()} | ${l.freq_mhz} MHz | ${l.capacity_mbps} Mbps`)}</description>
  <LineString><altitudeMode>relativeToGround</altitudeMode><coordinates>${a.lng},${a.lat},${a.height_m} ${b.lng},${b.lat},${b.height_m}</coordinates></LineString>
</Placemark>`;
    })
    .filter(Boolean)
    .join('\n');

  const zoneMarks = zones
    .filter((z) => z.points.length >= 3)
    .map((z) => {
      const ring = [...z.points, z.points[0]].map((p) => `${p.lng},${p.lat},0`).join(' ');
      return `<Placemark>
  <name>${esc(z.name)}</name>
  <description>${esc(`Zone: ${z.kind} | ${z.reason ?? ''}`)}</description>
  <Polygon><outerBoundaryIs><LinearRing><coordinates>${ring}</coordinates></LinearRing></outerBoundaryIs></Polygon>
</Placemark>`;
    })
    .join('\n');

  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document>
  <name>Mihwar Net Export</name>
  ${towerMarks}
  ${linkMarks}
  ${zoneMarks}
</Document>
</kml>`;

  downloadTextFile('mihwar-network.kml', kml, 'application/vnd.google-earth.kml+xml;charset=utf-8');
}

export function parseCsvRows(text: string): Record<string, string>[] {
  const clean = text.replace(/^\uFEFF/, '').trim();
  if (!clean) return [];
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQ && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else inQ = !inQ;
      } else if (ch === ',' && !inQ) {
        out.push(cur.trim());
        cur = '';
      } else cur += ch;
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitLine(lines[0]).map((h) => h.trim().toLowerCase());
  return lines.slice(1).map((line) => {
    const vals = splitLine(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = vals[i] ?? '';
    });
    return obj;
  });
}

export function parseGeoJsonPolygons(text: string): { name: string; points: GeoPoint[] }[] {
  const out: { name: string; points: GeoPoint[] }[] = [];
  const json = JSON.parse(text) as {
    type?: string;
    features?: { properties?: Record<string, unknown>; geometry?: { type?: string; coordinates?: unknown } }[];
    geometry?: { type?: string; coordinates?: unknown };
  };
  const features = json.type === 'FeatureCollection' && Array.isArray(json.features)
    ? json.features
    : json.geometry
      ? [json]
      : [];
  for (const f of features) {
    const name = String((f as { properties?: { name?: string } }).properties?.name ?? 'Imported Zone');
    const geom = f.geometry;
    if (!geom || geom.type !== 'Polygon' || !Array.isArray(geom.coordinates)) continue;
    const outer = geom.coordinates[0] as number[][] | undefined;
    if (!Array.isArray(outer) || outer.length < 3) continue;
    const pts = outer.map(([lng, lat]) => ({ lat: Number(lat), lng: Number(lng) })).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    if (pts.length >= 3) out.push({ name, points: pts });
  }
  return out;
}

export function exportLibraryCsv(models: Record<string, unknown>[]): void {
  const keys = ['category', 'brand', 'model', 'gain_dbi', 'beam_deg', 'tx_max_dbm', 'freq_min_mhz', 'freq_max_mhz', 'rate_mbps', 'cam_form', 'cam_signal', 'resolution_mp', 'fov_h_deg', 'channels', 'rec_type', 'price_usd', 'notes'];
  const rows = models.map((m) => keys.map((k) => `"${String(m[k] ?? '').replace(/"/g, '""')}"`).join(','));
  downloadTextFile('hardware-library.csv', '\uFEFF' + [keys.join(','), ...rows].join('\n'), 'text/csv;charset=utf-8');
}
