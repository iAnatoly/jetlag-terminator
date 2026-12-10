import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

interface SsrModule {
  SEO_ROUTES: Array<{ slug: string }>;
  getCanonicalUrl: (slug: string) => string;
  renderRoutePage: (
    slug: string,
    fixedNowMs: number,
  ) => { appHtml: string; headTags: string; canonicalUrl: string };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const rootDir = resolve(process.cwd());
const distDir = join(rootDir, 'dist');
const ssrDir = join(rootDir, '.ssr-temp');
const ssrEntryPath = join(ssrDir, 'entry-server.js');

const template = readFileSync(join(distDir, 'index.html'), 'utf-8');
const ssrMod = (await import(pathToFileURL(ssrEntryPath).href)) as SsrModule;

const nowMs = Date.now();
const lastmod = new Date(nowMs).toISOString().slice(0, 10);
const seoHeadRegex = /<!--SEO_HEAD_START-->[\s\S]*?<!--SEO_HEAD_END-->/;

if (!seoHeadRegex.test(template)) {
  throw new Error('Missing SEO_HEAD_START/END markers in dist/index.html');
}
if (!template.includes('<!--SSR_OUTLET-->')) {
  throw new Error('Missing <!--SSR_OUTLET--> marker in dist/index.html');
}

const sitemapUrls: Array<{ loc: string; priority: string }> = [];

for (const route of ssrMod.SEO_ROUTES) {
  if (route.slug && !/^[a-z0-9-]+$/i.test(route.slug)) {
    throw new Error(`Unsafe route slug: "${route.slug}"`);
  }

  const targetDir = route.slug ? resolve(distDir, route.slug) : distDir;
  if (targetDir !== distDir && !targetDir.startsWith(`${distDir}${sep}`)) {
    throw new Error(`Refusing to write outside dist/: "${targetDir}"`);
  }

  const { appHtml, headTags, canonicalUrl } = ssrMod.renderRoutePage(route.slug, nowMs);

  // Use callback replacers so "$" patterns inside headTags or appHtml are never interpreted specially
  const html = template
    .replace(seoHeadRegex, () => headTags)
    .replace('<!--SSR_OUTLET-->', () => appHtml);

  mkdirSync(targetDir, { recursive: true });
  writeFileSync(join(targetDir, 'index.html'), html, 'utf-8');

  sitemapUrls.push({
    loc: canonicalUrl,
    priority: route.slug === '' ? '1.0' : '0.9',
  });

  console.log(`Pre-rendered ${canonicalUrl} -> ${join(targetDir, 'index.html')}`);
}

const sitemapXml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...sitemapUrls.map(
    (u) =>
      `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`,
  ),
  '</urlset>',
  '',
].join('\n');

writeFileSync(join(distDir, 'sitemap.xml'), sitemapXml, 'utf-8');
console.log(`Generated sitemap with ${sitemapUrls.length} URLs -> ${join(distDir, 'sitemap.xml')}`);

// Clean up transient SSR bundle
rmSync(ssrDir, { recursive: true, force: true });
