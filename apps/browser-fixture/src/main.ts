import {
  appearances,
  palettes,
  designTokens as t,
  fieldStates,
  componentCatalog,
  type Appearance,
  type FieldState,
  type AppSection,
  type IconName,
} from '@open-outdoor/shared';

import { campingLegend, phase1OfflineMapFixture } from '@open-outdoor/map';

import { badge, button, detailCard, escapeHtml, icon, notice } from './components';

import './style.css';

const app = document.querySelector<HTMLElement>('#app');

if (app === null) throw new Error('Application root missing');

const root = app;

let appearance: Appearance = matchMedia('(prefers-contrast: more)').matches
  ? 'high-contrast'
  : matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';

let section: AppSection = 'explore';

let searchText = '';

let searchKind = 'all';
let markerDetail = 'automatic';
const quickFilters = [
  ['all', 'All'],
  ['camp', 'Campsites'],
  ['wild', 'Wild'],
  ['water', 'Water'],
] as const;
const categories =
  '<option value="all">All places</option><option value="camp">Campsites</option><option value="wild">Wild campsites</option><option value="trail">Trails</option><option value="poi">Places</option><option value="land">Land</option><option value="water">Water</option>';
function quickControls() {
  return `<div class="quick-row map-quick">
  <button popovertarget="places-menu" aria-pressed="${searchKind !== 'all'}"><span>Places <span aria-hidden="true">▾</span></span></button>
  <button data-settings-page="maps"><span>${icon('layers')} Layers</span></button>
  <button popovertarget="detail-menu" aria-pressed="${markerDetail !== 'automatic'}"><span>Detail <span aria-hidden="true">▾</span></span></button>
  </div>
  <div popover id="places-menu"><label>Show on map<select id="map-kind">${categories}</select></label>${legend()}</div>
  <div popover id="detail-menu" role="radiogroup" aria-label="Marker detail">${[
    ['automatic', 'Automatic detail'],
    ['fewer', 'Fewer markers'],
    ['more', 'More markers'],
  ]
    .map(
      ([value, label]) =>
        `<label><input type="radio" name="marker-detail" value="${value}" ${value === markerDetail ? 'checked' : ''}>${label}</label>`,
    )
    .join('')}</div>`;
}

let selectedState: FieldState = 'offline';

const route = phase1OfflineMapFixture.routes[0]!;

interface Example {
  id: string;
  name: string;
  kind: string;
  label: string;
  art: string;
  glyph: IconName;
  x: number;
  y: number;
}
const [trailhead, preserve] = phase1OfflineMapFixture.features;
const places: Example[] = [
  {
    id: 'camp',
    name: 'Pine Lake Camp',
    kind: 'camp',
    label: 'Established campground',
    art: 'camp',
    glyph: 'tent',
    x: 284,
    y: 309,
  },
  { ...route, kind: 'trail', label: 'Loop trail', art: 'dawn', glyph: 'track', x: 170, y: 358 },
  { ...preserve!, label: 'Conservation area', art: 'forest', glyph: 'tree', x: 163, y: 175 },
  { ...trailhead!, label: 'Trailhead', art: 'autumn', glyph: 'pin', x: 107, y: 332 },
  {
    id: 'overlook',
    name: 'Granite Peak',
    kind: 'poi',
    label: 'Viewpoint',
    art: 'alpine',
    glyph: 'compass',
    x: 70,
    y: 211,
  },
  {
    id: 'spring',
    name: 'Willow Spring',
    kind: 'water',
    label: 'Water source',
    art: 'sunset',
    glyph: 'water',
    x: 269,
    y: 181,
  },
];
let selected = places[0]!;
const bookmarks = new Set<string>();
let savedTab = 'hikes';
const cover = (place: Example) => `<div class="print ${place.art}" aria-hidden="true"></div>`;
function bookmark(place: Example) {
  return `<button class="icon-button" data-bookmark="${place.id}" aria-label="Bookmark ${escapeHtml(place.name)}" aria-pressed="${bookmarks.has(place.id)}">${icon('saved')}</button>`;
}
function row(place: Example) {
  return `<li><button class="place-result" type="button" data-place="${place.id}">${cover(place)}<span><strong>${escapeHtml(place.name)}</strong><small>${place.label} · Public</small></span><span aria-hidden="true">›</span></button></li>`;
}

