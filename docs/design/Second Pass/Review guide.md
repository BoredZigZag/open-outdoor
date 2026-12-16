# Open Outdoor · Field Atlas II

[Open the standalone preview](Open%20Outdoor.html) and choose **Screen index** at the bottom. The arrows move between collections. Click inside a phone to try its controls. The phones are independent examples. Switching collections or selecting Reset restores the sample state.

## A five-minute review

1. In **01**, open Hemlock Camp, choose **Plan visit**, and expand the visitor details. Return to the campground and scroll down to compare community reports with a private note.
2. In the right phone, open **Access rules**, then **See closure**. North Bluff has a hatched boundary and a disabled directions action. Willow Basin itself has a separate permit requirement.
3. In **05**, choose an iOverlander symbol to filter Search. Compare the seven camping states in the middle phone. The three marker-density options are on the right.
4. In **07**, try the recording controls. In **25**, switch units, inspect an elevation sample and compare a planned route with a recording that has gaps.
5. Switch between day, night and high contrast. The layout controls show three examples, one phone or a wide map with a side panel. Collection **34** demonstrates enlarged text.

## Coverage by app surface

| Surface | Collections | What to inspect |
| --- | --- | --- |
| Explore and Search | 01, 02, 05, 08, 10, 11, 35 | Parks and land, trails, viewpoints, camps, water, imported places, categories, density, clusters, layers, legend, zoom and recentering, empty results, map loading and failure |
| Place records | 01–06, 09 | Site type, origin, facilities, fees, hours, season, access rules, boundaries, closures, directions, source dates, credits, community reports and personal notes |
| Track | 07, 12–14, 24–26, 38 | Location permission states, mode choice, live and last recorded position, recording, pause, resume, finish, retry, recovery and discard |
| Profiles and Saved | 13, 15, 25, 36 | Recorded and planned paths, units, ascent and descent, gaps, unavailable elevation, missing references, saved places and hikes, empty libraries |
| Settings and map inventory | 16–18, 27–28 | Appearance, recording preferences, basemaps, public packages, private overlays, visibility, GeoJSON review, limits, import failure, integrity failure and reset |
| Laptop and package updates | 19–20, 29–30, 37 | Discovery, QR and manual pairing, fingerprint review, trust revocation, blocked updates, transfer, verification, activation, failure, rollback and removal |
| Help and diagnostics | 21, 31–32, 38 | Credits, licenses, map limits, launch error, unavailable diagnostics, timing, protection, memory and sharing preview |
| Shared visual states | 22–23, 33–34 | All 24 field notices, component examples, keyboard focus, larger type and reflow |

## What was checked

The review used the [approved guide](../Open%20Outdoor%20Visual%20Design%20Guide.docx), [visual direction](../visual-direction.md), [design system](../../reference/PRODUCT_DESIGN_SYSTEM.md), [mobile screens](../../../apps/mobile/) and [browser fixture](../../../apps/browser-fixture/src/). The 32 category labels, glyphs and colors came from the [shared category definitions](../../../packages/shared/src/ioverlander.ts). The seven camping labels and explanations came from the [map style definitions](../../../packages/map/src/product-style.ts).

The 38 three-screen collections use 108 distinct example views. Some screens recur to show how adjacent steps fit together. Chromium layout checks covered every collection in three appearances and the wide light layout. Interaction checks covered search, filtering, place notes, blocked directions, recording, saving, profile inspection, map changes and pairing examples.

## Decision scope

This is a visual proposal. Sample geography, site records, dates, fees and access rules are fictional. The campground print, amenity summary, bookmark controls and illustrated journal are proposed design treatments. Actual content depends on available data. The examples reuse illustrative terrain and routes.

The prototype simulates device operations, permissions, transfers, external handoffs, diagnostics and recording. It does not use live GPS or modify installed maps. System-owned screens are represented by the app controls that lead to them. The browser checks do not establish native accessibility, performance or behavior on a physical device.

The approved guide, original app and first review remain unchanged.
