'use client';

import { EMPTY_TASTE, ExploreItem, ExploreTasteProfile } from './exploreEngine';

const EXPLORE_TASTE_KEY = 'kagemi_explore_taste_v1';
const EXPLORE_SAVED_KEY = 'kagemi_explore_saved_v1';
const FLIX_TASTE_KEY = 'kagemi_flix_taste_v1';
const EXPLORE_EVENT = 'kagemi-explore-state-changed';

export function getExploreTasteProfile(): ExploreTasteProfile {
  if (typeof window === 'undefined') return EMPTY_TASTE;
  try {
    const raw = window.localStorage.getItem(EXPLORE_TASTE_KEY);
    const base: ExploreTasteProfile = raw
      ? {
          realms: JSON.parse(raw)?.realms || {},
          genres: JSON.parse(raw)?.genres || {},
          hindiAffinity: Number(JSON.parse(raw)?.hindiAffinity) || 0,
          recentKeys: Array.isArray(JSON.parse(raw)?.recentKeys) ? JSON.parse(raw).recentKeys : [],
          savedKeys: Array.isArray(JSON.parse(raw)?.savedKeys) ? JSON.parse(raw).savedKeys : [],
          updatedAt: Number(JSON.parse(raw)?.updatedAt) || 0,
        }
      : { realms: {}, genres: {}, hindiAffinity: 0, recentKeys: [], savedKeys: [], updatedAt: 0 };

    // Blend existing Flixverse taste signals seamlessly
    const flixRaw = window.localStorage.getItem(FLIX_TASTE_KEY);
    if (flixRaw) {
      const flix = JSON.parse(flixRaw);
      const cats = flix?.categories || {};
      if (cats.movie) base.realms.cinema = Math.max(base.realms.cinema || 0, Math.min(8, Number(cats.movie)));
      if (cats.drama) base.realms.drama = Math.max(base.realms.drama || 0, Math.min(8, Number(cats.drama)));
      if (flix?.hindiAffinity) base.hindiAffinity = Math.max(base.hindiAffinity, Math.min(10, Number(flix.hindiAffinity)));
      if (flix?.updatedAt) base.updatedAt = Math.max(base.updatedAt, Number(flix.updatedAt));
    }

    return base;
  } catch {
    return EMPTY_TASTE;
  }
}

export function recordExploreInteraction(item: ExploreItem): void {
  if (typeof window === 'undefined' || !item?.key) return;
  try {
    const raw = window.localStorage.getItem(EXPLORE_TASTE_KEY);
    const profile: ExploreTasteProfile = raw
      ? JSON.parse(raw)
      : { realms: {}, genres: {}, hindiAffinity: 0, recentKeys: [], savedKeys: [], updatedAt: 0 };

    profile.realms = profile.realms || {};
    profile.genres = profile.genres || {};
    profile.recentKeys = Array.isArray(profile.recentKeys) ? profile.recentKeys : [];
    profile.savedKeys = Array.isArray(profile.savedKeys) ? profile.savedKeys : [];

    profile.realms[item.realm] = Math.min(25, (profile.realms[item.realm] || 0) + 1);
    for (const g of item.genres.slice(0, 4)) {
      const gk = g.toLowerCase();
      profile.genres[gk] = Math.min(20, (profile.genres[gk] || 0) + 1);
    }
    if (item.isHindi) {
      profile.hindiAffinity = Math.min(20, (profile.hindiAffinity || 0) + 1);
    }
    profile.recentKeys = [item.key, ...profile.recentKeys.filter((k) => k !== item.key)].slice(0, 50);
    profile.updatedAt = Date.now();

    window.localStorage.setItem(EXPLORE_TASTE_KEY, JSON.stringify(profile));
    window.dispatchEvent(new CustomEvent(EXPLORE_EVENT));
  } catch {
    // Ignore storage errors in private mode
  }
}

export function getSavedExploreMap(): Record<string, ExploreItem> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(EXPLORE_SAVED_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

const FLIX_WATCHLIST_KEY = 'kagemi_flix_watchlist_v1';
const SHORTS_WATCHLIST_KEY = 'yt_shorts_watchlist';

function syncToRealmWatchlist(item: ExploreItem, saved: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    // Sync Cinema & Drama directly with Flixverse watchlist
    if (item.realm === 'cinema' || item.realm === 'drama') {
      const raw = window.localStorage.getItem(FLIX_WATCHLIST_KEY);
      const map = raw ? JSON.parse(raw) : {};
      if (saved) {
        map[item.id] = {
          id: item.id,
          slug: item.id,
          title: item.title,
          image: item.poster,
          poster: item.poster,
          backdrop: item.backdrop,
          type: item.format === 'MOVIE' ? 'Movie' : (item.badge || 'Drama'),
          category: item.realm === 'drama' ? 'drama' : item.format === 'MOVIE' ? 'movie' : 'series',
          isMovie: item.format === 'MOVIE',
          year: item.year ? String(item.year) : undefined,
          country: item.country,
          isHindi: item.isHindi,
          score: item.score ? String(item.score) : undefined,
        };
      } else {
        delete map[item.id];
      }
      window.localStorage.setItem(FLIX_WATCHLIST_KEY, JSON.stringify(map));
      window.dispatchEvent(new CustomEvent('kagemi-flix-watchlist-changed', { detail: { id: item.id, saved } }));
    }

    // Sync Shorts directly with Shorts watchlist
    if (item.realm === 'shorts') {
      const raw = window.localStorage.getItem(SHORTS_WATCHLIST_KEY);
      const arr: string[] = raw ? JSON.parse(raw) : [];
      const set = new Set(Array.isArray(arr) ? arr : []);
      if (saved) set.add(item.id);
      else set.delete(item.id);
      window.localStorage.setItem(SHORTS_WATCHLIST_KEY, JSON.stringify(Array.from(set)));
    }
  } catch {
    // Ignore storage quota/privacy errors
  }
}