function applyAppearance(value: Appearance): void {
  appearance = value;

  document.documentElement.dataset.appearance = value;

  for (const [key, color] of Object.entries(palettes[value]))
    document.documentElement.style.setProperty(`--${key}`, color);

  for (const [key, value] of Object.entries(t.space))
    document.documentElement.style.setProperty(`--space-${key}`, `${value}px`);

  document.documentElement.style.setProperty('--target', `${t.target.minimum}px`);

  document.documentElement.style.setProperty('--radius', `${t.radius.card}px`);

  document.documentElement.style.setProperty('--control-radius', `${t.radius.control}px`);

  document.documentElement.style.setProperty('--feedback', `${t.motion.feedbackMs}ms`);
}

function mapPreview(): string {
  const path =
    'M110 374L99 355 105 341 98 327 108 315 94 299 99 282 117 270 128 254 120 240 127 222 149 219 163 204 180 207 201 194 219 199 228 181 250 181 267 202 285 211 282 229 289 240 283 257 265 261 252 282 251 301 239 314 218 320 212 339 196 342 182 361 160 357 147 369 129 365Z';
  const zone =
    'M39 187 71 160 124 149 147 165 181 128 232 135 269 160 314 149 348 205 331 235 350 263 311 302 291 348 235 357 209 383 158 369 105 383 89 347 44 322 63 273 32 243Z';
  return `<figure class="map"><div class="plot">
   <svg viewBox="0 0 390 480" role="img" aria-label="Illustrative preserve boundary, dashed loop trail and ringed location">
   <path d="${zone}" fill="#16553725" stroke="var(--surface)" stroke-width="4"/>
   <path d="${zone}" fill="none" stroke="var(--accent)" stroke-dasharray="8 3" stroke-width="2"/>
   <path d="${path}" fill="none" stroke="var(--surface)" stroke-width="7"/>
   <path d="${path}" fill="none" stroke="var(--route)" stroke-width="3.5" stroke-dasharray="9 6"/>
   <circle cx="99" cy="282" r="19" fill="#639bff65"/><circle cx="99" cy="282" r="9" fill="var(--location)" stroke="var(--surface)" stroke-width="4"/>
   <text x="174" y="301" transform="rotate(-47 174 301)">Pine Lake</text></svg>
   ${places
     .filter(
       (p) =>
         (searchKind === 'all' || p.kind === searchKind || p.kind === 'land') &&
         (markerDetail !== 'fewer' || p.kind === 'land' || p.id === selected.id),
     )
     .map(
       (p) =>
         `<button class="marker ${p.kind}" style="left:${p.x / 3.9}%;top:${p.y / 4.8}%" data-marker="${p.id}" aria-pressed="${selected.id === p.id}" aria-label="${escapeHtml(p.name)}">${icon(p.glyph)}${markerDetail === 'more' || p.id === 'camp' || p.kind === 'land' || p.id === 'overlook' ? '<span aria-hidden="true">' + escapeHtml(p.name) + '</span>' : ''}</button>`,
     )
     .join('')}
   </div><figcaption>Illustrative map</figcaption></figure>`;
}

function legend(): string {
  return `<details class="card"><summary>Land and camping legend</summary><ul class="legend">${campingLegend.map((entry) => `<li><strong>${escapeHtml(entry.mark)} · ${escapeHtml(entry.label)}</strong><p>${escapeHtml(entry.explanation)}</p></li>`).join('')}</ul></details>`;
}

function resultDetail(place: Example): string {
  return (
    cover(place) +
    detailCard({
      name: place.name,

      origin: 'public-catalog',

      source: 'Open Outdoor synthetic fixture',

      coverage: 'Synthetic preserve only; not a field catalog',

      freshness: 'Unknown — no live verification',

      restrictions: 'No verified access rules in this fixture',

      uncertainty: 'Access unknown. Missing information is not permission.',

      provenance: 'Project-authored synthetic geometry, Apache-2.0',
    })
  );
}

let settingsOpen = false;
let settingsPage: 'index' | 'maps' | 'appearance' | 'about' | 'advanced' = 'index';
let placeOpen = false;

