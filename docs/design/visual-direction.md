# Open Outdoor visual direction

**Field Atlas II** is the approved second pass. The [Visual Design Guide](Open%20Outdoor%20Visual%20Design%20Guide.docx) shows how the design works across the app. The [product design system](../reference/PRODUCT_DESIGN_SYSTEM.md) defines the implementation and acceptance checks.

![Wide Explore with an illustrative preserve and campground](app-desktop-current.png)

## Design reviews

Open the [first-pass preview](Open%20Outdoor.html) or the [Field Atlas II preview](Second%20Pass/Open%20Outdoor.html) locally in a browser. The [second-pass review guide](Second%20Pass/Review%20guide.md) walks through the interactive examples. Each preview sits alongside its original screenshots.

## Identity

The gold sun rises above overlapping ridges. The lower peak reflects them in water. Use the [original mark and opaque app icon](../../apps/mobile/assets/README.md) with clear space. Set the name as **Open Outdoor**. Field Atlas II names the visual system.

Deep forest ink and warm linen carry the text. Sage groups related choices, ochre draws attention to a category or caution, and berry traces a route. Keep labels and meaningful symbols visible in every appearance. Georgia gives page and place names their distinctive shape. Use system text for actions, source evidence and measurements.

Seven locally bundled landscape prints carry the identity into Track, empty Saved states, place details, Settings and recovery screens. Use the campsite scene for camping categories and the forest for land. Render facts as live text. A decorative print conveys neither the appearance of a real site nor permission to use it.

## Navigation and discovery

- Explore fills the screen above the bottom navigation. Search and Settings float above a compact row of Places, Layers and Detail controls. Places opens the category list and Detail opens the three marker choices directly. Zoom and location stay on the map. Place selection opens a compact preview. Details keeps one My note action beside Directions. Choose mi or km beside the hike overview to update both distance and elevation.
- Search keeps All, Campsites, Wild and Water on one horizontally scrolling row. The Filters sheet combines multiple categories with a source and distance. Near me uses one location fix. Search this area uses the visible map bounds. The list and map show the same ranked matches. Each row identifies category, location when known, distance and source. Opening a result takes it to Explore. Returning through Settings or another tab preserves the query and filters.
- Track shows a daylight or night print before recording. From the first usable position, an offline map frames the recorded path and follows its progress. Pause gaps stay visible. Map opens the full track in Explore. Time, distance, ascent, speed and GPS quality sit above Pause and Finish. The elevation strip uses recorded heights and leaves gaps across pauses and missing samples. Finish opens a review with Save, return and confirmed Discard actions. A failed save can be retried or discarded.
- Saved opens to a compact list of hikes with a route thumbnail, date, distance and time. Unnamed hikes use the recording date and start time. Maps switches to larger offline previews. List returns to compact rows. Tap a hike to open its summary. The trash button asks for confirmation before deleting a saved hike, including one without usable GPS positions.
- The [hike summary](app-hike-recap.png) opens after saving a hike or tapping one in Saved or on the map. It shows the date, route, distance, recorded time and ascent. Expand Elevation & pace or Recording details for more. View full map opens the track in Explore. Done returns to the previous screen.
- The summary’s ••• menu offers Rename, Export and Delete. Export opens the iOS share sheet with a GPX or GeoJSON file. The file omits names and timestamps and keeps pauses separate. Trimming removes the first and last 200 metres of recorded distance by default. Turn it off to include exact endpoints. A hike without positions can still be renamed or deleted.
- The [Track and Saved preview](app-saved-hikes-preview.png) shows mobile components rendered in a browser with synthetic tracks over bundled tiles. The north-up overviews omit fine detail. A grid square matches the scale bar at the center latitude. The app draws the track separately so it stays visible if the background fails. A single position appears as a dot.
- The bookmark toggle sits beside the place name. Bookmarks share the protected journal with notes and check-ins. Removing a bookmark preserves those records. Notes and check-ins open directly and remain available after their map package is removed. Empty states lead directly to recording or exploration.
- Explore, Search, Track, and Saved remain labeled and reachable. Navigation occupies its own bottom safe-area row; content scrolls above it.

## Campgrounds, land and points of interest

