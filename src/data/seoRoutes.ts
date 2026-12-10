import type { ActiveTab } from '../components/Header';

export const SITE_ORIGIN = 'https://toly.dev';
export const BASE_PATH = '/jt';

export interface SeoFaqItem {
  question: string;
  answer: string;
}

export interface SeoRouteDefinition {
  /** Empty string for root /jt/, or slug like "sfo-to-zurich" */
  slug: string;
  /** Preset ID from PRESET_TRIPS to pre-load */
  presetId: string;
  /** Default tab when landing on this route */
  defaultTab: ActiveTab;
  /** Short link label for internal footer navigation */
  navLabel: string;
  /** Short route summary badge */
  navTag: string;
  title: string;
  description: string;
  keywords: string;
  /** Route-specific headline override or intro blurb for crawlers & visitors */
  seoIntro: string;
}

export const SEO_FAQS: SeoFaqItem[] = [
  {
    question: 'How is Jetlag Terminator better than Timeshifter?',
    answer:
      'Jetlag Terminator is 100% free with no subscription or account required, runs locally in your browser with zero external API keys, and models 6 circadian zeitgebers (bright light PRC, low-dose 0.5 mg melatonin, caffeine adenosine cutoffs, strategic power naps, peripheral meal/fasting anchors, and exercise PRC windows). It also includes great-circle distance + jet-stream ETA estimation, interactive CBTmin/DLMO curves, real-time deviation recalibration, and free .ics calendar export.',
  },
  {
    question: 'Should I take 0.5 mg or 3 mg of melatonin for jet lag?',
    answer:
      'Peer-reviewed chronobiology research (Burgess et al.) shows that low physiological doses of 0.5 mg to 1 mg immediate-release melatonin shift circadian phase via MT1/MT2 receptors just as effectively as 3–5 mg while minimizing next-day grogginess. Jetlag Terminator defaults to 0.5 mg and lets you select 1 mg or 3 mg if preferred.',
  },
  {
    question: 'Why does light timing flip at Core Body Temperature Minimum (CBTmin)?',
    answer:
      'According to the human light Phase Response Curve (Khalsa et al.), bright light arriving after your CBTmin shifts your circadian clock earlier (phase advance), while bright light arriving before CBTmin shifts it later (phase delay). Getting bright light on the wrong side of CBTmin causes antidromic shifting in the wrong direction.',
  },
  {
    question: 'Should I shift my sleep clock for a short 48-hour business trip?',
    answer:
      'No. For trips lasting 60 hours or less across 4+ time zones, shifting your circadian clock causes severe jet lag both ways. Jetlag Terminator automatically recommends Stay on Home Time mode, shielding your eyes from light during your home biological evening so you return home without circadian whiplash.',
  },
  {
    question: 'How do I handle jet lag on SFO to Zurich (+9h) vs Zurich to SFO (−9h)?',
    answer:
      'SFO to Zurich (such as SWISS LX 39) is a +9 hour eastward phase advance: start pre-shifting 2 days early with morning bright light right after wake, evening light avoidance, and 0.5 mg melatonin 2 hours before target bedtime. Zurich to SFO (LX 38) is a −9 hour westward phase delay: avoid morning light with sunglasses and seek bright evening light to push your rhythm later at up to ~2 hours/day.',
  },
];