function surface(): string {
  if (settingsOpen) {
    if (settingsPage === 'maps')
      return `<div class="settings-list"><h2>Bundled</h2><article class="inventory-row">${icon('folder')}<div><strong>Illustrative map</strong><p>Synthetic browser fixture</p></div></article><h2>Public packages</h2><p>No public packages</p><h2>Private data</h2><p>No private datasets</p><p class="quiet-note">Package installation requires the native app.</p></div>`;
    if (settingsPage === 'appearance')
      return `<div class="settings-list"><label for="appearance">Appearance</label><select id="appearance">${appearances.map((value) => `<option value="${value}" ${appearance === value ? 'selected' : ''}>${value === 'high-contrast' ? 'High contrast' : value === 'dark' ? 'Dark' : 'Light'}</option>`).join('')}</select><p>Text size follows your device.</p></div>`;
    if (settingsPage === 'about')
      return `<div class="settings-list"><h2>Open Outdoor</h2><p>Offline maps and private hikes</p><details class="card"><summary>Map sources</summary><p>All places and geometry here are synthetic browser references. Apache-2.0 · No network assets.</p></details><details class="card"><summary>Map limits</summary><p>No turn instructions. Mapped places do not establish access or camping permission.</p></details><details class="card"><summary>Licenses</summary><p>Original Open Outdoor tokens, geometry and map styles · Apache-2.0</p></details></div>`;
    if (settingsPage === 'advanced')
      return `<details class="design-tools" open><summary>Design preview</summary><p class="fixture-label">Synthetic reference</p><label for="field-state">Field state preview</label><select id="field-state">${Object.entries(
        fieldStates,
      )
        .map(
          ([value, state]) =>
            `<option value="${value}" ${value === selectedState ? 'selected' : ''}>${escapeHtml(state.title)}</option>`,
        )
        .join(
          '',
        )}</select><div id="field-notice" role="status">${notice(selectedState)}</div>${catalog()}</details>`;
    return `<div class="settings-list"><div class="print forest"></div>${[
      ['maps', 'Maps', 'Public packages and private data', 'folder'],
      ['appearance', 'Appearance', 'Light · Dark · High contrast', 'sun'],
      ['about', 'About and sources', 'Attribution and licenses', 'info'],
      ['advanced', 'Advanced', 'Design preview and component library', 'settings'],
    ]
      .map(
        ([value, title, sub, glyph]) =>
          `<button class="inventory-row" data-settings-page="${value}">${icon(glyph as IconName)}<span><strong>${title}</strong><small>${sub}</small></span><span aria-hidden="true">›</span></button>`,
      )
      .join('')}</div>`;
  }
  if (section === 'explore')
    return `<div class="explore-workspace"><div class="map-stage">${mapPreview()}<div class="map-actions"><div class="map-toolbar"><button data-section="search">${icon('search')}Find a place</button><button class="icon-button" id="settings" aria-label="Settings">${icon('settings')}</button></div>${quickControls()}</div></div>
  <div class="place-panel"><div class="title-row"><div><div class="eyebrow">${icon(selected.glyph)} ${selected.label}</div><h2>${escapeHtml(selected.name)}</h2></div>${bookmark(selected)}</div>
  <div class="access-preview"><span>${icon('info')} Access unknown</span>Public map</div>
  <p>Check access rules with the managing agency.</p>
  ${placeOpen ? `<button id="close-place">Close place</button><div id="selected-detail">${resultDetail(selected)}</div>` : `<button id="place-details" class="primary-action">${icon('map')}Details</button><div class="wide-only">${cover(selected)}${legend()}</div>`}
  </div></div>`;
  if (section === 'search')
    return `<section class="search-card"><label class="sr-only" for="query">Place or trail name</label><div class="search-field">${icon('search')}<input type="search" id="query" value="${escapeHtml(searchText)}" autocomplete="off" placeholder="Find a place"><div class="filters">${icon('filter')}<select aria-label="Categories" id="kind">${categories}</select></div></div><div class="quick-row search-quick">${quickFilters.map(([value, label]) => `<button data-filter="${value}"><span>${label}</span></button>`).join('')}</div><p id="result-count" role="status" class="eyebrow"></p><ul id="results" class="results"></ul><div id="selected-detail" tabindex="-1"></div></section>`;
  if (section === 'track')
    return `<section class="recording-card"><div class="print dawn"><button data-section="explore">${icon('map')}Map</button></div><div class="track-sheet"><div class="title-row"><span class="eyebrow">${icon('track')}Ready</span><span class="badge">${icon('signal')} GPS unknown</span></div><div class="timer">00:00:00</div><div class="recording-metrics">${['Distance', 'Ascent', 'Avg. speed'].map((key) => `<div><strong>—</strong>${key}</div>`).join('')}</div><div class="inventory-row">${icon('track')}<div><strong>Recording mode</strong><small>Balanced</small></div></div>${button('Start recording', 'id="start" class="primary-action"', 'play')}<p class="quiet-note">Recording requires the native app.</p></div></section>`;
  const savedPlaces = places.filter((p) => bookmarks.has(p.id));
  return `<section class="saved-card"><div class="switcher">${['Hikes', 'Places'].map((tab) => `<button data-tab="${tab.toLowerCase()}" aria-pressed="${savedTab === tab.toLowerCase()}">${tab}</button>`).join('')}</div>
  ${savedTab === 'hikes' ? `<div class="print autumn"></div><h2>No hikes yet</h2>${button('Record a hike', 'data-section="track" class="primary-action"', 'track')}<p class="quiet-note">Saved on your device</p>` : `${savedPlaces.length ? `<ul class="results">${savedPlaces.map(row).join('')}</ul>` : `<div class="print alpine"></div><h2>No places yet</h2>${button('Find a place', 'data-section="search" class="primary-action"', 'search')}`}<p class="quiet-note">Preview bookmarks last until you reload.</p>`}</section>`;
}