function adjustTasteOnSave(item: ExploreItem, saved: boolean): void {
  if (typeof window === 'undefined' || !item?.key) return;
  try {
    const raw = window.localStorage.getItem(EXPLORE_TASTE_KEY);
    const profile: ExploreTasteProfile = raw
      ? JSON.parse(raw)
      : { realms: {}, genres: {}, hindiAffinity: 0, recentKeys: [], savedKeys: [], updatedAt: 0 };

    profile.realms = profile.realms || {};
    profile.genres = profile.genres || {};
    profile.savedKeys = Array.isArray(profile.savedKeys) ? profile.savedKeys : [];

    const delta = saved ? 2 : -1;
    profile.realms[item.realm] = Math.max(0, Math.min(25, (profile.realms[item.realm] || 0) + delta));
    for (const g of item.genres.slice(0, 4)) {
      const gk = g.toLowerCase();
      profile.genres[gk] = Math.max(0, Math.min(20, (profile.genres[gk] || 0) + delta));
    }
    if (item.isHindi) {
      profile.hindiAffinity = Math.max(0, Math.min(20, (profile.hindiAffinity || 0) + delta));
    }
    profile.savedKeys = saved
      ? [item.key, ...profile.savedKeys.filter((k) => k !== item.key)].slice(0, 120)
      : profile.savedKeys.filter((k) => k !== item.key);
    profile.updatedAt = Date.now();

    window.localStorage.setItem(EXPLORE_TASTE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage errors
  }
}

export type ExploreLibraryStatus =
  | 'watching'
  | 'plan_to_watch'
  | 'completed'
  | 'on_hold'
  | 'dropped';

export interface LibraryStatusOption {
  id: ExploreLibraryStatus;
  label: string;
  icon: 'play' | 'clock' | 'check' | 'minus' | 'close';
}

export function getLibraryStatusOptions(realm: ExploreItem['realm']): LibraryStatusOption[] {
  const isReader = realm === 'manga';
  return [
    { id: 'watching', label: isReader ? 'Reading' : 'Watching', icon: 'play' },
    { id: 'plan_to_watch', label: isReader ? 'Plan to Read' : 'Plan to Watch', icon: 'clock' },
    { id: 'completed', label: 'Completed', icon: 'check' },
    { id: 'on_hold', label: 'On Hold', icon: 'minus' },
    { id: 'dropped', label: 'Dropped', icon: 'close' },
  ];
}

const EXPLORE_STATUS_KEY = 'kagemi_explore_status_v1';

function getStatusMap(): Record<string, ExploreLibraryStatus> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(EXPLORE_STATUS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function getExploreLibraryStatus(key: string): ExploreLibraryStatus | null {
  if (!key || typeof window === 'undefined') return null;
  const map = getStatusMap();
  if (map[key]) return map[key];
  return isExploreSaved(key) ? 'plan_to_watch' : null;
}

export function setExploreLibraryStatus(
  item: ExploreItem,
  status: ExploreLibraryStatus | null
): ExploreLibraryStatus | null {
  if (typeof window === 'undefined' || !item?.key) return null;
  try {
    const savedMap = getSavedExploreMap();
    const statusMap = getStatusMap();
    const wasSaved = Boolean(savedMap[item.key]);

    if (status === null) {
      delete savedMap[item.key];
      delete statusMap[item.key];
    } else {
      savedMap[item.key] = item;
      statusMap[item.key] = status;
    }

    window.localStorage.setItem(EXPLORE_SAVED_KEY, JSON.stringify(savedMap));
    window.localStorage.setItem(EXPLORE_STATUS_KEY, JSON.stringify(statusMap));

    const isNowSaved = status !== null;
    syncToRealmWatchlist(item, isNowSaved);
    if (isNowSaved !== wasSaved) {
      adjustTasteOnSave(item, isNowSaved);
    }
    window.dispatchEvent(
      new CustomEvent(EXPLORE_EVENT, { detail: { key: item.key, saved: isNowSaved, status } })
    );
    return status;
  } catch {
    return null;
  }
}

export function isExploreSaved(key: string): boolean {
  if (!key || typeof window === 'undefined') return false;
  return Boolean(getSavedExploreMap()[key]);
}

export function toggleExploreSaved(item: ExploreItem): boolean {
  const current = getExploreLibraryStatus(item.key);
  const next = setExploreLibraryStatus(item, current ? null : 'plan_to_watch');
  return next !== null;
}

export function subscribeExploreState(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(EXPLORE_EVENT, handler);
  return () => window.removeEventListener(EXPLORE_EVENT, handler);
}

export function buildTasteQueryParams(taste: ExploreTasteProfile): { prefRealms?: string; prefGenres?: string } {
  if (!taste || taste.updatedAt === 0) return {};
  const prefRealms = Object.entries(taste.realms)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([r]) => r)
    .join(',');
  const prefGenres = Object.entries(taste.genres)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([g]) => g)
    .join(',');
  return {
    ...(prefRealms ? { prefRealms } : {}),
    ...(prefGenres ? { prefGenres } : {}),
  };
}
