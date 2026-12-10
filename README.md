# Jetlag Terminator

**A 100% TypeScript, local-first circadian jet lag mitigation PWA** (works offline once loaded) engineered to go beyond Timeshifter with a 6-modality chronobiology engine, interactive biological phase visualizers, flight number lookup, real-time deviation recalibration, and free RFC 5545 `.ics` calendar export.

**Live Demo:** [https://toly.dev/jt/](https://toly.dev/jt/)

![Jetlag Terminator — CBTmin & Melatonin Onset Trajectory and Light Phase Response Curve](docs/phase-curve-preview.jpg)

---

## Why Jetlag Terminator?

Most commercial jet lag apps lock schedules behind subscriptions, treat schedules as static after departure, and model only light/caffeine/melatonin. **Jetlag Terminator** models the complete set of human circadian zeitgebers locally in your browser with full scientific transparency:

| Capability | Jetlag Terminator | Typical Commercial Apps |
| :--- | :--- | :--- |
| **Zeitgeber Modalities** | **6**: Light PRC, Melatonin (`0.5/1/3 mg`), Caffeine Cutoff, Strategic Naps, Peripheral Meal/Fasting Anchors, Exercise PRC | 3–4 (Light, Sleep, Caffeine, Melatonin) |
| **Antidromic Protection** | Automatically compares advance vs. delay velocity (`~24.2h` human intrinsic τ) and routes `+10h/+11h` eastward flights via faster westward delay | Often hidden or opaque |
| **Short-Trip Mode** | Auto-detects ≤60h round trips across 4+ zones and switches to **Stay on Home Time** light shielding | Partial / manual |
| **Real-Time Recalibration** | Log missed light, unexpected bright light, or shifted sleep on any day to re-simulate every downstream day | Static once generated |
| **Flight Number Lookup** | Instant offline schedule directory + optional live AeroDataBox / AviationStack API integration | Flight search only |
| **Circadian Visualization** | Interactive SVG `CBTmin` & `DLMO` migration curves + Khalsa et al. Light PRC diagram | Timeline list only |
| **Privacy & Calendar Export** | 100% client-side, zero account/tracking, free RFC 5545 `.ics` export | Account + paywall |

---

## Architecture Overview

```mermaid
flowchart LR
  subgraph Inputs["User Inputs (Local Only)"]
    A["Trip Itinerary\n(Presets · Multi-Leg · Flight # Lookup)"]
    B["Chronotype & Preferences\n(Bed/Wake · 6 Modalities)"]
    C["Real-World Deviations\n(Missed Light · Antidromic Exposure)"]
  end

  subgraph Engine["Pure TypeScript Circadian Engine (src/engine/)"]
    TZ["timezone.ts\nZero-dep IANA Intl\nDST-Monotonic Math"]
    DIR["analyzeDirection()\nAdvance vs Delay vs\nStay-on-Home Solver"]
    SIM["generateProtocol()\nPhase-Explicit Days +\nMonotonic UTC Cycles"]
    ICS["icsExport.ts\nRFC 5545 75-Octet\nUTF-8 Line Folding"]
  end

  subgraph Presentation["Circadian-Adaptive React UI (src/components/)"]
    UI["Timeline · 24h Rhythm Band\nPhase Curve SVG · Light PRC SVG\nTrip & Profile · Science Brief"]
    ATMO["4 Biological Atmospheres\nSolar · Amber · Dusk Shield · Night"]
    SSR["Build-Time SSR Pre-Renderer\n(src/entry-server.tsx +\nscripts/prerender.ts)"]
  end

  A --> SIM
  B --> DIR
  B --> SIM
  C --> SIM
  TZ --> DIR
  TZ --> SIM
  DIR --> SIM
  SIM --> UI
  SIM --> ICS
  SIM --> ATMO
  UI --> SSR
```

### Repository Structure

```text
├── index.html                   # App shell with non-blocking fonts & SSR outlet markers
├── vite.config.ts               # Pure TypeScript Vite + Vitest config (subpath-aware)
├── tsconfig.json                # Strict TS (noUncheckedIndexedAccess, noUnusedLocals)
├── scripts/
│   └── prerender.ts             # Build-time static SSR generator + sitemap emitter
├── public/
│   ├── favicon.svg              # Vector sun-crescent app icon
│   ├── manifest.webmanifest     # PWA manifest scoped to /jt/
│   └── og-image.jpg             # 1200×630 social preview card
├── docs/
│   └── phase-curve-preview.jpg  # README illustration (metadata-scrubbed)
└── src/
    ├── main.tsx                 # Client bootstrap wrapped in ErrorBoundary
    ├── entry-server.tsx         # SSR renderToString entry for static route generation
    ├── App.tsx                  # State orchestration, live atmosphere, route sync
    ├── data/
    │   ├── airports.ts          # 59 global hubs (IANA zones) + preset routes
    │   ├── flights.ts           # Curated schedule directory + IATA/ICAO normalizer
    │   └── seoRoutes.ts         # Canonical route definitions, OG tags, JSON-LD schemas
    ├── engine/
    │   ├── types.ts             # Strict domain types
    │   ├── timezone.ts          # Zero-dep IANA Intl utilities & DST gap monotonicity
    │   ├── circadian.ts         # Chronobiology model, cue generator, live state ranker
    │   ├── flightLookup.ts      # Offline directory + optional AeroDataBox/AviationStack
    │   ├── icsExport.ts         # RFC 5545 calendar generator with UTF-8 byte folding
    │   └── circadian.test.ts    # Vitest regression suite (21 tests)
    ├── storage/
    │   └── persistence.ts       # Strict runtime sanitizer & localStorage persistence
    ├── styles/
    │   ├── theme.css            # 4 circadian-adaptive CSS custom property themes
    │   └── app.css              # Responsive layout, 24h rhythm rail, modal & footer
    └── components/
        ├── Header.tsx           # Brand, navigation tabs, manual/auto atmosphere switcher
        ├── NowCard.tsx          # Active biological cue hero, alignment metrics, actions
        ├── TimelineView.tsx     # Day strip, 24h visual band, dual-clock cue cards
        ├── PhaseVisualizer.tsx  # Interactive SVG CBTmin/DLMO & Khalsa Light PRC charts
        ├── TripPlanner.tsx      # Presets, flight # lookup + autocomplete, chronotype panel
        ├── RecalibrateModal.tsx # Accessible Escape/focus-managed deviation logger
        ├── ScienceView.tsx      # Personalized chronobiology model brief
        ├── RouteFooter.tsx      # Internal route guides & expandable FAQ
        ├── ErrorBoundary.tsx    # Graceful recovery UI with state reset
        └── cueMeta.tsx          # Category icons, colors, and adaptive/dual time formatters
```

---

## Key Design & Engineering Decisions

### 1. 100% TypeScript-Only Codebase
Every source file, test file, build script, and Vite/Vitest config is written in strict TypeScript (`.ts` / `.tsx`) with `"strict": true`, `"noUncheckedIndexedAccess": true`, and `"noUnusedLocals": true`. Zero `.js`, `.cjs`, or `.mjs` files exist in the repository.

### 2. Chronobiology Engine & Continuous Monotonic UTC Cycles
Naive jet lag calculators project daily schedules onto local wall-clock hours (`0..24`), which causes severe edge-case failures:
- **24-hour wrap-around discontinuities** when biological bedtime crosses noon on large shifts (producing 46-hour sleep gaps or duplicate overlapping sleep blocks).
- **Skipped arrival days** on westbound same-day arrivals (e.g., `ZRH → SFO` on `LX 38`) or trans-Pacific date-line crossings (`SFO → NRT` on `NH 7`).

**Jetlag Terminator** solves both by:
1. Building explicit calendar-phase day specifications (`buildDaySpecs`) across **Pre-Shift → Departure → Arrival/Destination → Return Recovery** so arrival days and long round-trip return legs are never dropped.
2. Stepping each biological wake-sleep cycle monotonically in UTC epoch milliseconds (`cycleCbtMinMs`), deriving `wakeMs`, `nextSleepStartMs`, light, melatonin, caffeine, naps, meal anchors, and exercise windows directly from that continuous timeline.
3. Modeling real physiological parameters:
   - **Baseline Markers (Burgess & Eastman):** `DLMO ≈ bed − 2.0h + chronotypeOffset`, `CBTmin ≈ wake − 2.5h + chronotypeOffset`, preserving the exact individual `DLMO → CBTmin` phase angle across short and long sleepers.
   - **Asymmetric Shift Velocity:** Human intrinsic period `τ ≈ 24.2h` makes phase delays (~`1.75–2.1h/day`) significantly faster than phase advances (~`1.15–1.55h/day`). The direction solver evaluates both paths and automatically prevents eastward antidromic traps (such as `JFK → DEL`, `+10.5h` East → routed via faster `−13.5h` Delay).
   - **6 Coordinated Zeitgebers:**
     - **Light PRC (Khalsa et al.):** Bright light (`2,500–10,000 lux`) immediately post-`CBTmin` for advances or pre-`CBTmin` for delays, always paired with an opposing low-lux avoidance shield (`<50 lux`).
     - **Melatonin (Burgess et al.):** Defaults to physiological `0.5 mg` chronobiotic dosing (`2h` pre-bed for advances, `45m` pre-bed sleep anchor for delays) with `1 mg` and `3 mg` options.
     - **Caffeine:** Delayed `+60m` post-wake to respect the cortisol awakening response, with an enforceable `8h` pre-sleep adenosine clearance cutoff.
     - **Strategic Naps:** Capped at `20–25m` during the mid-day trough and blocked inside the evening wake-maintenance zone.
     - **Peripheral Meal Clocks (Fuller et al.):** `10–14h` overnight/in-flight fasting bounded strictly to next morning's anchor, plus arrival-aware post-landing meal timing (never scheduled in-flight before landing or right at bedtime).
     - **Exercise PRC (Youngstedt et al.):** Morning aerobic windows for phase advance; evening movement finished ≥`3.5h` before sleep for phase delay.

### 3. Zero-Dependency DST-Safe IANA Timezone Engine
Rather than bundling heavy timezone databases (`moment-timezone` / `luxon`), [src/engine/timezone.ts](src/engine/timezone.ts) relies directly on the browser's built-in `Intl.DateTimeFormat` IANA database:
- Strict calendar/leap-year validation (`isValidLocalIso`) rejects impossible wall-clock dates before parsing.
- Two-pass UTC offset resolution detects **DST spring-forward nonexistent wall-clock gaps** (e.g. `02:30` on spring-forward Sunday) and resolves forward monotonically so `endMs >= startMs` always holds.
- Per-day DST offsets and exact `[midnight_d, midnight_{d+1}]` day spans handle 23-hour and 25-hour DST days accurately.

### 4. Circadian-Adaptive Visual System
A jet lag app used during an evening Avoid-Light window should not blast the traveler's melanopsin receptors with stark white glare. [src/styles/theme.css](src/styles/theme.css) defines four semantic atmospheres via `data-atmosphere` CSS custom properties that smoothly transition (`650ms ease`) with your active physiological cue:
- **`solar`**: Luminous warm sunlit linen (`#faf6ed`) during bright-light seeking.
- **`amber`**: Calm warm charcoal & golden hour (`#161412`) during neutral transition periods.
- **`dusk`**: Low-melanopic obsidian-plum with warm cream typography (`#120e16`) during Avoid-Light and Melatonin windows.
- **`night`**: Deep tranquil midnight slate (`#090d16`) during Core Sleep windows.

### 5. Flight Number Lookup & Live API Integration
- **Instant Offline Directory:** [src/data/flights.ts](src/data/flights.ts) includes curated schedules for `SFO ↔ ZRH`, `SFO ↔ NYC (JFK/EWR)`, and major global long-haul hubs with keyboard-accessible autocomplete and IATA/ICAO normalization (`lx0039` → `LX 39`, `swr39` → `SWR 39`).
- **Optional Live API:** [src/engine/flightLookup.ts](src/engine/flightLookup.ts) supports user-supplied **AeroDataBox (RapidAPI)** or **AviationStack** keys for worldwide schedules, with `AbortController` + per-leg monotonic sequence guards to eliminate race conditions, clean HTTP `204` / HTTP `200` error-body handling, and automatic airport timezone capture for unlisted IATA codes.

### 6. Privacy, Security & Data Resilience
- **100% Local-First & Zero Third-Party Requests by Default:** All fonts (`Instrument Serif`, `Inter`, `JetBrains Mono`) are self-hosted via `@fontsource/*` with zero external CDN/Google Fonts requests, zero analytics, zero cookies, and zero backend storage of travel itineraries or health schedules. External network requests occur **only** if you explicitly configure and invoke a live flight API lookup.
- **Memory-Only API Key Isolation:** Optional flight API keys are kept strictly in React component memory—never written to `localStorage` or `sessionStorage`, cleared automatically on page reload or tab close, transmitted with `cache: 'no-store'`, `credentials: 'omit'`, and `referrerPolicy: 'no-referrer'`, and redacted from error messages.
- **Defensive Persistence & Error Boundary:** [src/storage/persistence.ts](src/storage/persistence.ts) validates and sanitizes every field on load (enum whitelists, safe ASCII identifier checks blocking prototype keys like `__proto__`/`constructor`, finite numeric bounds, array size caps, valid ISO dates), backed by a top-level [ErrorBoundary.tsx](src/components/ErrorBoundary.tsx).
- **RFC 5545 Compliant `.ics` Export:** [src/engine/icsExport.ts](src/engine/icsExport.ts) strips C0 control characters and Unicode line breaks, sanitizes text/UIDs, deduplicates multi-day flight blocks, folds lines strictly at ≤75 UTF-8 octets without splitting multi-byte characters/emoji, and defers `URL.revokeObjectURL` for iOS Safari PWA compatibility.

### 7. Build-Time SSR Pre-Rendering & SEO
Because time-sensitive SPAs normally ship an empty `#root` to crawlers, `npm run build` compiles [src/entry-server.tsx](src/entry-server.tsx) via Vite SSR and executes [scripts/prerender.ts](scripts/prerender.ts) natively on Node to generate full pre-rendered static HTML pages for the root app and high-intent route landing pages (`/jt/sfo-to-zurich/`, `/jt/zurich-to-sfo/`, `/jt/sfo-to-nyc/`, `/jt/nyc-to-sfo/`, `/jt/timeshifter-alternative/`), complete with canonical URLs, Open Graph metadata, `WebApplication` / `FAQPage` / `BreadcrumbList` JSON-LD schemas, and `sitemap.xml`.

---

## Getting Started

### Prerequisites
- **Node.js 22+** (Node 26 recommended; runs TypeScript build scripts natively)
- **npm 10+**

### Local Development

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173/`.

### Typechecking, Tests & Production Build

```bash
npm run typecheck   # Strict tsc --noEmit
npm test            # Run all 21 Vitest unit & regression tests
npm run build       # Client bundle + SSR pre-rendering of all 6 static routes
```

### Deploying Under a Subpath (`/jt/`)

The production build defaults to `base: '/jt/'` in `vite.config.ts`. Serve `dist/` with any static web server (example Nginx server snippet with recommended security headers):

```nginx
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "DENY" always;
add_header Referrer-Policy "no-referrer" always;
add_header Permissions-Policy "geolocation=(), microphone=(), camera=()" always;
add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://aerodatabox.p.rapidapi.com https://api.aviationstack.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'" always;

location = /jt {
    return 301 /jt/;
}

location = /jt/manifest.webmanifest {
    root /var/www/example.com;
    default_type application/manifest+json;
}

location /jt/ {
    root /var/www/example.com;
    index index.html;
    expires -1;
    try_files $uri $uri/ /jt/index.html;
}

location /jt/assets/ {
    root /var/www/example.com;
    expires 30d;
}
```

---

## Disclaimer

Jetlag Terminator is an educational chronobiology planning tool based on published circadian rhythm research. It is not medical advice. Consult a healthcare professional before using melatonin or modifying sleep/fasting schedules if you have a medical condition, take prescription medications, or are pregnant.

## License

[MIT](LICENSE)
