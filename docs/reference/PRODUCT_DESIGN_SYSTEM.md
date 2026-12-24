# WP-501 Product design system

Field Atlas II is the approved visual system. Start with the [visual direction](../design/visual-direction.md) and [illustrated guide](../design/Open%20Outdoor%20Visual%20Design%20Guide.docx). The 38 concept collections use synthetic records. Actual screens depend on installed coverage, device capabilities, permissions and saved activities.

## Identity and tokens

The canonical values live in [design-system.ts](../../packages/shared/src/design-system.ts). The name is Open Outdoor. Preserve the proportions and clear space of the [ridge, reflection and sun mark](../../apps/mobile/assets/README.md). Use the full-color square for the app icon and About. Keep the compass for Explore, magnifier for Search, segmented path for Track and bookmark for Saved.

| Role | Light | Dark | High contrast |
| --- | --- | --- | --- |
| Background | #FAF8EF | #102820 | #000000 |
| Surface | #FFFEF8 | #1A372C | #000000 |
| Ink | #143B2D | #FAF6E7 | #FFFFFF |
| Secondary text | #51675D | #BDD0C3 | #EEEEEE |
| Accent | #13543E | #B4DCAD | #B2EEFF |
| Selected | #E4ECDF | #2B4B3C | #163E4B |
| Caution | #79520B | #F2D08D | #FFF19D |
| Danger | #9D292C | #FFB3AC | #FFBDBD |
| Route | #9C325B | #FFAFD6 | #FFC2EA |
| Location | #164FBC | #B2D1FF | #C9E0FF |

Use Georgia or a platform serif for page names and place titles. The display size is 39 points, title 23, body 17, caption 14 and category label 12. Use system text and tabular digits for the 54-point timer. Allow native scaling. Space elements by 4, 8, 12, 16, 24 or 32 points. Controls have 17-point corners, cards 23, capsules 26 and sheets 30. Use light rules between rows. Reserve shadows for floating controls and sheets.

[FieldArt](../../apps/mobile/FieldArt.tsx) uses seven offline landscape prints. Keep them decorative and separate from data. The home icon, prints, category-independent line geometry and [synthetic terrain](../../apps/browser-fixture/src/terrain.jpg) are original project assets under Apache-2.0. The native icon renderer uses view segments and circles. The browser uses matching SVG geometry. Existing map fonts, attributions and license texts remain in force.

## Screen behavior

- **Explore** fills the area above navigation. Offset floating actions by the top safe area. Measure the toolbar and recording banner before positioning attribution, zoom and location controls. The selection sheet scrolls. Keep the map mounted across tabs and Settings.
- **Search** retains text and category. Offer quick campsite, wild camping and water filters alongside the full picker. Use a print, name, type and origin for results where available. Keep search usable after a render failure.
- **Place details** group the category and source with access, visitor information and any supplied amenities. Read up to five amenities in the summary and retain the full list. Keep opening hours, fees, descriptions, conditions, dates, attribution and community reports attached to the source. Disable Directions and its handoff when navigation is disallowed.
- **Track** shows mode and location access before starting. Replace the print with the recorded path over an offline map as soon as a usable position arrives. Show status, elapsed time, distance, ascent, speed, GPS quality and available elevation. Keep pause, resume, recovery, finish review and save retry. Discard requires separate confirmation.
- **Saved** uses segmented Hikes and Places choices. Default to a compact list with route thumbnails and durable measurements. Maps shows larger previews. Saving or reopening a hike shows its summary with an offline route preview, key measurements, expandable details and View full map. The options menu offers Rename, Export and Delete. GPX and GeoJSON exports omit timestamps and names, preserve pause gaps and trim endpoints by default. Keep confirmed deletion separate from the map action so recordings with no positions can still be deleted. A bookmark uses an optional boolean on the existing private journal entry. Removing it keeps notes and check-ins. Removing an otherwise empty bookmark deletes the entry. A failed protected write never publishes the change.
- **Settings** groups Maps, Appearance, Recording, About and sources, and Advanced. Preserve installed inventory, visibility, source evidence, review before import, pairing fingerprints, update verification, rollback, revocation and deletion confirmations. Keep diagnostics and sharing explicit. Preserve a readable startup fallback.
- **Navigation** has four named destinations in a separate bottom safe area. In the wide browser map a rail sits beside the map and selection panel. The browser fixture uses session-only example bookmarks. Device tracking, trusted transfers and map installation remain native.

## Component contract and state coverage

The shared `componentCatalog` is the state inventory. Native components live in `apps/mobile/ProductComponents.tsx`; browser semantic renderers live in `apps/browser-fixture/src/components.ts`. The browser catalog displays every field-state definition and inventories every component variant. It is a local development surface, not a consumer web product.

