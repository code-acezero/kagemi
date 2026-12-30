import { Suspense } from "react";
import { Metadata, Viewport } from "next";
import PageTransition from "@/components/Transitions/PageTransition";
import "./globals.css";
import Navigation from "@/components/Layout/Navigation";
import IosScrollGlide from "@/components/Layout/IosScrollGlide";
import { AuthProvider } from '@/context/AuthContext';
import { SettingsProvider } from "@/hooks/useSettings";
import CustomLoader from "@/components/UIx/CustomLoader"; 
import NavigationLoader from "@/components/UIx/NavigationLoader"; 
import { createClient } from "@supabase/supabase-js"; 
import { SITE_CONFIG } from '@/lib/site-config'; 
import WelcomeModal from "@/components/UIx/WelcomeModal";
import { UserDataProvider } from '@/context/UserDataContext';
import AlphaWidget from '@/components/AI/AlphaWidget';
import GuildBoardPopupRenderer from '@/components/UIx/GuildBoardPopupRenderer';
import AnalyticsTracker from '@/components/Analytics/AnalyticsTracker';
import AdScriptInjector from '@/components/Ads/AdScriptInjector';
import PWAInstaller from '@/components/PWA/PWAInstaller';
import ChunkErrorRecovery from '@/components/Utils/ChunkErrorRecovery';
import { ATELIER_GLOBAL_DEFS_SVG, ATELIER_GLOBAL_CSS } from '@/lib/atelierFrames';
import '@/kagemi-frames/frames.css';
import FrameDefs from '@/kagemi-frames/components/FrameDefs';

// Import fonts from your library (Optimized: These are just variable definitions now)
import { 
  poppins, fredoka, nunito, lemonMilk, gradvis, above, minomu 
} from '@/lib/fonts';