export const SEO_ROUTES: SeoRouteDefinition[] = [
  {
    slug: '',
    presetId: 'sfo-zrh',
    defaultTab: 'timeline',
    navLabel: 'Jetlag Terminator Home',
    navTag: 'Full Circadian Planner',
    title: 'Jetlag Terminator — Free Science-Backed Circadian Jetlag Mitigation App',
    description:
      'Free, local-first circadian jet lag mitigation app better than Timeshifter. Personalized bright light PRC, 0.5 mg melatonin, caffeine, meal fasting, exercise, auto distance ETA flight configurator, live recalibration, and .ics calendar export.',
    keywords:
      'jet lag app, free timeshifter alternative, circadian rhythm calculator, jetlag mitigation, light therapy jet lag, melatonin timing jet lag, CBTmin, DLMO',
    seoIntro:
      'Plan zero-paywall, chronobiology-backed jet lag protocols with great-circle distance ETA calculation, interactive CBTmin & DLMO phase curves, real-time deviation recalibration, and free .ics calendar export.',
  },
  {
    slug: 'sfo-to-zurich',
    presetId: 'sfo-zrh',
    defaultTab: 'timeline',
    navLabel: 'SFO → Zurich (LX 39)',
    navTag: '+9h Eastward Advance',
    title: 'SFO to Zurich Jet Lag Plan (LX 39 · +9h Advance) | Jetlag Terminator',
    description:
      'Beat +9h eastward jet lag flying San Francisco (SFO) to Zurich (ZRH) on SWISS LX 39. Day-by-day bright light, light avoidance, 0.5 mg melatonin, caffeine cutoff, fasting, and sleep schedule with free .ics export.',
    keywords:
      'SFO to Zurich jet lag, LX 39 jet lag plan, San Francisco to Zurich time difference, +9 hour eastward jet lag schedule, Switzerland flight jet lag',
    seoIntro:
      'San Francisco to Zurich (+9h East, SWISS LX 39) is one of the toughest eastward phase advances. Start pre-shifting 2 days before departure with post-CBTmin morning sunlight, strict evening blue-light shielding, and a post-landing meal anchor.',
  },
  {
    slug: 'zurich-to-sfo',
    presetId: 'zrh-sfo',
    defaultTab: 'timeline',
    navLabel: 'Zurich → SFO (LX 38)',
    navTag: '−9h Westward Delay',
    title: 'Zurich to SFO Jet Lag Plan (LX 38 · −9h Delay) | Jetlag Terminator',
    description:
      'Recover fast from −9h westward travel flying Zurich (ZRH) to San Francisco (SFO) on SWISS LX 38. Personalized morning light avoidance, evening bright light delay cues, naps, and free .ics calendar export.',
    keywords:
      'Zurich to SFO jet lag, LX 38 jet lag plan, Zurich to San Francisco flight recovery, westward 9 hour jet lag schedule',
    seoIntro:
      'Flying Zurich to San Francisco (−9h West, SWISS LX 38) aligns with the human ~24.2h intrinsic clock. Shield morning sunlight with sunglasses and leverage evening bright light to delay ~2 hours/day cleanly.',
  },
  {
    slug: 'sfo-to-nyc',
    presetId: 'sfo-nyc',
    defaultTab: 'timeline',
    navLabel: 'SFO → NYC (B6 616)',
    navTag: '+3h Transcon Advance',
    title: 'SFO to NYC Jet Lag Plan (JFK / EWR · +3h Advance) | Jetlag Terminator',
    description:
      'Eliminate East Coast fatigue flying San Francisco (SFO) to New York (JFK / EWR). Exact light, caffeine cutoff, meal anchor, and sleep timing for a smooth +3h transcontinental advance.',
    keywords:
      'SFO to NYC jet lag, San Francisco to New York 3 hour time difference, transcontinental flight sleep schedule, SFO to JFK jet lag',
    seoIntro:
      'Even a +3h transcontinental hop from San Francisco to New York (SFO → JFK/EWR) can wreck early morning meetings. A 1-day pre-shift with morning light and an 8-hour caffeine cutoff lets you land fully aligned.',
  },
  {
    slug: 'nyc-to-sfo',
    presetId: 'nyc-sfo',
    defaultTab: 'timeline',
    navLabel: 'NYC → SFO (B6 115)',
    navTag: '−3h Transcon Delay',
    title: 'NYC to SFO Jet Lag Plan (JFK / EWR · −3h Delay) | Jetlag Terminator',
    description:
      'Stay sharp past 8 PM in California flying New York (JFK / EWR) to San Francisco (SFO). Personalized −3h westward delay schedule with light, caffeine, exercise, and .ics calendar export.',
    keywords:
      'NYC to SFO jet lag, New York to San Francisco time change, JFK to SFO sleep plan, westward 3 hour jet lag',
    seoIntro:
      'Flying New York to San Francisco (−3h West) often causes 4 AM wake-ups in California. Morning light shielding plus late-afternoon outdoor light and evening movement shifts your clock seamlessly in ~2 days.',
  },
  {
    slug: 'timeshifter-alternative',
    presetId: 'sfo-zrh',
    defaultTab: 'science',
    navLabel: 'Free Timeshifter Alternative',
    navTag: '6-Modality Science',
    title: 'Free Timeshifter Alternative — 6-Modality Circadian Engine | Jetlag Terminator',
    description:
      'Looking for a free Timeshifter alternative? Jetlag Terminator adds meal fasting clocks, exercise PRC windows, great-circle distance + jet-stream ETA estimation, interactive CBTmin/DLMO curves, real-time recalibration, and free .ics export.',
    keywords:
      'free timeshifter alternative, better than timeshifter, jet lag app without subscription, open circadian jet lag planner',
    seoIntro:
      'Jetlag Terminator delivers full chronobiology-grade jet lag mitigation with zero paywalls, adding peripheral meal/fasting anchors, exercise PRC timing, live deviation recalibration, and free calendar exports.',
  },
];

