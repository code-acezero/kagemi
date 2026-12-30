export const SITE_CONFIG = {
  name: 'Kagemi',
  title: 'Kagemi — Every Story, One Home',
  description:
    'Stream anime, donghua, Hindi dubs, movies, series, and shorts, and read manga & novels on Kagemi — fast, unified, and clean across every device.',
  keywords: [
    'Kagemi',
    'anime streaming',
    'watch anime',
    'donghua',
    'Hindi dubbed anime',
    'movies and series',
    'drama streaming',
    'manga reader',
    'short dramas',
    'anime schedule',
    'KagePlay',
  ].join(', '),
  ogImage: '/og-image.jpg',

  // Canonical JSON-LD SiteNavigationElement entries
  navigation: [
    { name: 'Home', url: 'https://kagemigo.vercel.app/home', description: 'Trending picks across anime, cinema, manga, and shorts' },
    { name: 'Explore', url: 'https://kagemigo.vercel.app/explore', description: 'Unified discovery and search across every realm' },
    { name: 'Anime', url: 'https://kagemigo.vercel.app/anime', description: 'Seasonal, ongoing, and classic anime series' },
    { name: 'Flixverse', url: 'https://kagemigo.vercel.app/cinema', description: 'Movies, series, and dramas with multi-language servers' },
    { name: 'Mangvels', url: 'https://kagemigo.vercel.app/manga', description: 'Read manga, manhwa, manhua, and light novels' },
    { name: 'Shorts', url: 'https://kagemigo.vercel.app/shorts', description: 'Vertical short dramas and quick episodes' },
    { name: 'Schedule', url: 'https://kagemigo.vercel.app/schedule', description: 'Weekly airing calendar and episode countdowns' },
    { name: 'Otakuverse', url: 'https://kagemigo.vercel.app/social', description: 'Community posts, clans, news, and discussions' },
    { name: 'KagePlay', url: 'https://kagemigo.vercel.app/kageplay', description: 'Interactive 3D island walkthrough experience' },
  ],

  locales: ['en_US', 'ja_JP', 'hi_IN', 'bn_BD', 'id_ID', 'ko_KR', 'zh_CN'],
};