export const viewport: Viewport = {
  themeColor: '#09090b',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

// --- DYNAMIC SEO FETCHING (5-min cache + 1.5s timeout so Supabase never blocks SSR on Vercel) ---
let cachedSiteConfig: { data: Record<string, string>; expiry: number } | null = null;

export async function generateMetadata(): Promise<Metadata> {
  const config: Record<string, string> = {
    site_name: SITE_CONFIG.name,
    seo_title: SITE_CONFIG.title,
    seo_desc: SITE_CONFIG.description,
    seo_keywords: SITE_CONFIG.keywords
  };

  try {
    if (cachedSiteConfig && Date.now() < cachedSiteConfig.expiry) {
      Object.assign(config, cachedSiteConfig.data);
    } else if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      try {
        const supabase = createClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL,
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
          {
            global: {
              fetch: (input, init) => fetch(input, { ...init, signal: controller.signal }),
            },
          }
        );
        const { data, error } = await supabase.from('site_config').select('key, value');
        if (data && !error) {
          const loaded: Record<string, string> = {};
          data.forEach((item: any) => {
            if (item.value?.trim()) {
              config[item.key] = item.value;
              loaded[item.key] = item.value;
            }
          });
          cachedSiteConfig = { data: loaded, expiry: Date.now() + 5 * 60 * 1000 };
        } else {
          // Negative-cache failures briefly so cold lambdas don't retry every request
          cachedSiteConfig = { data: {}, expiry: Date.now() + 60 * 1000 };
        }
      } finally {
        clearTimeout(timer);
      }
    }
  } catch {
    cachedSiteConfig = { data: {}, expiry: Date.now() + 60 * 1000 };
  }

  const resolvedSiteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : '') ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '') ||
    'https://kagemigo.vercel.app'
  ).replace(/\/+$/, '');
  const resolvedOgImage = `${resolvedSiteUrl}${SITE_CONFIG.ogImage}`;

  return {
    metadataBase: new URL(resolvedSiteUrl),
    title: {
      default: config.seo_title,
      template: `%s, ${config.site_name}`
    },
    description: config.seo_desc,
    applicationName: config.site_name,
    authors: [{ name: "Kagemi", url: "https://kagemi.site" }],
    generator: "Next.js",
    keywords: config.seo_keywords.split(',').map(k => k.trim()),
    referrer: "origin-when-cross-origin",
    creator: "Kagemi Team",
    publisher: "Kagemi",
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        'max-video-preview': -1,
        'max-image-preview': 'large',
        'max-snippet': -1,
      },
    },
    openGraph: {
      type: "website",
      locale: "en_US",
      alternateLocale: SITE_CONFIG.locales,
      url: resolvedSiteUrl,
      siteName: config.site_name,
      title: config.seo_title,
      description: config.seo_desc,
      images: [
        {
          url: resolvedOgImage,
          width: 1200,
          height: 630,
          type: resolvedOgImage.endsWith('.png') ? 'image/png' : 'image/jpeg',
          alt: config.site_name,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: config.seo_title,
      description: config.seo_desc,
      images: [resolvedOgImage],
      creator: "@KagemiAnime",
    },
    icons: {
      icon: "/icon.svg",
      shortcut: "/favicon-16x16.png",
      apple: "/apple-touch-icon.png",
    },
    manifest: "/manifest.json",
    appleWebApp: {
      capable: true,
      statusBarStyle: "black-translucent",
      title: config.site_name,
    },
  };
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // 1. Combine all font variable definitions
  // Since we set preload: false in fonts.ts, this barely adds any size to the initial load
  const fontVariables = [
    poppins.variable,
    fredoka.variable,
    nunito.variable,
    lemonMilk.variable,
    gradvis.variable,
    above.variable,
    minomu.variable
  ].join(' ');

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "name": SITE_CONFIG.name,
        "url": "https://kagemi.site",
        "potentialAction": {
          "@type": "SearchAction",
          "target": "https://kagemi.site/explore?q={search_term_string}",
          "query-input": "required name=search_term_string"
        },
        "description": SITE_CONFIG.description
      },
      {
        "@type": "Organization",
        "name": "Kagemi",
        "url": "https://kagemi.site",
        "logo": "https://kagemi.site/icon.svg",
        "sameAs": [
          "https://twitter.com/kagemianime",
          "https://discord.gg/kagemi"
        ]
      },
      {
        "@type": "SiteNavigationElement",
        "name": "Guild Navigation",
        "hasPart": SITE_CONFIG.navigation.map(nav => ({
            "@type": "WebPage",
            "name": nav.name,
            "url": nav.url,
            ...(nav.description && { "description": nav.description })
        }))
      }
    ]
  };

  return (
    <html lang="en" className={`dark ${fontVariables}`} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  // 1. Service worker cache cleanup
                  if ('caches' in window) {
                    caches.keys().then(function(keys) {
                      keys.forEach(function(k) {
                        if (k.indexOf('v6') === -1) {
                          caches.delete(k);
                        }
                      });
                    });
                  }
                  // 2. Global Unified Theme Pre-Hydration
                  var themeId = localStorage.getItem('shadow_color_palette') || 'sky-purple-violet';
                  var themeMode = localStorage.getItem('shadow_theme_mode') || 'dark';
                  var root = document.documentElement;
                  if (themeMode === 'light') {
                    root.classList.remove('dark');
                    root.classList.add('light');
                  } else {
                    root.classList.remove('light');
                    root.classList.add('dark');
                  }
                  // Apply default Pure Monochrome tokens immediately
                  if (themeId === 'sky-purple-violet') {
                    if (themeMode === 'light') {
                      root.style.setProperty('--bg-surface', '#fafafa');
                      root.style.setProperty('--card-surface', '#ffffff');
                      root.style.setProperty('--elevated-surface', '#f4f4f5');
                      root.style.setProperty('--border-highlight', '#e4e4e7');
                      root.style.setProperty('--primary-accent', '#09090b');
                      root.style.setProperty('--secondary-accent', '#3f3f46');
                      root.style.setProperty('--primary-color', '#09090b');
                      root.style.setProperty('--primary-500', '#27272a');
                      root.style.setProperty('--primary-600', '#09090b');
                    } else {
                      root.style.setProperty('--bg-surface', '#09090b');
                      root.style.setProperty('--card-surface', '#121215');
                      root.style.setProperty('--elevated-surface', '#1e1e22');
                      root.style.setProperty('--border-highlight', '#2c2c32');
                      root.style.setProperty('--primary-accent', '#ffffff');
                      root.style.setProperty('--secondary-accent', '#d4d4d8');
                      root.style.setProperty('--primary-color', '#ffffff');
                      root.style.setProperty('--primary-500', '#e4e4e7');
                      root.style.setProperty('--primary-600', '#ffffff');
                    }
                  }
                } catch(e) {}
              })();
            `,
          }}
        />
              <style id="atelier-global-styles" dangerouslySetInnerHTML={{ __html: ATELIER_GLOBAL_CSS }} />
      </head>
      <body className="font-sans bg-background text-foreground antialiased" suppressHydrationWarning>
        {/* Kagemi SVG Frame Defs (169 frames) */}
        <FrameDefs />

        {/* Global Frame Symbols & Defs */}
        <div id="atelier-global-defs" aria-hidden="true" className="contents" dangerouslySetInnerHTML={{ __html: ATELIER_GLOBAL_DEFS_SVG }} />
        
        {/* JSON-LD Script */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />

        
        {/* PWA Service Worker & Install Prompt */}
        <PWAInstaller />

        {/* Automatic ChunkLoadError Self-Healing */}
        <ChunkErrorRecovery />

        {/* Global Navigation Loader */}
        <Suspense fallback={null}>
          <NavigationLoader />
        </Suspense>

        {/* Global Loading Overlay */}
        <CustomLoader />

        {/* The Gatekeeper: Ensures Audio Autoplay via Interaction */}
        <WelcomeModal />

        {/* AuthProvider must wrap SettingsProvider so settings can access user ID */}
        <AuthProvider>
          <UserDataProvider>
            <SettingsProvider>
              <AnalyticsTracker />
              <AdScriptInjector />

              <main className="min-h-screen relative overflow-clip w-full">
                <PageTransition>
                  {children}
                </PageTransition>
              </main>

              <IosScrollGlide />
              <Navigation />
              <AlphaWidget />
              <GuildBoardPopupRenderer />
            </SettingsProvider>
          </UserDataProvider>
        </AuthProvider>
      </body>
    </html>
  );
}