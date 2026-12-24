import type { IoverlanderCategory } from '@open-outdoor/shared';
import { outdoorIoverlanderCategory, type OutdoorFeatureSummary } from './outdoor-map';

export type SearchPoint = [number, number];
export type SearchBounds = OutdoorFeatureSummary['bounds'];
export type SearchSource = 'all' | 'public' | 'private';
export interface PlaceSearch {
  query: string;
  categories: readonly IoverlanderCategory[];
  source: SearchSource;
  center: SearchPoint;
  area: SearchBounds | null;
  miles: number | null;
}

export interface PlaceMatch {
  feature: OutdoorFeatureSummary;
  point: SearchPoint;
  miles: number;
  score: number;
}

export function parseCoordinates(text: string): SearchPoint | null {
  const parts = /^([+-]?\d{1,3}(?:\.\d+)?)\s*(?:,|\s)\s*([+-]?\d{1,3}(?:\.\d+)?)$/.exec(
    text.trim(),
  );
  if (!parts) return null;
  const lat = Number(parts[1]),
    lon = Number(parts[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lon, lat] : null;
}

export function searchWords(text: string) {
  return (
    text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

// One insertion, deletion, substitution or adjacent transposition. Avoid fuzzy short codes.
function nearWord(a: string, b: string) {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length)
    return a.length > b.length ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i);
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  );
}

function relevance(feature: OutdoorFeatureSummary, terms: string[], phrase: string) {
  if (!terms.length) return 0;
  const { name, unit, category } = feature.properties;
  const words = searchWords(name);
  const label = words.join(' ');
  if (label === phrase) return 0;
  if (label.startsWith(phrase)) return 1;
  if (label.includes(phrase)) return 2;
  let context: string[] | undefined;
  let score = 3;
  for (const token of terms) {
    if (words.some((w) => w.startsWith(token))) continue;
    context ??= searchWords([unit, category].join(' '));
    if (context.some((w) => w.startsWith(token))) score = Math.max(score, 4);
    else if (words.some((w) => nearWord(token, w)) || context.some((w) => nearWord(token, w)))
      score = 5;
    else return Infinity;
  }
  return score;
}

const radians = Math.PI / 180;
export function distanceMiles([x, y]: SearchPoint, [lon, lat]: SearchPoint) {
  const a =
    Math.sin(((lat - y) * radians) / 2) ** 2 +
    Math.cos(y * radians) * Math.cos(lat * radians) * Math.sin(((lon - x) * radians) / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

function containsLongitude(lon: number, [w, , e]: SearchBounds) {
  const span = e - w;
  if (Math.abs(span) >= 360) return true;
  if (lon >= w && lon <= e) return true;
  const offset = (lon - w) % 360;
  return (offset < 0 ? offset + 360 : offset) <= (span < 0 ? span + 360 : span);
}

export function inSearchArea([lon, lat]: SearchPoint, area: SearchBounds) {
  return lat >= area[1] && lat <= area[3] && containsLongitude(lon, area);
}

// Two longitude arcs overlap if either one's western edge lies in the other.
export function searchIntersects(area: SearchBounds, catalog: SearchBounds) {
  return (
    area[1] <= catalog[3] &&
    area[3] >= catalog[1] &&
    (containsLongitude(area[0], catalog) || containsLongitude(catalog[0], area))
  );
}

const resultLimit = 30;
function compareMatches(a: PlaceMatch, b: PlaceMatch) {
  return (
    a.score - b.score ||
    a.miles - b.miles ||
    a.feature.properties.name.localeCompare(b.feature.properties.name) ||
    a.feature.id.localeCompare(b.feature.id)
  );
}

// A result outside the best 30 distinct IDs cannot improve when more hits arrive.
// Reuse the local ranking when the asynchronous catalog search completes.
export function rankPlaces(
  features: readonly OutdoorFeatureSummary[],
  search: PlaceSearch,
  localMatches?: readonly PlaceMatch[],
): PlaceMatch[] {
  const terms = searchWords(search.query).slice(0, 8);
  const phrase = terms.join(' ');
  const matches = localMatches ? [...localMatches] : [];
  const window = search.miles === null ? null : searchWindow(search);
  for (const feature of features) {
    const p = feature.properties;
    if (
      p.kind === 'boundary' ||
      (search.source !== 'all' && p.origin !== search.source + '-catalog')
    )
      continue;
    if (
      search.categories.length &&
      (p.kind !== 'poi' || !search.categories.includes(outdoorIoverlanderCategory(p.category)))
    )
      continue;
    const [w, s, e, n] = feature.bounds;
    const point: SearchPoint = [(w + e) / 2, (s + n) / 2];
    if (search.area && !inSearchArea(point, search.area)) continue;
    if (window && !inSearchArea(point, window)) continue;
    const score = relevance(feature, terms, phrase);
    if (!Number.isFinite(score)) continue;
    const miles = distanceMiles(point, search.center);
    if (search.miles !== null && miles > search.miles) continue;
    const match = { feature, point, miles, score };
    if (matches.length === resultLimit && compareMatches(match, matches[resultLimit - 1]!) > 0)
      continue;
    const old = matches.findIndex((m) => m.feature.id === feature.id);
    if (old !== -1) {
      if (compareMatches(match, matches[old]!) > 0) continue;
      matches.splice(old, 1);
    }
    const index = matches.findIndex((m) => compareMatches(match, m) < 0);
    if (index < 0) matches.push(match);
    else matches.splice(index, 0, match);
    if (matches.length > resultLimit) matches.pop();
  }
  return matches;
}

// The R-tree prefilter can include extra candidates. Use great-circle distance for final inclusion.
export function searchWindow({ center: [x, y], miles, area }: PlaceSearch): SearchBounds {
  if (miles === null) return area ?? [-180, -90, 180, 90];
  const angle = miles / 3958.8;
  const dy = angle / radians;
  const dx =
    Math.abs(y) + dy >= 90 ? 180 : Math.asin(Math.sin(angle) / Math.cos(y * radians)) / radians;
  return [x - dx, Math.max(-90, y - dy), x + dx, Math.min(90, y + dy)];
}

export function recentQueries(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const recent: string[] = [];
  for (const raw of values) {
    if (typeof raw !== 'string') continue;
    const value = raw.trim();
    if (!value || value.length > 120 || parseCoordinates(value) || seen.has(value.toLowerCase()))
      continue;
    seen.add(value.toLowerCase());
    recent.push(value);
    if (recent.length === 8) break;
  }
  return recent;
}