function catalog(): string {
  return `<section id="catalog" aria-labelledby="catalog-heading"><h2 id="catalog-heading">Component catalog</h2><p>Every example below is synthetic QA. Expand a component to review its states.</p>

    <details class="card"><summary>Buttons and navigation</summary><div class="controls">${button('Default')}${button('Selected', 'aria-pressed="true"')}${button('Disabled', 'disabled')}${button('Saving…', 'aria-busy="true" disabled')}${button('Destructive example', 'class="destructive" id="destructive-example"')}${button('Pressed preview', 'class="pressed"')}${button('Focus preview', 'class="focus-preview"')}</div><p id="button-demo" role="status">Use Tab to review actual keyboard focus. Disabled and busy controls do not activate.</p></details>

    <details class="card"><summary>Origin badges, cards and metrics</summary><div class="controls">${['public-catalog', 'private-catalog', 'user', 'unknown'].map(badge).join('')}</div><article class="card selected"><h3>Selected card</h3><p>Selection has a border and an explicit label.</p></article>${notice('empty')}<p>Distance: 1.2 km · Ascent: Unknown · GPS: Degraded — reduced confidence</p></details>

    <details class="card"><summary>Search input states</summary><label for="example-search">Search example</label><input id="example-search" type="search" value="Hemlock"><label for="disabled-search">Unavailable search</label><input id="disabled-search" type="search" disabled placeholder="Catalog unavailable"><p>Tab to focus; clear the populated input to inspect the empty state.</p></details>

    <details class="card" id="all-states"><summary>All ${Object.keys(fieldStates).length} field states</summary><div class="state-grid">${Object.keys(
      fieldStates,
    )

      .map((state) => notice(state as FieldState))

      .join('')}</div></details>

    <details class="card"><summary>Detail states</summary>${(['stale', 'unknown', 'conflict', 'closure', 'private-origin'] as const).map((state) => notice(state)).join('')}${detailCard({ name: 'Fresh source example', origin: 'public-catalog', source: 'Synthetic source', coverage: 'Synthetic preserve', freshness: 'Data as of 2026-09-09; freshness is not live access confirmation', restrictions: 'Example closure effective until reviewed by the authority', uncertainty: 'Source dates do not establish current safety', provenance: 'Synthetic QA; no real source assertion' })}</details>

    <details class="card"><summary>Catalog state inventory</summary><dl>${Object.entries(
      componentCatalog,
    )

      .map(
        ([component, states]) =>
          `<div><dt>${escapeHtml(component)}</dt><dd>${states.map(escapeHtml).join(', ')}</dd></div>`,
      )

      .join('')}</dl></details>

    </section>`;
}

