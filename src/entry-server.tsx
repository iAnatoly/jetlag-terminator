import { renderToString } from 'react-dom/server';
import { App } from './App';
import {
  buildSeoHeadTags,
  findSeoRoute,
  getCanonicalUrl,
  SEO_ROUTES,
} from './data/seoRoutes';

export { SEO_ROUTES, getCanonicalUrl };

export function renderRoutePage(slug: string, fixedNowMs: number): {
  appHtml: string;
  headTags: string;
  canonicalUrl: string;
} {
  const route = findSeoRoute(slug);
  const appHtml = renderToString(
    <App initialRouteSlug={route.slug} initialNowMs={fixedNowMs} />,
  );
  const headTags = buildSeoHeadTags(route);
  return {
    appHtml,
    headTags,
    canonicalUrl: getCanonicalUrl(route.slug),
  };
}
