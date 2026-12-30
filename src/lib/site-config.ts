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
  ogImage: '/opengraph-image',

  // Canonical JSON-LD SiteNavigationElement entries
  navigation: [
    { name: 'Home', url: 'https://kagemi.site/home', description: 'Trending picks across anime, cinema, manga, and shorts' },
    { name: 'Explore', url: 'https://kagemi.site/explore', description: 'Unified discovery and search across every realm' },
    { name: 'Anime', url: 'https://kagemi.site/anime', description: 'Seasonal, ongoing, and classic anime series' },
    { name: 'Flixverse', url: 'https://kagemi.site/cinema', description: 'Movies, series, and dramas with multi-language servers' },
    { name: 'Mangvels', url: 'https://kagemi.site/manga', description: 'Read manga, manhwa, manhua, and light novels' },
    { name: 'Shorts', url: 'https://kagemi.site/shorts', description: 'Vertical short dramas and quick episodes' },
    { name: 'Schedule', url: 'https://kagemi.site/schedule', description: 'Weekly airing calendar and episode countdowns' },
    { name: 'Otakuverse', url: 'https://kagemi.site/social', description: 'Community posts, clans, news, and discussions' },
    { name: 'KagePlay', url: 'https://kagemi.site/kageplay', description: 'Interactive 3D island walkthrough experience' },
  ],

  locales: ['en_US', 'ja_JP', 'hi_IN', 'bn_BD', 'id_ID', 'ko_KR', 'zh_CN'],
};