function updateSearch(): void {
  const query = root.querySelector<HTMLInputElement>('#query')?.value.trim().toLowerCase() ?? '';

  const kind = root.querySelector<HTMLSelectElement>('#kind')?.value ?? 'all';

  searchText = root.querySelector<HTMLInputElement>('#query')?.value ?? '';

  searchKind = kind;
  root.querySelector('.filters')?.classList.toggle('active', kind !== 'all');
  root
    .querySelectorAll<HTMLButtonElement>('[data-filter]')
    .forEach((button) =>
      button.setAttribute('aria-pressed', String(button.dataset.filter === kind)),
    );

  const filtered = places.filter(
    (place) => place.name.toLowerCase().includes(query) && (kind === 'all' || place.kind === kind),
  );

  const list = root.querySelector<HTMLElement>('#results');

  if (!list) return;

  const category = quickFilters.some(([value]) => value === kind)
    ? ''
    : root.querySelector<HTMLSelectElement>('#kind')?.selectedOptions[0]?.textContent;
  root.querySelector('#result-count')!.textContent =
    `${filtered.length} results${category ? ' · ' + category : ''}`;

  list.innerHTML = filtered.length ? filtered.map(row).join('') : `<li>${notice('empty')}</li>`;

  root.querySelector('#selected-detail')!.replaceChildren();
}

root.addEventListener('click', (event) => {
  const target = event.target;

  if (!(target instanceof Element)) return;

  if (target.closest('#start')) {
    root.querySelector('#action-status')!.textContent =
      'Native tracking is unavailable in this browser fixture. Use a physical iPhone build.';
    root.querySelector('#action-status')?.scrollIntoView({ block: 'nearest' });

    return;
  }

  if (target.closest('#destructive-example')) {
    root.querySelector('#button-demo')!.textContent =
      'Example only. A real discard requires a separate confirmation naming the affected recording.';

    return;
  }

  const action = target.closest<HTMLButtonElement>('button');
  if (!action) return;
  const { tab, bookmark: mark, marker, place: id } = action.dataset;
  if (tab) {
    savedTab = tab;
    render();
    root.querySelector<HTMLButtonElement>('[data-tab][aria-pressed=true]')?.focus();
    return;
  }
  if (mark) {
    if (bookmarks.has(mark)) bookmarks.delete(mark);
    else bookmarks.add(mark);
    action.setAttribute('aria-pressed', String(bookmarks.has(mark)));
    return;
  }
  const place = places.find((p) => p.id === (marker ?? id));
  if (!place) return;
  selected = place;
  if (marker || section === 'saved') {
    section = 'explore';
    placeOpen = false;
    render();
    root.querySelector<HTMLButtonElement>('#place-details')?.focus({ preventScroll: true });
    return;
  }
  const detail = root.querySelector<HTMLElement>('#selected-detail')!;
  detail.innerHTML = `<div class="title-row"><div class="eyebrow">${icon(place.glyph)}${place.label}</div>${bookmark(place)}</div>${resultDetail(place)}`;
  detail.focus();
  detail.scrollIntoView({ block: 'start' });
});