| Component | Variants/states | Behavior and review |
| --- | --- | --- |
| Button | Default, pressed, focused, selected, disabled, busy, destructive | 52-point minimum; text label; selected semantics and border/text treatment; busy disables activation; destructive meaning is explicit. Real recorder discard retains its confirmation. |
| Navigation | Default, selected, focused | Explore, Search, Track, Saved; accessible names and selected state; active recording offers a return-to-controls action. |
| Notice | All 24 field states below | Title, body, original icon and semantic tone; live announcements only at active state surfaces, not the entire static catalog. |
| Origin badge | Public catalog, private catalog, private activity, unknown; synthetic fixture explicitly named | Never infer public origin from an unrecognized value. A private label does not grant redistribution rights. |
| Card | Default, selected, empty | Wrapping content, heading, border; explicit selection label; meaningful empty-state next step. |
| Search | Default, focused, populated, empty, disabled | Visible name, local text/filter results and result count. Browser filter and query survive appearance changes. Native search reads the configured local and installed catalogs. |
| Metric | Available, unknown, degraded | Unknown is a word, not a fabricated zero; reduced confidence is written out. |
| Detail | Fresh, stale, unknown, conflict, closure, private origin | Name, source, origin, coverage, freshness, restrictions, uncertainty and provenance; no current-access promise based on a source date. Untrusted browser strings are escaped. |
| Legend | Collapsed, expanded | Seven camping statuses, individual text/mark and explanations; no color-only permission inference. |

Required field states: empty, loading, error, stale source, degraded GPS, offline, denied permission, expired provisioning, catalog activation, rollback, partial import, insufficient space, source conflict, unavailable private extension, rights-excluded content, private origin, closure, unknown access, recording, paused, recoverable, low battery, checkpoint error and completion. Each has a stable `fieldStates` key, meaningful copy, tone and icon; all are rendered in the interactive catalog. A preview state is not a substitute for a backend event or a claimed completed action.

## Map hierarchy and integration

`createProductMapStyle` accepts local GeoJSON for base features, canonical places, selected route, active track and user location. Base feature `kind` values are land, water, road, trail, closure and hazard; land `campingStatus` uses the seven canonical statuses. Geometry types must match the layer (polygons for land/water, lines for road/trail/closure, points for hazards/places/location). Callers pass canonically resolved places from the existing data pipeline; styling does not re-merge records or stack source copies.

Layer order is background → land/water → road/trail → land status boundaries → clustered places → closures/hazards → selected route and halo → active recording and halo → user location and halo. Clusters use a 44-pixel radius through zoom 13; individual points progressively increase size with zoom. The selected route is dashed; recording is solid; the user position is ringed. Status boundary patterns supplement color; the semantic legend and non-map detail are required companions, especially where patterns coincide. Cluster membership/count and source/confidence remain the renderer's accessible detail responsibility.

The native map uses MapLibre with local basemaps and installed overlays. See [OutdoorMap](../../apps/mobile/OutdoorMap.tsx), [outdoor styling](../../packages/map/src/outdoor-map.ts) and [state packages](../../packages/map/src/state-packages.ts). Preserve source geometry, category colors, cluster counts and zoom-dependent density. Distinguish the last sampled position from the live GPS indicator. Keep discontinuities across pauses in the path and profile.

The browser illustration has its own synthetic paths and selectable camp, land, trail, viewpoint and water examples. Never copy its routes or access assumptions into production data. The 32 native place categories and seven camping statuses use the shared category definitions and map legend. Explicit source status governs camping labels. Leave uncertain use visible even when a site has a tent symbol.

## Appearance, motion and feedback

The mobile shell follows device light/dark appearance unless explicitly overridden; high contrast is available in its secondary appearance controls. The browser initially observes dark and increased-contrast preferences and provides all three overrides. Production VoiceOver/Increase Contrast/Bold Text device acceptance belongs to WP-502.

Every enabled palette text pair is tested at 4.5:1 and meaningful control/map halo contrasts at 3:1 where applicable. Layout wraps rather than clamping Dynamic Type. Browser keyboard focus has an explicit ring; reduced motion removes the optional button color transition. Native components do not introduce animations or background timers. The feedback policy defines short optional lifecycle, favorite, catalog/import, filter and error feedback; reduced motion yields zero duration and the haptics-off preference yields no haptic. This is the shared policy for native feedback adapters, not a claim of measured haptic behavior on hardware.

## Reproduce the review

1. Use the repository-pinned Node and pnpm versions and run `pnpm install --frozen-lockfile`.
2. Run `pnpm quality`, `pnpm test:privacy`, and `pnpm build:ios:bundle`.
3. Install Chromium with `pnpm exec playwright install chromium`, then run `pnpm test:design:browser`. Alternatively set `BROWSER_CHANNEL=msedge` for an installed Edge browser.
4. Inspect `dist/design-qa/report.json` and the synthetic screenshots. Browser checks cover 320, 390 and 1024-pixel widths, all appearances, 200% text, target sizes, keyboard skip/focus, search/filter/empty/detail, campground bookmarks, land selection, native-capability messaging, private origin, state changes, disabled/busy controls, reduced motion and absence of external requests.
5. For interactive review, run `pnpm --filter @open-outdoor/browser-fixture exec vite --host 127.0.0.1`. Review the catalog, all field states and camping legend using keyboard and supported appearances.

No browser result closes physical iPhone 14, VoiceOver, Dynamic Type, outdoor-readability, energy, endurance or production GPU-map gates. Record those on a pinned candidate in WP-502/WP-503 and the WP-506 release audit.