export function getCanonicalUrl(slug: string): string {
  return slug ? `${SITE_ORIGIN}${BASE_PATH}/${slug}/` : `${SITE_ORIGIN}${BASE_PATH}/`;
}

export function getRouteHref(slug: string, isProd: boolean): string {
  const prefix = isProd ? BASE_PATH : '';
  return slug ? `${prefix}/${slug}/` : `${prefix || '/'}${prefix ? '/' : ''}`;
}

export function findSeoRoute(slug: string): SeoRouteDefinition {
  const clean = slug.replace(/^\/+|\/+$/g, '').toLowerCase();
  return SEO_ROUTES.find((r) => r.slug === clean) ?? SEO_ROUTES[0]!;
}

/**
 * Detect active SEO route slug from window.location.pathname (works under both / and /jt/).
 */
export function detectRouteSlugFromPathname(pathname: string): string {
  let clean = pathname.replace(/\/+$/, '');
  if (clean === BASE_PATH || clean === '') return '';
  if (clean.startsWith(`${BASE_PATH}/`)) {
    clean = clean.slice(BASE_PATH.length + 1);
  } else if (clean.startsWith('/')) {
    clean = clean.slice(1);
  }
  const matched = SEO_ROUTES.find((r) => r.slug && r.slug === clean.toLowerCase());
  return matched ? matched.slug : '';
}

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function safeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Build complete SEO <head> tags (canonical, robots, OG, Twitter, and JSON-LD schemas)
 * for build-time pre-rendering of each route page.
 */
export function buildSeoHeadTags(route: SeoRouteDefinition): string {
  const canonicalUrl = getCanonicalUrl(route.slug);
  const ogImageUrl = `${SITE_ORIGIN}${BASE_PATH}/og-image.jpg`;
  const titleEsc = escapeHtmlAttr(route.title);
  const descEsc = escapeHtmlAttr(route.description);
  const keywordsEsc = escapeHtmlAttr(route.keywords);
  const canonicalEsc = escapeHtmlAttr(canonicalUrl);
  const ogImageEsc = escapeHtmlAttr(ogImageUrl);

  const webAppJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Jetlag Terminator',
    url: `${SITE_ORIGIN}${BASE_PATH}/`,
    description: route.description,
    applicationCategory: 'HealthApplication',
    operatingSystem: 'Any',
    browserRequirements: 'Requires JavaScript',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    featureList: [
      '6-modality circadian engine (light PRC, melatonin, caffeine, naps, meal fasting, exercise)',
      'Automatic phase advance vs phase delay antidromic protection',
      'Short-trip Stay on Home Time mode',
      'Great-circle distance and jet-stream ETA flight configurator with offline nonstop quick-picks',
      'Dynamic real-time deviation recalibration',
      'Interactive CBTmin and DLMO circadian phase visualizer',
      'Free RFC 5545 .ics calendar export with offline-first privacy',
    ],
  };

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: SEO_FAQS.map((f) => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: f.answer,
      },
    })),
  };

  const breadcrumbItems = [
    {
      '@type': 'ListItem',
      position: 1,
      name: 'Jetlag Terminator',
      item: `${SITE_ORIGIN}${BASE_PATH}/`,
    },
  ];
  if (route.slug) {
    breadcrumbItems.push({
      '@type': 'ListItem',
      position: 2,
      name: route.navLabel,
      item: canonicalUrl,
    });
  }
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: breadcrumbItems,
  };

  return [
    `<title>${titleEsc}</title>`,
    `<meta name="description" content="${descEsc}" />`,
    `<meta name="keywords" content="${keywordsEsc}" />`,
    `<meta name="robots" content="index, follow" />`,
    `<link rel="canonical" href="${canonicalEsc}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Jetlag Terminator" />`,
    `<meta property="og:title" content="${titleEsc}" />`,
    `<meta property="og:description" content="${descEsc}" />`,
    `<meta property="og:url" content="${canonicalEsc}" />`,
    `<meta property="og:image" content="${ogImageEsc}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="Jetlag Terminator — Science-Backed Circadian Jetlag Mitigation" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${titleEsc}" />`,
    `<meta name="twitter:description" content="${descEsc}" />`,
    `<meta name="twitter:image" content="${ogImageEsc}" />`,
    `<script type="application/ld+json">${safeJsonLd(webAppJsonLd)}</script>`,
    `<script type="application/ld+json">${safeJsonLd(faqJsonLd)}</script>`,
    `<script type="application/ld+json">${safeJsonLd(breadcrumbJsonLd)}</script>`,
  ].join('\n    ');
}