function render(): void {
  const expanded = new Set(
    Array.from(root.querySelectorAll('details[open] summary'), (element) => element.textContent),
  );

  applyAppearance(appearance);

  root.dataset.section = settingsOpen ? 'settings' : section;
  root.innerHTML = `<a class="skip" href="#surface">Skip to content</a><header class="product-header">${settingsOpen ? `<button id="back">Back</button>` : ''}<h1>${settingsOpen ? { index: 'Settings', maps: 'Maps', appearance: 'Appearance', about: 'About and sources', advanced: 'Advanced' }[settingsPage] : section === 'explore' ? 'Explore' : section === 'search' ? 'Search' : section === 'track' ? 'Track' : 'Saved'}</h1>${section !== 'explore' || settingsOpen ? `<button class="icon-button" id="settings" aria-label="Settings">${icon('settings')}</button>` : ''}</header>
    <nav aria-label="Primary" class="controls">${(['explore', 'search', 'track', 'saved'] as const).map((value) => button(value[0]!.toUpperCase() + value.slice(1), `data-section="${value}" aria-pressed="${!settingsOpen && section === value}"`, value === 'explore' ? 'compass' : value)).join('')}</nav>
    <section id="surface" tabindex="-1" aria-label="${settingsOpen ? 'Settings' : section}">${surface()}</section><p id="action-status" role="status" aria-live="polite"></p>`;
  // Reserve real layout space for the phone navigation so controls cannot sit underneath it.
  const navigation = root.querySelector<HTMLElement>('nav[aria-label="Primary"]')!;
  const content = document.createElement('div');
  content.className = 'app-content';
  content.dataset.section = section;
  for (const child of Array.from(root.childNodes)) {
    if (child !== navigation) content.appendChild(child);
  }
  root.append(content, navigation);
  root.querySelectorAll<HTMLButtonElement>('button[data-section]').forEach((control) =>
    control.addEventListener('click', () => {
      settingsOpen = false;
      section = control.dataset.section as AppSection;

      render();

      root.querySelector<HTMLButtonElement>(`nav [data-section="${section}"]`)?.focus();
    }),
  );

  root.querySelector<HTMLSelectElement>('#appearance')?.addEventListener('change', (event) => {
    appearance = (event.target as HTMLSelectElement).value as Appearance;

    render();

    root.querySelector<HTMLSelectElement>('#appearance')!.focus();
  });

  root.querySelector<HTMLSelectElement>('#field-state')?.addEventListener('change', (event) => {
    selectedState = (event.target as HTMLSelectElement).value as FieldState;

    root.querySelector('#field-notice')!.innerHTML = notice(selectedState);
  });

  root.querySelector('#query')?.addEventListener('input', updateSearch);

  root.querySelector('#kind')?.addEventListener('change', updateSearch);
  root.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((button) =>
    button.addEventListener('click', () => {
      root.querySelector<HTMLSelectElement>('#kind')!.value = button.dataset.filter!;
      updateSearch();
    }),
  );
  const mapKind = root.querySelector<HTMLSelectElement>('#map-kind');
  if (mapKind) {
    mapKind.value = searchKind;
    mapKind.addEventListener('change', () => {
      searchKind = mapKind.value;
      render();
      root.querySelector<HTMLButtonElement>('[popovertarget="places-menu"]')?.focus();
    });
  }
  root.querySelectorAll<HTMLInputElement>('input[name="marker-detail"]').forEach((input) =>
    input.addEventListener('change', () => {
      markerDetail = input.value;
      render();
      root.querySelector<HTMLButtonElement>('[popovertarget="detail-menu"]')?.focus();
    }),
  );
  root.querySelectorAll('details').forEach((element) => {
    element.open =
      element.classList.contains('design-tools') ||
      expanded.has(element.querySelector('summary')?.textContent ?? '');
  });

  root.querySelector('#settings')?.addEventListener('click', () => {
    settingsOpen = true;
    settingsPage = 'index';
    render();
    root.querySelector<HTMLButtonElement>('#back')?.focus();
  });
  root.querySelector('#back')?.addEventListener('click', () => {
    if (settingsPage === 'index') settingsOpen = false;
    else settingsPage = 'index';
    render();
    root.querySelector<HTMLElement>('#surface')?.focus();
  });
  root.querySelectorAll<HTMLButtonElement>('[data-settings-page]').forEach((control) =>
    control.addEventListener('click', () => {
      settingsOpen = true;
      settingsPage = control.dataset.settingsPage as typeof settingsPage;
      render();
      root.querySelector<HTMLElement>('#surface')?.focus();
    }),
  );
  root.querySelector('#place-details')?.addEventListener('click', () => {
    placeOpen = true;
    render();
    root.querySelector<HTMLButtonElement>('#close-place')?.focus();
    root.querySelector('.place-panel')?.scrollIntoView({ block: 'start' });
  });
  root.querySelector('#close-place')?.addEventListener('click', () => {
    placeOpen = false;
    render();
    root.querySelector<HTMLButtonElement>('#place-details')?.focus();
  });
  if (!settingsOpen && section === 'search') {
    root.querySelector<HTMLSelectElement>('#kind')!.value = searchKind;

    updateSearch();
  }
}

render();
