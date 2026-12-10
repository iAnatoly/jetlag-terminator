import { Compass } from 'lucide-react';
import {
  findSeoRoute,
  getRouteHref,
  SEO_FAQS,
  SEO_ROUTES,
} from '../data/seoRoutes';

interface RouteFooterProps {
  activeSlug: string;
  onSelectRoutePreset: (slug: string, presetId: string) => void;
}

export function RouteFooter({ activeSlug, onSelectRoutePreset }: RouteFooterProps) {
  const activeRoute = findSeoRoute(activeSlug);
  const isProd = import.meta.env.PROD;

  return (
    <footer className="seo-footer panel panel-tight" aria-label="Route guides and circadian FAQ">
      <div className="seo-footer-top">
        <div>
          <div className="section-kicker" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <Compass size={13} aria-hidden="true" />
            Popular Circadian Route Guides
          </div>
          <p className="seo-footer-intro">{activeRoute.seoIntro}</p>
        </div>
      </div>

      <nav className="seo-route-links" aria-label="Popular route jet lag guides">
        {SEO_ROUTES.map((route) => {
          const href = getRouteHref(route.slug, isProd);
          const isCurrent = route.slug === activeSlug;
          return (
            <a
              key={route.slug || 'home'}
              href={href}
              className={`seo-route-link ${isCurrent ? 'active' : ''}`}
              aria-current={isCurrent ? 'page' : undefined}
              onClick={(e) => {
                // Allow Ctrl/Cmd-click to open in new tab; otherwise switch cleanly & update URL
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                onSelectRoutePreset(route.slug, route.presetId);
              }}
            >
              <span className="seo-route-name">{route.navLabel}</span>
              <span className="seo-route-tag mono">{route.navTag}</span>
            </a>
          );
        })}
      </nav>

      <details className="seo-faq-details">
        <summary className="seo-faq-summary">
          Frequently Asked Questions · Circadian Science & Timeshifter Comparison
        </summary>
        <div className="seo-faq-list">
          {SEO_FAQS.map((item) => (
            <div key={item.question} className="seo-faq-item">
              <h3>{item.question}</h3>
              <p>{item.answer}</p>
            </div>
          ))}
        </div>
      </details>
    </footer>
  );
}
