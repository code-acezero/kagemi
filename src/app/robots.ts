import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/seo';

const PRIVATE_DISALLOW = [
  '/api/',
  '/auth',
  '/master',
  '/manager',
  '/admin',
  '/settings',
  '/messages',
  '/library',
  '/profile',
  '/private/',
  '/search?',
  '/explore/search?',
  '/*?*sort=',
  '/*?*filter=',
];

const PUBLIC_ALLOW = [
  '/',
  '/home',
  '/explore',
  '/anime',
  '/cinema',
  '/movies',
  '/drama',
  '/donghua',
  '/hindi',
  '/manga',
  '/novel',
  '/shorts',
  '/schedule',
  '/social',
  '/kageplay',
  '/play/',
  '/stream/',
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: ['Googlebot', 'Bingbot', 'DuckDuckBot', 'Applebot'],
        allow: PUBLIC_ALLOW,
        disallow: PRIVATE_DISALLOW,
      },
      {
        // Throttle abusive bandwidth-draining scrapers from hitting dynamic proxies
        userAgent: [
          'Bytespider',
          'CCBot',
          'AhrefsBot',
          'SemrushBot',
          'MJ12bot',
          'DotBot',
          'PetalBot',
        ],
        disallow: ['/'],
      },
      {
        userAgent: '*',
        allow: PUBLIC_ALLOW,
        disallow: PRIVATE_DISALLOW,
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
