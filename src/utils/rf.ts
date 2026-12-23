import {
  ElevationSample,
  GeoPoint,
  Link,
  LinkBudgetResult,
  LosResult,
  Tower,
  Zone,
} from '../types/network';

const EARTH_RADIUS_M = 6371000;
const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

export function haversineM(a: GeoPoint, b: GeoPoint): number {
  const dLat = (b.lat - a.lat) * DEG;
  const dLng = (b.lng - a.lng) * DEG;
  const la1 = a.lat * DEG;
  const la2 = b.lat * DEG;
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearingDeg(a: GeoPoint, b: GeoPoint): number {
  const la1 = a.lat * DEG;
  const la2 = b.lat * DEG;
  const dLng = (b.lng - a.lng) * DEG;
  const y = Math.sin(dLng) * Math.cos(la2);
  const x =
    Math.cos(la1) * Math.sin(la2) -
    Math.sin(la1) * Math.cos(la2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * RAD) + 360) % 360;
}

export function destinationPoint(
  origin: GeoPoint,
  bearing: number,
  distanceM: number
): GeoPoint {
  const br = bearing * DEG;
  const dr = distanceM / EARTH_RADIUS_M;
  const la1 = origin.lat * DEG;
  const lo1 = origin.lng * DEG;
  const la2 = Math.asin(
    Math.sin(la1) * Math.cos(dr) + Math.cos(la1) * Math.sin(dr) * Math.cos(br)
  );
  const lo2 =
    lo1 +
    Math.atan2(
      Math.sin(br) * Math.sin(dr) * Math.cos(la1),
      Math.cos(dr) - Math.sin(la1) * Math.sin(la2)
    );
  return { lat: la2 * RAD, lng: lo2 * RAD };
}

export function angleDiffDeg(a: number, b: number): number {
  const d = Math.abs(((a - b) % 360) + 540) % 360 - 180;
  return Math.abs(d);
}

export function wrap360(a: number): number {
  return ((a % 360) + 360) % 360;
}