Show category, name and origin together in the selection sheet. Keep access and available actions visible before a user opens full details. Use the trail profile for mapped hikes. A campground can summarize up to five supplied amenities above the full description, activities, hours, fees, source date and attribution. Omit absent facilities and keep missing access explicit. Distinguish a source’s community check-ins from a personal entry under My note.

A land boundary describes mapped extent. Camping eligibility, restrictions and closures require evidence from the source. The legend pairs each camping status with a mark and explanation. Respect disabled navigation on restricted destinations, including external handoffs. Keep public, private and unknown origins distinct. The unfiltered map key retains all 32 place categories.

## Settings and map inventory

Settings contains Maps, Appearance, Recording, About and sources, and Advanced. Appearance marks the active theme with a check. Licenses, full attribution, diagnostic actions, and detailed methodology stay here or behind the relevant disclosure.

Maps distinguishes bundled coverage, installed public packages, and private datasets. An empty inventory offers Add a map. Once a package or dataset is present, + Add sits beside the Maps heading. Download public packages opens laptop pairing directly from Maps. Back returns to the page that opened pairing. Pairing emphasizes Scan QR code, with manual entry in a disclosure. Each installed entry has an explicit visibility switch and a detail page with coverage, metadata, and removal. Integrity errors disable unsafe actions. Removal and unreadable-storage reset require confirmation. Notes and hikes remain intact.

The connected laptop shows the eligible count and combined sizes above Download all. Current packages and updates awaiting trust are counted separately. During transfer, the current state, position, total byte progress and cancellation control replace the download action. Individual states remain visible with sizes and expandable snapshot details. Connection controls follow the list.

Stock builds bundle only the world/regional basemaps. New York and every other state catalog are added explicitly. Explore opens on a broad basemap overview, and an empty install offers Add a map in Explore and Search. Bundled coverage reflects the basemap instead of a New York starter region. Custom private builds retain their explicit overlay configuration.

Add a map supports Files, laptop packages, and GeoJSON. GeoJSON is validated before review, without being installed. Import persists the reviewed draft; cancellation leaves storage untouched, and failed writes can be retried. Laptop pairing offers discovery and QR scanning with expandable manual entry. Full signing fingerprints and trust consequences remain available before approval, and saved keys can be revoked offline. Transfer cancellation and verification protections remain intact.

## Components and accessibility

Serif headings, quiet surfaces, 17-point control corners, 23-point cards, and 30-point sheets establish the hierarchy. Controls retain 52-point targets, native text scaling, focus outlines, accessible names, and explicit selection. Light, dark, and high-contrast appearances share semantic colors; default native text follows the active palette.

Unknown metrics display an em dash with an accessible “Unknown” label. Place access warnings and navigation restrictions remain at the decision point. Recorded paths are solid and planned paths dashed. Preview downsampling preserves pause gaps and uses durable coordinates. The live GPS position and last recorded position remain distinct. Native attribution is positioned outside the preview card.

System sheets support Back, screen-reader escape, scrolling, and keyboard avoidance. Native device checks remain necessary for VoiceOver, Dynamic Type, locked-screen recording, physical map rendering, outdoor visibility, and performance.

## Validation and provenance

`pnpm test:design:browser` checks all four tabs, Settings, component states, 200% text, bottom navigation, retained queries, and accessibility at 320, 390, and 1024 pixels in all three appearances. It generates screenshots and a report under ignored `dist/design-qa/`. The browser fixture uses synthetic geography and cannot record hikes or install native packages.

Native workflow regressions cover map retention, package visibility and coverage, import review/persistence/failure, and recording review/return/save retry. Separate connected and offline map checks exercise real bundled archives and exact installed place coordinates. Release contracts retain recorder, source, privacy, and diagnostic requirements despite shorter visible labels.

The checked-in screenshots show the synthetic browser build in [Explore](app-explore-mobile-current.png), [Search](app-search-mobile-current.png), [Track](app-track-mobile-current.png), [Saved](app-saved-mobile-current.png) and [Settings](app-settings-mobile-current.png). Browser bookmarks last until reload. The iOS app stores an optional bookmark flag in its existing private journal. Existing snapshots remain readable. Geographic sources, map fonts, native libraries and attribution retain their existing licenses.