/** Parse decimal degrees ("33.5138, 36.2765") or DMS coordinates */
export function parseCoords(input: string): GeoPoint | null {
  const s = input.trim();
  if (!s) return null;
  // Standard decimal pair
  const dec = s.match(/(-?\d{1,3}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)/);
  if (dec && !/[°'"NSEW]/i.test(s)) {
    const lat = parseFloat(dec[1]);
    const lng = parseFloat(dec[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return { lat, lng };
    }
  }
  // DMS fallback
  const dmsRegex = /(\d{1,3})[°\s]+(\d{1,2})['\s]+(\d{1,2}(?:\.\d+)?)["\s]*([NSEW])/gi;
  const parts: { val: number; dir: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = dmsRegex.exec(s)) !== null) {
    const v = parseFloat(m[1]) + parseFloat(m[2]) / 60 + parseFloat(m[3]) / 3600;
    const dir = m[4].toUpperCase();
    parts.push({ val: dir === 'S' || dir === 'W' ? -v : v, dir });
  }
  if (parts.length === 2) {
    const lat = parts[0].dir === 'N' || parts[0].dir === 'S' ? parts[0].val : parts[1].val;
    const lng = parts[0].dir === 'E' || parts[0].dir === 'W' ? parts[0].val : parts[1].val;
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  return null;
}

export function pointInPolygon(pt: GeoPoint, poly: GeoPoint[]): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].lng;
    const yi = poly[i].lat;
    const xj = poly[j].lng;
    const yj = poly[j].lat;
    const intersect =
      yi > pt.lat !== yj > pt.lat &&
      pt.lng < ((xj - xi) * (pt.lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function toLocalXY(p: GeoPoint, ref: GeoPoint): { x: number; y: number } {
  const x = (p.lng - ref.lng) * DEG * EARTH_RADIUS_M * Math.cos(ref.lat * DEG);
  const y = (p.lat - ref.lat) * DEG * EARTH_RADIUS_M;
  return { x, y };
}

export function distanceToSegmentM(p: GeoPoint, a: GeoPoint, b: GeoPoint): number {
  const pp = toLocalXY(p, a);
  const bb = toLocalXY(b, a);
  const len2 = bb.x * bb.x + bb.y * bb.y;
  if (len2 < 1e-9) return Math.hypot(pp.x, pp.y);
  const t = Math.max(0, Math.min(1, (pp.x * bb.x + pp.y * bb.y) / len2));
  return Math.hypot(pp.x - t * bb.x, pp.y - t * bb.y);
}

export function distanceToPolygonM(pt: GeoPoint, poly: GeoPoint[]): number {
  if (poly.length < 2) return Infinity;
  if (pointInPolygon(pt, poly)) return 0;
  let min = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const d = distanceToSegmentM(pt, a, b);
    if (d < min) min = d;
  }
  return min;
}

export function segmentsIntersect(
  a: GeoPoint,
  b: GeoPoint,
  c: GeoPoint,
  d: GeoPoint
): boolean {
  const p1 = toLocalXY(a, a);
  const p2 = toLocalXY(b, a);
  const q1 = toLocalXY(c, a);
  const q2 = toLocalXY(d, a);
  const cross = (u: { x: number; y: number }, v: { x: number; y: number }) =>
    u.x * v.y - u.y * v.x;
  const sub = (u: { x: number; y: number }, v: { x: number; y: number }) => ({
    x: u.x - v.x,
    y: u.y - v.y,
  });
  const d1 = cross(sub(p2, p1), sub(q1, p1));
  const d2 = cross(sub(p2, p1), sub(q2, p1));
  const d3 = cross(sub(q2, q1), sub(p1, q1));
  const d4 = cross(sub(q2, q1), sub(p2, q1));
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
    ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

export interface ZoneCheckResult {
  status: 'ok' | 'warning' | 'forbidden';
  matches: { zone: Zone; inside: boolean; distance_m: number }[];
}

export function checkPointZones(pt: GeoPoint, zones: Zone[]): ZoneCheckResult {
  const matches: ZoneCheckResult['matches'] = [];
  let status: ZoneCheckResult['status'] = 'ok';
  for (const z of zones) {
    if (z.points.length < 3) continue;
    const inside = pointInPolygon(pt, z.points);
    const dist = inside ? 0 : distanceToPolygonM(pt, z.points);
    if (inside || (z.buffer_m > 0 && dist <= z.buffer_m)) {
      matches.push({ zone: z, inside, distance_m: dist });
      if (z.kind === 'forbidden') status = 'forbidden';
      else if (z.kind === 'warning' && status !== 'forbidden') status = 'warning';
    }
  }
  return { status, matches };
}

export function checkLinkCrossesZones(a: GeoPoint, b: GeoPoint, zones: Zone[]): Zone[] {
  const hit: Zone[] = [];
  for (const z of zones) {
    if (z.kind === 'allowed' || z.points.length < 3) continue;
    if (pointInPolygon(a, z.points) || pointInPolygon(b, z.points)) {
      hit.push(z);
      continue;
    }
    let crossed = false;
    for (let i = 0; i < z.points.length; i++) {
      if (segmentsIntersect(a, b, z.points[i], z.points[(i + 1) % z.points.length])) {
        crossed = true;
        break;
      }
    }
    if (crossed) hit.push(z);
  }
  return hit;
}

/** Deterministic synthetic terrain generator used only when remote elevation API is unreachable */
export function syntheticGroundElevM(pt: GeoPoint): number {
  const base = 680;
  const wave1 = Math.sin(pt.lat * 110 + pt.lng * 40) * 34;
  const wave2 = Math.cos(pt.lat * 260 - pt.lng * 210) * 22;
  const ridge = Math.sin((pt.lat + pt.lng) * 520) * 12;
  return Math.round((base + wave1 + wave2 + ridge) * 10) / 10;
}

/** Fetch real elevation profile from Open-Meteo with graceful synthetic fallback */
export async function fetchElevationProfile(
  points: GeoPoint[]
): Promise<{ elevations: number[]; source: 'open-meteo' | 'synthetic' }> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5000);
  try {
    const lats = points.map((p) => p.lat.toFixed(5)).join(',');
    const lngs = points.map((p) => p.lng.toFixed(5)).join(',');
    const url = `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lngs}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = (await res.json()) as { elevation?: number[] };
    if (Array.isArray(data.elevation) && data.elevation.length === points.length) {
      return { elevations: data.elevation.map((v) => Number(v) || 0), source: 'open-meteo' };
    }
    throw new Error('Malformed elevation response');
  } catch {
    return {
      elevations: points.map((p) => syntheticGroundElevM(p)),
      source: 'synthetic',
    };
  } finally {
    window.clearTimeout(timeout);
  }
}

export function buildSamplePoints(a: GeoPoint, b: GeoPoint, count = 41): GeoPoint[] {
  const pts: GeoPoint[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    pts.push({
      lat: a.lat + (b.lat - a.lat) * t,
      lng: a.lng + (b.lng - a.lng) * t,
    });
  }
  return pts;
}

export function computeLos(
  a: GeoPoint,
  b: GeoPoint,
  heightAM: number,
  heightBM: number,
  freqMhz: number,
  elevations: number[],
  source: 'open-meteo' | 'synthetic',
  kFactor = 4 / 3,
  clutterM = 0
): LosResult {
  const distM = Math.max(1, haversineM(a, b));
  const n = elevations.length;
  const effRadius = EARTH_RADIUS_M * kFactor;
  const wavelengthM = 299.792458 / Math.max(100, freqMhz);

  const groundA = elevations[0] ?? 0;
  const groundB = elevations[n - 1] ?? 0;
  const topA = groundA + heightAM;
  const topB = groundB + heightBM;

  const samples: ElevationSample[] = [];
  let worstClearance = Infinity;
  let worstDist = 0;
  let worstFresnelPct = Infinity;
  let needAddA = 0;
  let needAddB = 0;
  let needAddBoth = 0;
  let peakRelay: LosResult['relay_candidate'] | undefined;
  let peakScore = -Infinity;

  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const d1 = t * distM;
    const d2 = distM - d1;
    const lat = a.lat + (b.lat - a.lat) * t;
    const lng = a.lng + (b.lng - a.lng) * t;
    const ground = elevations[i] ?? 0;
    const localClutter = i === 0 || i === n - 1 ? 0 : clutterM;
    const earthBulge = (d1 * d2) / (2 * effRadius);
    const losM = topA + (topB - topA) * t;
    const fresnelR = Math.sqrt((wavelengthM * d1 * d2) / distM);
    const fresnel60 = fresnelR * 0.6;
    const effectiveObs = ground + localClutter + earthBulge;
    const clearance = losM - effectiveObs;

    samples.push({
      distance_m: d1,
      lat,
      lng,
      ground_m: ground,
      clutter_m: localClutter,
      los_m: losM,
      fresnel_r_m: fresnelR,
      fresnel_60_m: fresnel60,
      earth_bulge_m: earthBulge,
      clearance_m: clearance,
    });

    if (i > 0 && i < n - 1) {
      if (clearance < worstClearance) {
        worstClearance = clearance;
        worstDist = d1;
      }
      const fPct = fresnelR > 0.01 ? (clearance / fresnelR) * 100 : 100;
      if (fPct < worstFresnelPct) worstFresnelPct = fPct;

      const deficit = effectiveObs + fresnel60 - losM;
      if (deficit > 0) {
        needAddBoth = Math.max(needAddBoth, deficit);
        if (1 - t > 0.05) needAddA = Math.max(needAddA, deficit / (1 - t));
        if (t > 0.05) needAddB = Math.max(needAddB, deficit / t);
      }

      // Relay peak candidate near the middle 70%
      if (t >= 0.15 && t <= 0.85) {
        const score = ground + earthBulge - Math.abs(t - 0.5) * 20;
        if (score > peakScore) {
          peakScore = score;
          peakRelay = { lat, lng, distance_m: d1, ground_m: ground };
        }
      }
    }
  }

  let status: LosResult['status'] = 'clear';
  if (worstClearance < 0) status = 'blocked';
  else if (worstFresnelPct < 60) status = 'marginal';

  const downtiltAB = Math.atan2(topA - topB, distM) * RAD;
  const downtiltBA = Math.atan2(topB - topA, distM) * RAD;

  return {
    distance_m: distM,
    bearing_ab_deg: bearingDeg(a, b),
    bearing_ba_deg: bearingDeg(b, a),
    downtilt_ab_deg: Math.round(downtiltAB * 100) / 100,
    downtilt_ba_deg: Math.round(downtiltBA * 100) / 100,
    samples,
    status,
    worst_clearance_m: Math.round(worstClearance * 10) / 10,
    worst_dist_m: Math.round(worstDist),
    worst_fresnel_pct: Math.round(Math.max(-200, Math.min(400, worstFresnelPct))),
    min_add_height_a_m: Math.ceil(Math.max(0, needAddA)),
    min_add_height_b_m: Math.ceil(Math.max(0, needAddB)),
    min_add_height_both_m: Math.ceil(Math.max(0, needAddBoth)),
    relay_candidate: peakRelay,
    source,
  };
}

export function fsplDb(distanceKm: number, freqMhz: number): number {
  const d = Math.max(0.005, distanceKm);
  const f = Math.max(100, freqMhz);
  return 20 * Math.log10(d) + 20 * Math.log10(f) + 32.44;
}

export function computeLinkBudget(params: {
  distanceKm: number;
  freqMhz: number;
  channelBwMhz?: number;
  txDbmA: number;
  gainDbiA: number;
  txDbmB: number;
  gainDbiB: number;
  extraLossDb?: number;
  noiseFloorDbm?: number;
  fadeTargetDb?: number;
}): LinkBudgetResult {
  const bw = params.channelBwMhz ?? 40;
  const loss = params.extraLossDb ?? 2;
  const nfBase = params.noiseFloorDbm ?? -95;
  const bwPenalty = 10 * Math.log10(Math.max(5, bw) / 20);
  const effNoise = nfBase + bwPenalty;
  const fspl = fsplDb(params.distanceKm, params.freqMhz);
  const eirpA = params.txDbmA + params.gainDbiA;
  const eirpB = params.txDbmB + params.gainDbiB;
  const rxB = eirpA - fspl + params.gainDbiB - loss;
  const rxA = eirpB - fspl + params.gainDbiA - loss;
  const avgRx = (rxA + rxB) / 2;
  const snr = avgRx - effNoise;
  const rxSens = effNoise + 12; // ~MCS4 threshold estimate
  const fadeMargin = avgRx - rxSens;

  let quality: LinkBudgetResult['quality'] = 'excellent';
  if (fadeMargin < 5 || avgRx < -82) quality = 'poor';
  else if (fadeMargin < 12 || avgRx < -74) quality = 'marginal';
  else if (fadeMargin < 20 || avgRx < -64) quality = 'good';

  // Practical spectral efficiency estimate (Mbps)
  let bphz = 0.5;
  if (snr >= 34) bphz = 6.2;
  else if (snr >= 29) bphz = 5.0;
  else if (snr >= 24) bphz = 3.8;
  else if (snr >= 19) bphz = 2.6;
  else if (snr >= 14) bphz = 1.6;
  else if (snr >= 10) bphz = 0.9;
  const estMbps = Math.round(bw * bphz * 0.72); // TDD overhead

  return {
    distance_km: Math.round(params.distanceKm * 1000) / 1000,
    fspl_db: Math.round(fspl * 10) / 10,
    eirp_a_dbm: Math.round(eirpA * 10) / 10,
    eirp_b_dbm: Math.round(eirpB * 10) / 10,
    rx_a_dbm: Math.round(rxA * 10) / 10,
    rx_b_dbm: Math.round(rxB * 10) / 10,
    avg_rx_dbm: Math.round(avgRx * 10) / 10,
    snr_db: Math.round(snr * 10) / 10,
    fade_margin_db: Math.round(fadeMargin * 10) / 10,
    quality,
    est_mbps: Math.max(0, estMbps),
  };
}

/** Spectral overlap factor (0..1) between two RF channels */
export function spectralOverlap(
  f1: number,
  bw1: number,
  f2: number,
  bw2: number
): number {
  const l1 = f1 - bw1 / 2;
  const r1 = f1 + bw1 / 2;
  const l2 = f2 - bw2 / 2;
  const r2 = f2 + bw2 / 2;
  const ov = Math.max(0, Math.min(r1, r2) - Math.max(l1, l2));
  return ov / Math.max(1, Math.min(bw1, bw2));
}

export interface InterferencePair {
  linkA: Link;
  linkB: Link;
  distance_m: number;
  overlap: number;
  severity: 'high' | 'medium' | 'low';
  inr_db: number;
}

export function analyzeInterference(
  links: Link[],
  towers: Tower[],
  noiseFloorDbm = -95
): InterferencePair[] {
  const tMap = new Map(towers.map((t) => [t.id, t]));
  const pairs: InterferencePair[] = [];
  const rfLinks = links.filter((l) => l.kind === 'ptp' || l.kind === 'ptmp' || l.kind === 'backup');

  for (let i = 0; i < rfLinks.length; i++) {
    for (let j = i + 1; j < rfLinks.length; j++) {
      const a = rfLinks[i];
      const b = rfLinks[j];
      const a1 = tMap.get(a.from_tower_id);
      const a2 = tMap.get(a.to_tower_id);
      const b1 = tMap.get(b.from_tower_id);
      const b2 = tMap.get(b.to_tower_id);
      if (!a1 || !a2 || !b1 || !b2) continue;

      const ov = spectralOverlap(a.freq_mhz, a.channel_bw_mhz, b.freq_mhz, b.channel_bw_mhz);
      if (ov <= 0.05) continue;

      const dMin = Math.min(
        haversineM(a1, b1),
        haversineM(a1, b2),
        haversineM(a2, b1),
        haversineM(a2, b2)
      );
      if (dMin > 12000) continue;

      // Off-axis attenuation approximation
      const fsplInt = fsplDb(Math.max(0.02, dMin / 1000), b.freq_mhz);
      const offAxisDb = dMin < 50 ? 15 : 18;
      const iPower =
        b.tx_dbm_a + b.gain_dbi_a - fsplInt - offAxisDb + 10 * Math.log10(Math.max(0.1, ov));
      const inr = iPower - noiseFloorDbm;
      if (inr < -3) continue;

      pairs.push({
        linkA: a,
        linkB: b,
        distance_m: Math.round(dMin),
        overlap: Math.round(ov * 100) / 100,
        inr_db: Math.round(inr * 10) / 10,
        severity: inr >= 10 ? 'high' : inr >= 3 ? 'medium' : 'low',
      });
    }
  }
  return pairs.sort((x, y) => y.inr_db - x.inr_db);
}

export function suggestChannels(
  targetLink: Link,
  otherLinks: Link[],
  bandMin = 5180,
  bandMax = 5825,
  step = 20
): { freq_mhz: number; score: number; conflicts: number }[] {
  const candidates: { freq_mhz: number; score: number; conflicts: number }[] = [];
  for (let f = bandMin; f <= bandMax; f += step) {
    let score = 0;
    let conflicts = 0;
    for (const o of otherLinks) {
      if (o.id === targetLink.id) continue;
      if (o.kind !== 'ptp' && o.kind !== 'ptmp' && o.kind !== 'backup') continue;
      const ov = spectralOverlap(f, targetLink.channel_bw_mhz, o.freq_mhz, o.channel_bw_mhz);
      if (ov > 0) {
        score += ov * 100;
        conflicts++;
      } else {
        const gap = Math.abs(f - o.freq_mhz);
        if (gap < 40) score += (40 - gap) * 0.5;
      }
    }
    candidates.push({ freq_mhz: f, score: Math.round(score), conflicts });
  }
  return candidates.sort((a, b) => a.score - b.score || a.freq_mhz - b.freq_mhz).slice(0, 6);
}

/** CIDR utilities */
export function parseCidr(cidr: string): { network: number; mask: number; start: number; end: number; prefix: number } | null {
  const m = cidr.trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/);
  if (!m) return null;
  const oct = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  const prefix = Number(m[5]);
  if (oct.some((o) => o < 0 || o > 255) || prefix < 0 || prefix > 32) return null;
  const ip = (((oct[0] << 24) >>> 0) + (oct[1] << 16) + (oct[2] << 8) + oct[3]) >>> 0;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const start = (ip & mask) >>> 0;
  const end = (start | (~mask >>> 0)) >>> 0;
  return { network: start, mask, start, end, prefix };
}

export function cidrsOverlap(a: string, b: string): boolean {
  const pa = parseCidr(a);
  const pb = parseCidr(b);
  if (!pa || !pb) return false;
  return pa.start <= pb.end && pb.start <= pa.end;
}

/** CCTV DORI distance calculator (EN 62676-4 standard approximations) */
export function calcDori(resolutionMp: number, fovHDeg: number): {
  detect_m: number;
  observe_m: number;
  recognize_m: number;
  identify_m: number;
} {
  const hPixels = Math.sqrt(resolutionMp * 1_000_000 * (16 / 9));
  const halfAngleRad = (Math.max(10, Math.min(180, fovHDeg)) / 2) * DEG;
  const distForPPM = (ppm: number) => {
    const widthM = hPixels / ppm;
    return Math.round((widthM / (2 * Math.tan(halfAngleRad))) * 10) / 10;
  };
  return {
    detect_m: distForPPM(25),
    observe_m: distForPPM(62),
    recognize_m: distForPPM(125),
    identify_m: distForPPM(250),
  };
}

/** CCTV Storage & UPS calculator */
export function calcCctvStorage(params: {
  totalBitrateMbps: number;
  retentionDays: number;
  motionPct: number;
  totalPowerW: number;
  upsRuntimeMin: number;
}): {
  gbPerDay: number;
  neededTb: number;
  recommendedDiskTb: number;
  upsVa: number;
  batteryAh12v: number;
} {
  const duty = Math.max(0.1, Math.min(1, params.motionPct / 100));
  const gbPerDay = (params.totalBitrateMbps * 86400 * duty) / 8 / 1000;
  const neededTb = (gbPerDay * params.retentionDays) / 1000;
  const standardSizes = [1, 2, 4, 6, 8, 10, 12, 16, 20, 24, 32, 48, 64];
  const recommendedDiskTb =
    standardSizes.find((s) => s >= neededTb * 1.15) ?? Math.ceil(neededTb * 1.2);
  const upsVa = Math.ceil((params.totalPowerW / 0.7) * 1.25);
  const wh = (params.totalPowerW * (params.upsRuntimeMin / 60)) / 0.85;
  const batteryAh12v = Math.ceil(wh / (12 * 0.7));
  return {
    gbPerDay: Math.round(gbPerDay * 10) / 10,
    neededTb: Math.round(neededTb * 100) / 100,
    recommendedDiskTb,
    upsVa,
    batteryAh12v,
  };
}

/** Topology Graph Analyzer: Detect SPOF (cut vertices), Loops, and Unreachable nodes */
export function analyzeTopology(
  towers: Tower[],
  links: Link[]
): {
  loops: string[][];
  isolatedIds: string[];
  spofIds: string[];
  reachableFromMain: Set<string>;
} {
  const adj = new Map<string, Set<string>>();
  towers.forEach((t) => adj.set(t.id, new Set()));
  links
    .filter((l) => l.status !== 'down')
    .forEach((l) => {
      if (adj.has(l.from_tower_id) && adj.has(l.to_tower_id)) {
        adj.get(l.from_tower_id)!.add(l.to_tower_id);
        adj.get(l.to_tower_id)!.add(l.from_tower_id);
      }
    });

  const isolatedIds = towers.filter((t) => (adj.get(t.id)?.size ?? 0) === 0).map((t) => t.id);

  // Reachability from first main tower
  const mains = towers.filter((t) => t.role === 'main');
  const start = mains[0]?.id ?? towers[0]?.id;
  const reachableFromMain = new Set<string>();
  if (start) {
    const q = [start];
    reachableFromMain.add(start);
    while (q.length) {
      const cur = q.shift()!;
      for (const nxt of adj.get(cur) ?? []) {
        if (!reachableFromMain.has(nxt)) {
          reachableFromMain.add(nxt);
          q.push(nxt);
        }
      }
    }
  }

  // SPOF (articulation points via Tarjan)
  const spofIds: string[] = [];
  const disc = new Map<string, number>();
  const low = new Map<string, number>();
  const parent = new Map<string, string | null>();
  let timer = 0;

  const dfs = (u: string) => {
    disc.set(u, ++timer);
    low.set(u, timer);
    let children = 0;
    let isAp = false;
    for (const v of adj.get(u) ?? []) {
      if (!disc.has(v)) {
        children++;
        parent.set(v, u);
        dfs(v);
        low.set(u, Math.min(low.get(u)!, low.get(v)!));
        if (parent.get(u) === null && children > 1) isAp = true;
        if (parent.get(u) !== null && low.get(v)! >= disc.get(u)!) isAp = true;
      } else if (v !== parent.get(u)) {
        low.set(u, Math.min(low.get(u)!, disc.get(v)!));
      }
    }
    if (isAp) spofIds.push(u);
  };

  for (const t of towers) {
    if (!disc.has(t.id)) {
      parent.set(t.id, null);
      dfs(t.id);
    }
  }

  // Simple cycle detection (edges connecting already-visited non-parent)
  const loops: string[][] = [];
  const vis = new Set<string>();
  const par = new Map<string, string | null>();
  const findLoops = (u: string) => {
    vis.add(u);
    for (const v of adj.get(u) ?? []) {
      if (!vis.has(v)) {
        par.set(v, u);
        findLoops(v);
      } else if (v !== par.get(u) && u < v) {
        loops.push([u, v]);
      }
    }
  };
  for (const t of towers) {
    if (!vis.has(t.id)) {
      par.set(t.id, null);
      findLoops(t.id);
    }
  }

  return { loops, isolatedIds, spofIds, reachableFromMain };
}

/** Check simple 2D ray-segment intersection for indoor CCTV blind-spot coverage */
export function rayHitsSegment(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number | null {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const denom = dx * vy - dy * vx;
  if (Math.abs(denom) < 1e-9) return null;
  const qpx = x1 - ox;
  const qpy = y1 - oy;
  const t = (qpx * vy - qpy * vx) / denom;
  const u = (qpx * dy - qpy * dx) / denom;
  if (t >= 0 && u >= 0 && u <= 1) return t;
  return null;
}

export function hashAudit(prev: string, payload: string): string {
  let h = 2166136261;
  const str = prev + '|' + payload;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}

export function formatCoord(n: number): string {
  return Number.isFinite(n) ? n.toFixed(5) : '0.00000';
}

export function checkCctvCompatibility(
  camSignal?: string,
  recType?: string
): string | null {
  if (!camSignal || !recType) return null;
  if (camSignal === 'analog' && recType === 'nvr') return 'كاميرا تماثلية لا تعمل مع NVR';
  if (camSignal === 'ip' && recType === 'dvr') return 'كاميرا IP لا تعمل مع DVR';
  if (camSignal === 'wifi' && recType === 'dvr') return 'كاميرا Wi-Fi لا تعمل مع DVR';
  return null;
}
