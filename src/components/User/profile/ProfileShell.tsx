'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  MapPin,
  Link2,
  Share2,
  Flag,
  Pencil,
  Copy,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import { format, formatDistanceToNow } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { ImageAPI } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { getDisplayName, getUsernameHandle } from '@/lib/identity';
import {
  ProfileRecord,
  LevelProgress,
  LibraryStats,
  extractSocialLinks,
  computeProfileCompletion,
  computeLibraryStats,
  formatCompactNumber,
} from '@/lib/profileAlgorithm';
import { ALL_ATELIER_STORE_FRAMES, ATELIER_CATEGORIES } from '@/lib/atelierFrames';
import {
  getAvailableTitles,
  getEquippedTitle,
  getTitleDefinition,
} from '@/lib/userTitles';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import KagemiCoin from '@/components/UIx/KagemiCoin';
import ProfileAvatar from '@/components/User/ProfileAvatar';
import ProfileVault from '@/components/User/profile/ProfileVault';
import UserTitleBadge from '@/components/ui/UserTitleBadge';
import ClanAvatar from '@/components/Social/Clans/ClanAvatar';
import ClanLevelBadge from '@/components/Social/Clans/ClanLevelBadge';
import AvatarSelectorModal from '@/components/User/AvatarSelectorModal';
import AvatarCropperModal from '@/components/User/AvatarCropperModal';
import DailyTasksSection from '@/components/User/DailyTasksSection';
import Footer from '@/components/Anime/Footer';
import { toast } from '@/lib/toast';
import { cn, getWatchRoute, formatAnimeTitle } from '@/lib/utils';
import { playGummyPop, playGummyTap } from '@/lib/audioManager';

export interface ProfileBundle {
  profile: ProfileRecord;
  isOwner: boolean;
  isPrivate: boolean;
  isFollowing: boolean;
  posts: any[];
  clans: any[];
  library: any[];
  socialLinks?: Array<{ id: string; platform: string; value: string }>;
  ecosystemStats?: {
    posts_count: number;
    likes_received: number;
    comments_count: number;
    clans_count: number;
    library_total: number;
    library_completed: number;
    rooms_hosted: number;
  } | null;
  activity?: Array<{
    activity_id: string;
    activity_type: 'post' | 'watch' | 'room';
    title: string;
    thumbnail?: string | null;
    activity_at: string;
  }>;
  libraryStats: LibraryStats;
  progress: LevelProgress;
  reputation: number;
}

interface ProfileShellProps {
  bundle: ProfileBundle;
  onRefresh: () => void;
}

type ProfileTab = 'posts' | 'library' | 'clans' | 'vault' | 'tasks' | 'about';

const COVER_PRESETS = [
  'https://images.unsplash.com/photo-1519681393784-d120267933ba?w=1600&q=80',
  'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1600&q=80',
  'https://images.unsplash.com/photo-1534796636912-3b95b3ab5986?w=1600&q=80',
  'https://images.unsplash.com/photo-1518837695005-2083093ee35b?w=1600&q=80',
];

function useBodyScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const prevBody = document.body.style.overflow;
    const prevDoc = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBody;
      document.documentElement.style.overflow = prevDoc;
    };
  }, [active]);
}

export default function ProfileShell({ bundle, onRefresh }: ProfileShellProps) {
  const router = useRouter();
  const { user: viewer, refreshSession } = useAuth();

  const [profile, setProfile] = useState<ProfileRecord>(bundle.profile);
  const [isFollowing, setIsFollowing] = useState<boolean>(bundle.isFollowing);
  const [followBusy, setFollowBusy] = useState(false);

  const validTabs: ProfileTab[] = bundle.isOwner
    ? ['posts', 'library', 'clans', 'vault', 'tasks', 'about']
    : ['posts', 'library', 'clans', 'vault', 'about'];

  const [activeTab, setActiveTabState] = useState<ProfileTab>('posts');

  // Restore saved active tab from URL query (?tab=...) or sessionStorage on mount/reload
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const storageKey = `kagemi_profile_tab_${bundle.profile.id}`;
    const urlTab = new URLSearchParams(window.location.search).get('tab') as ProfileTab | null;
    const savedTab = sessionStorage.getItem(storageKey) as ProfileTab | null;
    const candidate = urlTab || savedTab;
    if (candidate && validTabs.includes(candidate)) {
      setActiveTabState(candidate);
      if (urlTab !== candidate) {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set('tab', candidate);
        window.history.replaceState(null, '', nextUrl.toString());
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bundle.profile.id, bundle.isOwner]);

  const setActiveTab = useCallback(
    (tab: ProfileTab) => {
      setActiveTabState(tab);
      if (typeof window !== 'undefined') {
        sessionStorage.setItem(`kagemi_profile_tab_${bundle.profile.id}`, tab);
        const nextUrl = new URL(window.location.href);
        if (tab === 'posts') {
          nextUrl.searchParams.delete('tab');
        } else {
          nextUrl.searchParams.set('tab', tab);
        }
        window.history.replaceState(null, '', nextUrl.toString());
      }
    },
    [bundle.profile.id]
  );

  const [libFilter, setLibFilter] = useState<'all' | 'watching' | 'completed' | 'plan_to_watch'>('all');

  // Vault state
  const [frameCategory, setFrameCategory] = useState<string>('all');
  const [frameSearch, setFrameSearch] = useState('');
  const [buyingFrameId, setBuyingFrameId] = useState<string | null>(null);

  // Modals
  const [editOpen, setEditOpen] = useState(false);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [cropperSrc, setCropperSrc] = useState<string | null>(null);
  const [connectionsModal, setConnectionsModal] = useState<'followers' | 'following' | null>(null);
  const [connectionsList, setConnectionsList] = useState<any[]>([]);
  const [connectionsLoading, setConnectionsLoading] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [bannerMenuOpen, setBannerMenuOpen] = useState(false);
  const [bannerBroken, setBannerBroken] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  // Edit draft state
  const [editDraft, setEditDraft] = useState({
    full_name: '',
    bio: '',
    location: '',
    website: '',
    twitter_url: '',
    instagram_url: '',
    github_url: '',
    telegram_handle: '',
    discord_id: '',
    privacy_mode: false,
  });

  useEffect(() => {
    setProfile(bundle.profile);
    setIsFollowing(bundle.isFollowing);
  }, [bundle]);

  // Listen for global progression updates (check-in, tasks, frame purchases)
  useEffect(() => {
    const onProgression = (ev: any) => {
      const d = ev?.detail;
      if (!d || !isOwner) return;
      setProfile((prev) => ({
        ...prev,
        ...(d.coins !== undefined ? { coins: Number(d.coins) } : {}),
        ...(d.xp !== undefined ? { xp: Number(d.xp) } : {}),
        ...(d.level !== undefined ? { level: Number(d.level) } : {}),
        ...(d.streak !== undefined ? { daily_streak: Number(d.streak) } : {}),
      }));
    };
    window.addEventListener('kagemi-progression-updated', onProgression);
    return () => window.removeEventListener('kagemi-progression-updated', onProgression);
  }, [bundle.isOwner]);

  const anyModalOpen =
    editOpen || avatarPickerOpen || Boolean(cropperSrc) || Boolean(connectionsModal) || reportOpen || bannerMenuOpen;
  useBodyScrollLock(anyModalOpen);

  const isOwner = bundle.isOwner;
  const displayName = getDisplayName(profile, 'Member');
  const usernameHandle = getUsernameHandle(profile);
  const socialLinks = useMemo(() => extractSocialLinks(profile), [profile]);
  const completion = useMemo(() => computeProfileCompletion(profile), [profile]);
  const equippedTitle = getEquippedTitle(profile);
  const titleDef = getTitleDefinition(equippedTitle);
  const availableTitles = useMemo(
    () => (isOwner ? getAvailableTitles(profile) : []),
    [isOwner, profile]
  );

  const purchasedFrames = useMemo<string[]>(() => {
    if (Array.isArray(profile.purchased_frames)) return profile.purchased_frames;
    return ['none'];
  }, [profile.purchased_frames]);

  const filteredLibrary = useMemo(() => {
    if (libFilter === 'all') return bundle.library;
    return bundle.library.filter((item) => {
      const s = String(item.status || '').toLowerCase();
      if (libFilter === 'watching') return s === 'watching' || s === 'reading' || s === 'current';
      if (libFilter === 'completed') return s === 'completed';
      return s === 'plan_to_watch' || s === 'planning' || s === 'planned';
    });
  }, [bundle.library, libFilter]);

  const filteredFrames = useMemo(() => {
    const q = frameSearch.trim().toLowerCase();
    return ALL_ATELIER_STORE_FRAMES.filter((f: any) => {
      if (frameCategory !== 'all' && f.category !== frameCategory) return false;
      if (!q) return true;
      return String(f.name || '').toLowerCase().includes(q) || String(f.rarity || f.tier || '').toLowerCase().includes(q);
    }).slice(0, 60);
  }, [frameCategory, frameSearch]);

  const libStats = useMemo(
    () => bundle.libraryStats || computeLibraryStats(bundle.library),
    [bundle.libraryStats, bundle.library]
  );

  const openEditModal = () => {
    setEditDraft({
      full_name: profile.full_name || displayName,
      bio: profile.bio || '',
      location: profile.location || '',
      website: profile.website || '',
      twitter_url: profile.twitter_url || '',
      instagram_url: profile.instagram_url || '',
      github_url: profile.github_url || '',
      telegram_handle: profile.telegram_handle || '',
      discord_id: profile.discord_id || '',
      privacy_mode: Boolean(profile.privacy_mode),
    });
    setEditOpen(true);
  };

  // --- SAVE PROFILE ---
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || !supabase) return;
    setSavingEdit(true);
    try {
      const cleanName = editDraft.full_name.trim().slice(0, 40);
      if (cleanName && cleanName !== (profile.full_name || '')) {
        await fetch('/api/profile/identity', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ full_name: cleanName }),
        });
      }

      const payload = {
        full_name: cleanName || profile.full_name,
        bio: editDraft.bio.trim().slice(0, 320),
        location: editDraft.location.trim().slice(0, 80) || null,
        website: editDraft.website.trim().slice(0, 200) || null,
        twitter_url: editDraft.twitter_url.trim().slice(0, 120) || null,
        instagram_url: editDraft.instagram_url.trim().slice(0, 120) || null,
        github_url: editDraft.github_url.trim().slice(0, 120) || null,
        telegram_handle: editDraft.telegram_handle.trim().slice(0, 120) || null,
        discord_id: editDraft.discord_id.trim().slice(0, 80) || null,
        privacy_mode: Boolean(editDraft.privacy_mode),
      };

      const { error } = await supabase
        .from('profiles')
        .update(payload)
        .eq('id', profile.id);
      if (error) throw error;

      setProfile((prev) => ({ ...prev, ...payload }));
      await refreshSession?.();
      setEditOpen(false);
      toast.success('Profile updated');
      onRefresh();
    } catch (err: any) {
      toast.error(err?.message || 'Could not save profile');
    } finally {
      setSavingEdit(false);
    }
  };

  // --- FOLLOW TOGGLE (Atomic RPC) ---
  const handleToggleFollow = async () => {
    if (!viewer) {
      window.dispatchEvent(new CustomEvent('shadow-open-auth', { detail: { view: 'SIGN_IN' } }));
      return;
    }
    if (!supabase || followBusy || isOwner) return;

    playGummyPop(0.25);
    const prevFollowing = isFollowing;
    const prevCount = Number(profile.follower_count) || 0;
    setIsFollowing(!prevFollowing);
    setProfile((prev) => ({
      ...prev,
      follower_count: Math.max(0, prevCount + (prevFollowing ? -1 : 1)),
    }));
    setFollowBusy(true);

    try {
      const { data, error } = await supabase.rpc('toggle_follow', {
        p_target_user_id: profile.id,
      });
      if (error) throw error;
      if (data) {
        setIsFollowing(Boolean(data.following));
        setProfile((prev) => ({ ...prev, follower_count: Number(data.follower_count) }));
      }
    } catch (err: any) {
      setIsFollowing(prevFollowing);
      setProfile((prev) => ({ ...prev, follower_count: prevCount }));
      toast.error(err?.message || 'Action failed');
    } finally {
      setFollowBusy(false);
    }
  };

  // --- START DIRECT MESSAGE (Atomic RPC) ---
  const handleMessage = async () => {
    if (!viewer) {
      window.dispatchEvent(new CustomEvent('shadow-open-auth', { detail: { view: 'SIGN_IN' } }));
      return;
    }
    if (!supabase || isOwner) return;
    playGummyTap();
    try {
      const { data: convId, error } = await supabase.rpc('get_or_create_direct_conversation', {
        p_other_user_id: profile.id,
      });
      if (error || !convId) throw error || new Error('Could not open chat');
      router.push(`/messages?chatId=${convId}`);
    } catch (err: any) {
      toast.error(err?.message || 'Could not start message');
    }
  };

  // --- SHARE PROFILE ---
  const handleShare = async () => {
    const slug = profile.username || profile.id;
    const url = `${window.location.origin}/profile/${slug}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${displayName} on Kagemi`, url });
      } else {
        await navigator.clipboard.writeText(url);
        toast.success('Profile link copied');
      }
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        toast.success('Profile link copied');
      } catch {}
    }
  };

  // --- AVATAR SAVE ---
  const saveAvatarUrl = async (url: string) => {
    if (!supabase || !isOwner) return;
    try {
      let finalUrl = url;
      if (url.startsWith('data:image')) {
        const res = await fetch(url);
        const blob = await res.blob();
        const file = new File([blob], 'avatar.png', { type: blob.type || 'image/png' });
        finalUrl = await ImageAPI.uploadImage(file);
      }
      const nextHistory = [finalUrl, ...(profile.pfp_history || []).filter((u) => u !== finalUrl)].slice(0, 10);
      const { error } = await supabase
        .from('profiles')
        .update({ avatar_url: finalUrl, pfp_history: nextHistory })
        .eq('id', profile.id);
      if (error) throw error;
      setProfile((prev) => ({ ...prev, avatar_url: finalUrl, pfp_history: nextHistory }));
      await refreshSession?.();
      toast.success('Avatar updated');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update avatar');
    }
  };

  // --- BANNER UPLOAD / PRESET ---
  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !supabase || !isOwner) return;
    setUploadingBanner(true);
    try {
      const url = await ImageAPI.uploadImage(file);
      const nextHistory = [url, ...(profile.banner_history || []).filter((u) => u !== url)].slice(0, 8);
      await supabase
        .from('profiles')
        .update({ banner_url: url, banner_history: nextHistory })
        .eq('id', profile.id);
      setProfile((prev) => ({ ...prev, banner_url: url, banner_history: nextHistory }));
      setBannerMenuOpen(false);
      toast.success('Cover updated');
    } catch {
      toast.error('Failed to upload cover');
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleSelectBannerPreset = async (url: string | null) => {
    if (!supabase || !isOwner) return;
    await supabase.from('profiles').update({ banner_url: url }).eq('id', profile.id);
    setProfile((prev) => ({ ...prev, banner_url: url }));
    setBannerMenuOpen(false);
    toast.success(url ? 'Cover updated' : 'Cover removed');
  };

  // --- CONNECTIONS MODAL (Followers / Following) ---
  const openConnections = useCallback(
    async (mode: 'followers' | 'following') => {
      if (!supabase) return;
      setConnectionsModal(mode);
      setConnectionsLoading(true);
      setConnectionsList([]);
      try {
        const { data } =
          mode === 'followers'
            ? await supabase
                .from('follows')
                .select(
                  'user:profiles!follows_follower_id_fkey(id, username, full_name, avatar_url, frame_id, level, show_level, role, admin_title, equipped_title, show_title)'
                )
                .eq('following_id', profile.id)
                .limit(60)
            : await supabase
                .from('follows')
                .select(
                  'user:profiles!follows_following_id_fkey(id, username, full_name, avatar_url, frame_id, level, show_level, role, admin_title, equipped_title, show_title)'
                )
                .eq('follower_id', profile.id)
                .limit(60);

        setConnectionsList((data || []).map((r: any) => r.user).filter(Boolean));
      } catch {
        setConnectionsList([]);
      } finally {
        setConnectionsLoading(false);
      }
    },
    [profile.id]
  );

  // --- VAULT: BUY / EQUIP FRAME (Atomic RPC) ---
  const handleFrameAction = async (frame: { id: string; name: string; price: number }) => {
    if (!isOwner || !supabase) return;
    const isOwned = frame.id === 'none' || frame.price <= 0 || purchasedFrames.includes(frame.id);

    if (isOwned) {
      await supabase.from('profiles').update({ frame_id: frame.id }).eq('id', profile.id);
      setProfile((prev) => ({ ...prev, frame_id: frame.id }));
      window.dispatchEvent(new CustomEvent('frame-updated', { detail: frame.id }));
      await refreshSession?.();
      toast.success(`Equipped ${frame.name}`);
      return;
    }

    setBuyingFrameId(frame.id);
    try {
      const { data, error } = await supabase.rpc('purchase_atelier_frame', {
        p_frame_id: frame.id,
        p_price: frame.price,
      });
      if (error) throw error;
      if (!data?.ok) {
        toast.error(data?.error || 'Not enough coins');
        return;
      }
      setProfile((prev) => ({
        ...prev,
        coins: Number(data.coins),
        purchased_frames: Array.isArray(data.purchased_frames) ? data.purchased_frames : [...purchasedFrames, frame.id],
        frame_id: frame.id,
      }));
      window.dispatchEvent(new CustomEvent('frame-updated', { detail: frame.id }));
      await refreshSession?.();
      playGummyPop(0.35);
      toast.success(`Unlocked & equipped ${frame.name}`);
    } catch (err: any) {
      toast.error(err?.message || 'Purchase failed');
    } finally {
      setBuyingFrameId(null);
    }
  };

  // --- VAULT: EQUIP TITLE & VISIBILITY TOGGLES ---
  const handleEquipTitle = async (title: string) => {
    if (!isOwner || !supabase) return;
    await supabase.from('profiles').update({ equipped_title: title }).eq('id', profile.id);
    setProfile((prev) => ({ ...prev, equipped_title: title }));
    window.dispatchEvent(new CustomEvent('title-updated', { detail: title }));
    await refreshSession?.();
    toast.success(`Title set to ${title}`);
  };

  const handleToggleVisibility = async (field: 'show_title' | 'show_level', nextVal: boolean) => {
    if (!isOwner || !supabase) return;
    await supabase.from('profiles').update({ [field]: nextVal }).eq('id', profile.id);
    setProfile((prev) => ({ ...prev, [field]: nextVal }));
    await refreshSession?.();
  };

  // --- REPORT USER ---
  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportReason.trim() || reportReason.trim().length < 4) {
      toast.error('Please enter a brief reason.');
      return;
    }
    setReportBusy(true);
    try {
      const res = await fetch('/api/user/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetId: profile.id, reason: reportReason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not submit report');
      toast.success('Report submitted for review');
      setReportOpen(false);
      setReportReason('');
    } catch (err: any) {
      toast.error(err?.message || 'Report failed');
    } finally {
      setReportBusy(false);
    }
  };

  const tabs: Array<{ id: ProfileTab; label: string; count?: number }> = [
    { id: 'posts', label: 'Posts', count: bundle.posts.length },
    { id: 'library', label: 'Library', count: libStats.total },
    { id: 'clans', label: 'Clans', count: bundle.clans.length },
    { id: 'vault', label: 'Vault' },
    ...(isOwner ? ([{ id: 'tasks', label: 'Tasks' }] as const) : []),
    { id: 'about', label: 'About' },
  ];

  const joinedLabel = profile.created_at
    ? format(new Date(profile.created_at), 'MMM yyyy')
    : null;

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#09090b] text-white font-sans safe-top">
      <div className="w-full flex-1 px-3 pb-24 sm:px-5 md:px-6">
        {/* ================= FULL-WIDTH EDITORIAL HERO ================= */}
        <section className="relative overflow-visible rounded-[32px] bg-white/[0.025]">
          {/* Cover Banner */}
          <div className="group relative h-[180px] w-full overflow-hidden rounded-t-[32px] bg-gradient-to-br from-[#16161c] via-[#111115] to-[#0a0a0d] sm:h-[240px]">
            {profile.banner_url && !bannerBroken ? (
              <img
                src={profile.banner_url}
                alt=""
                referrerPolicy="no-referrer"
                onError={() => setBannerBroken(true)}
                className="h-full w-full object-cover"
                style={{ objectPosition: `center ${profile.banner_pos ?? 50}%` }}
              />
            ) : (
              <div
                className="h-full w-full"
                style={{
                  background: `radial-gradient(ellipse at 25% 30%, ${bundle.progress.tierColor}22, transparent 60%), radial-gradient(ellipse at 80% 80%, rgba(94,234,212,0.12), transparent 55%)`,
                }}
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#0d0d11] via-[#0d0d11]/30 to-transparent" />

            {isOwner && (
              <button
                type="button"
                onClick={() => setBannerMenuOpen(true)}
                className="absolute right-4 top-4 flex h-9 items-center gap-1.5 rounded-full bg-black/55 px-3.5 text-[12px] font-semibold text-white/90 backdrop-blur-md transition-colors hover:bg-black/80 cursor-pointer"
              >
                <KagemiIcon name="camera" size={14} />
                <span>Edit cover</span>
              </button>
            )}
          </div>

          {/* Swiss-Grid 2-Band Hero:
              Band 1: Overlapping Avatar + Name/Title/Handle + Action Pills (tightly aligned)
              Band 2: Full-width Bio + Quiet Context/Links flush to the left edge of Avatar */}
          <div className="relative z-10 px-6 pb-7 sm:px-8">
            {/* Band 1: Identity & Actions */}
            <div className="flex flex-col items-center gap-4 text-center md:flex-row md:items-center md:justify-between md:gap-6 md:text-left">
              <div className="flex flex-col items-center gap-3 md:flex-row md:items-center md:gap-6">
                {/* Avatar (ONLY element overlapping banner) with Frosted Hover Camera */}
                <div className="relative z-20 -mt-16 w-fit shrink-0 overflow-visible sm:-mt-[72px]">
                  <div className="group relative h-28 w-28 overflow-visible rounded-full sm:h-32 sm:w-32 md:h-[132px] md:w-[132px]">
                    <ProfileAvatar
                      profile={profile as any}
                      className="h-28 w-28 rounded-full sm:h-32 sm:w-32 md:h-[132px] md:w-[132px]"
                    />
                    {isOwner && (
                      <button
                        type="button"
                        onClick={() => setAvatarPickerOpen(true)}
                        aria-label="Change avatar"
                        className="absolute inset-0 z-20 flex items-center justify-center rounded-full bg-black/32 text-white opacity-0 backdrop-blur-[6px] transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
                      >
                        <span className="flex h-12 w-12 scale-90 items-center justify-center rounded-full bg-white/18 backdrop-blur-md transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-100">
                          <KagemiIcon name="camera" size={24} active className="text-white" />
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Tight 2-Line Identity Lockup (aligned dead-center with avatar bottom half & right pills) */}
                <div className="flex min-w-0 flex-col items-center md:items-start md:py-3">
                  <div className="flex flex-wrap items-baseline justify-center gap-x-2.5 gap-y-0.5 md:justify-start">
                    <h1 className="pb-0.5 text-[30px] font-semibold leading-[1.12] tracking-tight text-white sm:text-[36px]">
                      {displayName}
                    </h1>
                    {profile.show_title !== false && equippedTitle && (
                      <UserTitleBadge
                        user={profile}
                        variant="bracket"
                        className="text-[14px] font-medium tracking-[0.015em] sm:text-[15px]"
                      />
                    )}
                  </div>
                  {usernameHandle && (
                    <p className="mt-0.5 text-[14px] font-medium text-white/46">
                      {usernameHandle}
                    </p>
                  )}
                </div>
              </div>

              {/* Right Group: Action Pills aligned vertically with Identity Lockup */}
              <div className="flex shrink-0 flex-wrap items-center justify-center gap-2.5 md:justify-end">
                {isOwner ? (
                  <>
                    <button
                      type="button"
                      onClick={openEditModal}
                      className="flex h-11 items-center gap-2 rounded-full bg-white px-6 text-[14px] font-semibold text-[#09090b] transition-transform hover:bg-white/90 active:scale-95 cursor-pointer"
                    >
                      <Pencil size={15} />
                      <span>Edit profile</span>
                    </button>
                    <Link
                      href="/settings"
                      className="flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.07] text-white/78 transition-colors hover:bg-white/[0.14] hover:text-white"
                      aria-label="Settings"
                      title="Settings"
                    >
                      <KagemiIcon name="settings" size={18} />
                    </Link>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleToggleFollow}
                      disabled={followBusy}
                      className={cn(
                        'flex h-10 items-center gap-1.5 rounded-full px-5 text-[13.5px] font-semibold transition-all active:scale-95 cursor-pointer',
                        isFollowing
                          ? 'bg-white/[0.1] text-white hover:bg-white/[0.16]'
                          : 'bg-white text-[#09090b] hover:bg-white/90'
                      )}
                    >
                      <span>{isFollowing ? 'Following' : 'Follow'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleMessage}
                      className="flex h-10 items-center gap-1.5 rounded-full bg-white/[0.07] px-5 text-[13.5px] font-semibold text-white/90 transition-colors hover:bg-white/[0.13] cursor-pointer"
                    >
                      <KagemiIcon name="message" size={16} />
                      <span>Message</span>
                    </button>
                    {viewer && (
                      <button
                        type="button"
                        onClick={() => setReportOpen(true)}
                        aria-label="Report user"
                        title="Report"
                        className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.07] text-white/55 transition-colors hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer"
                      >
                        <Flag size={15} />
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  onClick={handleShare}
                  aria-label="Share profile"
                  title="Share"
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.07] text-white/78 transition-colors hover:bg-white/[0.14] hover:text-white cursor-pointer"
                >
                  <Share2 size={16} />
                </button>
              </div>
            </div>

            {/* Band 2: Full-width Bio + Unified Context Row (flush left edge with avatar, stats, and tabs) */}
            <div className="mt-5 flex flex-col items-center text-center md:items-start md:text-left">
              {profile.bio && (
                <p className="max-w-2xl whitespace-pre-wrap text-[15.5px] leading-[1.55] text-white/88 sm:text-[16.5px]">
                  {profile.bio}
                </p>
              )}

              {(() => {
                const normalizedHandle = (usernameHandle || '').toLowerCase();
                const items: React.ReactNode[] = [];

                if (joinedLabel) {
                  items.push(<span key="joined">Joined {joinedLabel}</span>);
                }
                if (profile.location) {
                  items.push(
                    <span key="loc" className="inline-flex items-center gap-1">
                      <MapPin size={13} className="opacity-75" />
                      {profile.location}
                    </span>
                  );
                }
                if (isOwner && profile.privacy_mode) {
                  items.push(
                    <span key="priv" className="inline-flex items-center gap-1 text-[#f3e6cc]">
                      <KagemiIcon name="lock" size={12.5} /> Private
                    </span>
                  );
                }

                socialLinks.forEach((link) => {
                  const platformBadge =
                    link.id === 'instagram'
                      ? 'Instagram'
                      : link.id === 'twitter'
                        ? 'X'
                        : link.id === 'github'
                          ? 'GitHub'
                          : link.id === 'telegram'
                            ? 'Telegram'
                            : link.id === 'discord'
                              ? 'Discord'
                              : 'Website';

                  const displayStr = String(link.display || '').trim();
                  const isSameAsHandle =
                    normalizedHandle &&
                    displayStr.toLowerCase().replace(/^@/, '') ===
                      normalizedHandle.replace(/^@/, '');
                  const label =
                    link.id === 'website'
                      ? displayStr || platformBadge
                      : isSameAsHandle
                        ? platformBadge
                        : `${platformBadge} (${displayStr})`;

                  items.push(
                    link.href ? (
                      <a
                        key={link.id}
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        title={displayStr || platformBadge}
                        className="inline-flex items-center gap-1 font-medium text-white/70 transition-colors hover:text-[#f87171]"
                      >
                        <span>{label}</span>
                        <ExternalLink size={12} className="opacity-65" />
                      </a>
                    ) : (
                      <button
                        key={link.id}
                        type="button"
                        title={displayStr || platformBadge}
                        onClick={() => {
                          navigator.clipboard.writeText(displayStr).catch(() => {});
                          toast.success(`Copied ${platformBadge}`);
                        }}
                        className="inline-flex items-center gap-1 font-medium text-white/70 transition-colors hover:text-[#f3e6cc] cursor-pointer"
                      >
                        <span>{label}</span>
                        <Copy size={12} className="opacity-65" />
                      </button>
                    )
                  );
                });

                if (items.length === 0) return null;

                return (
                  <div
                    className={cn(
                      'flex flex-wrap items-center justify-center gap-y-1 text-[13.5px] text-white/46 md:justify-start',
                      profile.bio ? 'mt-2' : ''
                    )}
                  >
                    {items.map((item, idx) => (
                      <React.Fragment key={idx}>
                        {item}
                        {idx < items.length - 1 && (
                          <span aria-hidden="true" className="mx-2 text-white/22">
                            ·
                          </span>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                );
              })()}
            </div>

            {/* Row 1: Signature Kagemi Single-Row Centered Stats Dock */}
            <div className="mt-7 flex w-full flex-nowrap items-stretch justify-center gap-0.5 rounded-[26px] bg-white/[0.032] p-1.5 sm:gap-1 sm:rounded-[28px] sm:p-2">
              <button
                type="button"
                onClick={() => openConnections('followers')}
                className="group flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[20px] px-1 py-2.5 text-center transition-colors hover:bg-white/[0.055] cursor-pointer sm:gap-1 sm:rounded-[22px] sm:px-3 sm:py-3.5"
              >
                <span className="text-[clamp(15px,2.4vw,26px)] font-semibold leading-none text-white tabular-nums transition-colors group-hover:text-[#f3e6cc]">
                  {formatCompactNumber(profile.follower_count)}
                </span>
                <span className="truncate text-[clamp(10px,1.25vw,12.5px)] font-medium text-white/45">
                  Followers
                </span>
              </button>

              <button
                type="button"
                onClick={() => openConnections('following')}
                className="group flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[20px] px-1 py-2.5 text-center transition-colors hover:bg-white/[0.055] cursor-pointer sm:gap-1 sm:rounded-[22px] sm:px-3 sm:py-3.5"
              >
                <span className="text-[clamp(15px,2.4vw,26px)] font-semibold leading-none text-white tabular-nums transition-colors group-hover:text-[#f3e6cc]">
                  {formatCompactNumber(profile.following_count)}
                </span>
                <span className="truncate text-[clamp(10px,1.25vw,12.5px)] font-medium text-white/45">
                  Following
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('posts')}
                className="group flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[20px] px-1 py-2.5 text-center transition-colors hover:bg-white/[0.055] cursor-pointer sm:gap-1 sm:rounded-[22px] sm:px-3 sm:py-3.5"
              >
                <span className="text-[clamp(15px,2.4vw,26px)] font-semibold leading-none text-white tabular-nums transition-colors group-hover:text-[#f3e6cc]">
                  {formatCompactNumber(profile.post_count ?? bundle.posts.length)}
                </span>
                <span className="truncate text-[clamp(10px,1.25vw,12.5px)] font-medium text-white/45">
                  Posts
                </span>
              </button>

              <button
                type="button"
                onClick={() => isOwner && setActiveTab('tasks')}
                className={cn(
                  'group flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[20px] px-1 py-2.5 text-center transition-colors sm:gap-1 sm:rounded-[22px] sm:px-3 sm:py-3.5',
                  isOwner ? 'hover:bg-white/[0.055] cursor-pointer' : 'cursor-default'
                )}
              >
                <span
                  className="whitespace-nowrap text-[clamp(14px,2.2vw,24px)] font-semibold leading-none tabular-nums"
                  style={{ color: bundle.progress.tierColor }}
                >
                  Lv. {bundle.progress.level}
                </span>
                <span className="truncate text-[clamp(10px,1.25vw,12.5px)] font-medium text-white/45">
                  {bundle.progress.tierName}
                </span>
              </button>

              {isOwner && (
                <button
                  type="button"
                  onClick={() => setActiveTab('vault')}
                  className="group flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[20px] px-1 py-2.5 text-center transition-colors hover:bg-white/[0.055] cursor-pointer sm:gap-1 sm:rounded-[22px] sm:px-3 sm:py-3.5"
                >
                  <span className="inline-flex items-center gap-1 whitespace-nowrap text-[clamp(15px,2.4vw,24px)] font-semibold leading-none text-[#f3e6cc] tabular-nums sm:gap-1.5">
                    <KagemiCoin size={22} />
                    <span>{formatCompactNumber(profile.coins)}</span>
                  </span>
                  <span className="truncate text-[clamp(10px,1.25vw,12.5px)] font-medium text-white/45">
                    Coins
                  </span>
                </button>
              )}

              {(profile.daily_streak ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => isOwner && setActiveTab('tasks')}
                  className={cn(
                    'group flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[20px] px-1 py-2.5 text-center transition-colors sm:gap-1 sm:rounded-[22px] sm:px-3 sm:py-3.5',
                    isOwner ? 'hover:bg-white/[0.055] cursor-pointer' : 'cursor-default'
                  )}
                >
                  <span className="whitespace-nowrap text-[clamp(15px,2.4vw,24px)] font-semibold leading-none text-[#f87171] tabular-nums">
                    {profile.daily_streak}d
                  </span>
                  <span className="truncate text-[clamp(10px,1.25vw,12.5px)] font-medium text-white/45">
                    Streak
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Row 2: Signature Nholm UI Single-Row Centered Pill Navigation Dock */}
          <div className="px-5 pb-6 sm:px-7">
            <div className="flex w-full flex-nowrap items-center justify-center gap-0.5 rounded-full bg-white/[0.038] p-1 sm:gap-1.5 sm:p-1.5">
              {tabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      'relative flex h-[clamp(36px,4.5vw,44px)] min-w-0 flex-1 items-center justify-center gap-1 rounded-full px-1.5 text-[clamp(11px,1.35vw,14.5px)] font-semibold transition-colors cursor-pointer sm:gap-2 sm:px-4',
                      isActive ? 'text-[#09090b]' : 'text-white/58 hover:text-white'
                    )}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="profile-active-tab-pill"
                        className="absolute inset-0 rounded-full bg-white shadow-[0_6px_22px_rgba(255,255,255,0.14)]"
                        transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                      />
                    )}
                    <span className="relative z-10 truncate whitespace-nowrap">{tab.label}</span>
                    {tab.count !== undefined && (
                      <span
                        className={cn(
                          'relative z-10 hidden text-[clamp(10px,1.1vw,12px)] font-semibold tabular-nums sm:inline',
                          isActive ? 'text-[#09090b]/55' : 'text-white/35'
                        )}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* ================= TAB CONTENT ================= */}
        <section className="mt-6">
          {bundle.isPrivate && (activeTab === 'posts' || activeTab === 'library') ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-[28px] bg-white/[0.025] py-20 text-center">
              <KagemiIcon name="lock" size={38} className="text-white/30" />
              <h3 className="text-[18px] font-semibold text-white/88">This profile is private</h3>
              <p className="max-w-xs text-[13.5px] text-white/45">
                {displayName} keeps their posts and watchlist hidden from others.
              </p>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              {activeTab === 'posts' && (
                <motion.div
                  key="tab-posts"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                >
                  {bundle.posts.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-2.5 rounded-[28px] bg-white/[0.025] py-20 text-center">
                      <KagemiIcon name="message" size={34} className="text-white/25" />
                      <p className="text-[15.5px] font-medium text-white/75">No posts yet</p>
                      {isOwner && (
                        <Link
                          href="/social"
                          className="mt-2 h-9 inline-flex items-center rounded-full bg-white px-5 text-[12.5px] font-semibold text-[#09090b]"
                        >
                          Share in OtakuVerse
                        </Link>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                      {bundle.posts.map((post) => {
                        const img = Array.isArray(post.images) ? post.images[0] : (post.image_url || post.media_url);
                        return (
                          <Link
                            key={post.id}
                            href="/social"
                            className="group flex flex-col justify-between rounded-[26px] bg-white/[0.03] p-5 transition-colors hover:bg-white/[0.055]"
                          >
                            <div>
                              <div className="mb-2.5 flex items-center justify-between text-[12px] text-white/40">
                                <span>
                                  {post.created_at
                                    ? formatDistanceToNow(new Date(post.created_at), { addSuffix: true })
                                    : ''}
                                </span>
                                {post.is_pinned && (
                                  <span className="font-medium text-[#f3e6cc]">Pinned</span>
                                )}
                              </div>
                              {post.content && (
                                <p className="line-clamp-4 whitespace-pre-wrap text-[14px] leading-relaxed text-white/85">
                                  {post.content}
                                </p>
                              )}
                              {img && (
                                <div className="mt-3 overflow-hidden rounded-[18px] bg-black/40 aspect-video">
                                  <img
                                    src={img}
                                    alt=""
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                                  />
                                </div>
                              )}
                            </div>

                            <div className="mt-4 flex items-center gap-4 text-[12.5px] text-white/48">
                              <span className="inline-flex items-center gap-1.5">
                                <KagemiIcon name="heart" size={14} />
                                {post.likes_count || 0}
                              </span>
                              <span className="inline-flex items-center gap-1.5">
                                <KagemiIcon name="message" size={14} />
                                {post.comments_count || 0}
                              </span>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </motion.div>
              )}

              {activeTab === 'library' && (
                <motion.div
                  key="tab-library"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                  className="space-y-5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {([
                      { id: 'all', label: `All (${libStats.total})` },
                      { id: 'watching', label: `Watching (${libStats.watching})` },
                      { id: 'completed', label: `Completed (${libStats.completed})` },
                      { id: 'plan_to_watch', label: `Planned (${libStats.planToWatch})` },
                    ] as const).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setLibFilter(f.id)}
                        className={cn(
                          'rounded-full px-4 py-1.5 text-[12.5px] font-medium transition-colors cursor-pointer',
                          libFilter === f.id
                            ? 'bg-white text-[#09090b] font-semibold'
                            : 'bg-white/[0.04] text-white/55 hover:text-white'
                        )}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  {filteredLibrary.length === 0 ? (
                    <div className="rounded-[28px] bg-white/[0.025] py-16 text-center text-[14px] text-white/45">
                      No saved titles in this category yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                      {filteredLibrary.map((item) => {
                        const href = getWatchRoute(
                          String(item.anime_id || ''),
                          undefined,
                          item.media_type,
                          item.anime_title
                        );
                        return (
                          <Link key={item.id} href={href} className="group block">
                            <div className="aspect-[2/3] overflow-hidden rounded-[20px] bg-white/[0.04]">
                              {item.anime_image ? (
                                <img
                                  src={item.anime_image}
                                  alt={item.anime_title || ''}
                                  loading="lazy"
                                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                />
                              ) : (
                                <div className="flex h-full items-center justify-center text-white/25">
                                  <KagemiIcon name="anime" size={28} />
                                </div>
                              )}
                            </div>
                            <p className="mt-2 line-clamp-1 text-[13px] font-medium text-white/85 group-hover:text-[#f3e6cc]">
                              {formatAnimeTitle(item.anime_title || 'Untitled')}
                            </p>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </motion.div>
              )}

              {activeTab === 'clans' && (
                <motion.div
                  key="tab-clans"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                >
                  {bundle.clans.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-2.5 rounded-[28px] bg-white/[0.025] py-20 text-center">
                      <KagemiIcon name="shield" size={34} className="text-white/25" />
                      <p className="text-[15px] font-medium text-white/75">Not a member of any clan yet</p>
                      <Link
                        href="/social?tab=clans"
                        className="mt-2 inline-flex h-9 items-center rounded-full bg-white/[0.08] px-5 text-[12.5px] font-semibold text-white hover:bg-white/[0.14]"
                      >
                        Discover clans
                      </Link>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {bundle.clans.map((clan) => (
                        <Link
                          key={clan.id}
                          href="/social?tab=clans"
                          className="group flex items-center gap-4 rounded-[26px] bg-white/[0.03] p-5 transition-colors hover:bg-white/[0.06]"
                        >
                          <ClanAvatar clan={clan} className="h-14 w-14 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <h3 className="truncate text-[16px] font-semibold text-white group-hover:text-[#f3e6cc]">
                                {clan.name}
                              </h3>
                              <ClanLevelBadge level={clan.level || 1} showTitle={false} />
                            </div>
                            <p className="mt-0.5 line-clamp-1 text-[12.5px] text-white/45 capitalize">
                              {clan.member_role || 'Member'} · {clan.member_count || 1} members
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}

              {activeTab === 'vault' && (
                <ProfileVault
                  key="tab-vault"
                  profile={profile}
                  purchasedFrames={purchasedFrames}
                  buyingFrameId={buyingFrameId}
                  readOnly={!isOwner}
                  onFrameAction={handleFrameAction}
                  onEquipTitle={handleEquipTitle}
                  onToggleVisibility={handleToggleVisibility}
                />
              )}

              {activeTab === 'tasks' && isOwner && (
                <motion.div
                  key="tab-tasks"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                >
                  <DailyTasksSection userId={profile.id} onCoinsUpdated={onRefresh} />
                </motion.div>
              )}

              {activeTab === 'about' && (
                <motion.div
                  key="tab-about"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
                  className="space-y-5 font-sans"
                >
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                    {/* ── 1. Rank & Progress (Bigger Puffed Rounded Showcase) ── */}
                    <section className="flex flex-col justify-between gap-7 rounded-[32px] bg-white/[0.03] p-7 sm:p-8">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3.5">
                          <KagemiIcon
                            name="crown"
                            size={42}
                            active
                            className="shrink-0 text-[#f3e6cc]"
                          />
                          <div>
                            <h2 className="text-[22px] sm:text-[25px] font-semibold leading-[1.15] text-white">
                              Rank &amp; Progress
                            </h2>
                            <p
                              className="mt-1 text-[13.5px] font-semibold"
                              style={{ color: bundle.progress.tierColor }}
                            >
                              {bundle.progress.tierName} · Lv. {bundle.progress.level}
                            </p>
                          </div>
                        </div>
                        <span
                          className="shrink-0 text-[26px] sm:text-[30px] font-semibold leading-none tabular-nums"
                          style={{ color: bundle.progress.tierColor }}
                        >
                          {bundle.progress.percent}%
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        <div className="h-3.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${bundle.progress.percent}%`,
                              backgroundColor: bundle.progress.tierColor,
                            }}
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[13.5px] font-medium text-white/48 tabular-nums">
                          <span>{formatCompactNumber(bundle.progress.xp)} total XP</span>
                          <span>{formatCompactNumber(bundle.progress.xpNeeded)} XP to next level</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-3 sm:gap-4">
                        <div className="flex flex-col items-center justify-center gap-1 rounded-[26px] bg-white/[0.04] px-3 py-5 text-center sm:py-6">
                          <p className="text-[clamp(22px,2.6vw,32px)] font-semibold leading-none text-white tabular-nums">
                            {bundle.reputation}
                          </p>
                          <p className="text-[12px] sm:text-[13px] font-medium text-white/45">
                            Reputation
                          </p>
                        </div>
                        <div className="flex flex-col items-center justify-center gap-1 rounded-[26px] bg-white/[0.04] px-3 py-5 text-center sm:py-6">
                          <p className="text-[clamp(22px,2.6vw,32px)] font-semibold leading-none text-white tabular-nums">
                            {bundle.ecosystemStats?.rooms_hosted ?? 0}
                          </p>
                          <p className="text-[12px] sm:text-[13px] font-medium text-white/45">
                            Rooms hosted
                          </p>
                        </div>
                        <div className="flex flex-col items-center justify-center gap-1 rounded-[26px] bg-white/[0.04] px-3 py-5 text-center sm:py-6">
                          <p className="text-[clamp(22px,2.6vw,32px)] font-semibold leading-none text-white tabular-nums">
                            {bundle.ecosystemStats?.likes_received ?? 0}
                          </p>
                          <p className="text-[12px] sm:text-[13px] font-medium text-white/45">
                            Likes received
                          </p>
                        </div>
                      </div>
                    </section>

                    {/* ── 2. Profile Strength (Owner) / Member Details (Public) ── */}
                    {isOwner ? (
                      <section className="flex flex-col justify-between gap-6 rounded-[32px] bg-white/[0.03] p-7 sm:p-8">
                        <div className="flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3.5">
                            <KagemiIcon
                              name="shield"
                              size={44}
                              active
                              className="shrink-0 text-[#f3e6cc]"
                            />
                            <div className="flex flex-col justify-center">
                              <h2 className="text-[22px] sm:text-[25px] font-semibold leading-[1.08] text-white">
                                Profile Strength
                              </h2>
                              <p className="mt-1 text-[13px] leading-none text-white/46">
                                Complete your profile
                              </p>
                            </div>
                          </div>
                          <span className="shrink-0 text-[26px] sm:text-[30px] font-semibold leading-none text-[#f3e6cc] tabular-nums">
                            {completion.score}%
                          </span>
                        </div>

                        <div className="h-3 w-full overflow-hidden rounded-full bg-white/[0.08]">
                          <div
                            className="h-full rounded-full bg-[#f3e6cc] transition-all duration-500"
                            style={{ width: `${completion.score}%` }}
                          />
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {completion.items.map((item) => (
                            <div
                              key={item.id}
                              className={cn(
                                'flex items-center justify-between gap-3 rounded-[20px] px-4 py-3.5 text-[14px] font-medium transition-colors',
                                item.done
                                  ? 'bg-white/[0.05] text-white/90'
                                  : 'bg-white/[0.025] text-white/45'
                              )}
                            >
                              <span className="truncate">{item.label}</span>
                              <span
                                className={cn(
                                  'shrink-0',
                                  item.done ? 'text-[#f3e6cc]' : 'text-white/25'
                                )}
                              >
                                <KagemiIcon
                                  name={item.done ? 'check' : 'plus'}
                                  size={16}
                                  strokeWidth={2.6}
                                />
                              </span>
                            </div>
                          ))}
                        </div>
                      </section>
                    ) : (
                      <section className="flex flex-col gap-5 rounded-[32px] bg-white/[0.03] p-7 sm:p-8">
                        <div className="flex items-center gap-3.5">
                          <KagemiIcon
                            name="user"
                            size={40}
                            active
                            className="shrink-0 text-white"
                          />
                          <div>
                            <h2 className="text-[22px] sm:text-[25px] font-semibold leading-[1.15] text-white">
                              Member Details
                            </h2>
                            <p className="mt-1 text-[13.5px] text-white/46">
                              Member since {joinedLabel || 'Kagemi launch'}
                            </p>
                          </div>
                        </div>

                        {profile.bio && (
                          <p className="rounded-[24px] bg-white/[0.035] p-5 text-[15px] leading-relaxed text-white/82">
                            {profile.bio}
                          </p>
                        )}

                        <div className="space-y-2.5">
                          {profile.location && (
                            <div className="flex items-center gap-3 rounded-[22px] bg-white/[0.04] px-5 py-4 text-[14.5px] text-white/82">
                              <MapPin size={18} className="shrink-0 text-[#f87171]" />
                              <span>{profile.location}</span>
                            </div>
                          )}
                          {socialLinks.map((l) =>
                            l.href ? (
                              <a
                                key={l.id}
                                href={l.href}
                                target="_blank"
                                rel="noopener noreferrer nofollow"
                                className="flex items-center justify-between gap-3 rounded-[22px] bg-white/[0.04] px-5 py-4 text-[14.5px] font-medium text-white/85 transition-colors hover:bg-white/[0.08]"
                              >
                                <span className="truncate">
                                  <span className="text-white/48">{l.label} · </span>
                                  <span>{l.display}</span>
                                </span>
                                <ExternalLink size={15} className="shrink-0 text-white/45" />
                              </a>
                            ) : null
                          )}
                        </div>
                      </section>
                    )}
                  </div>

                  {/* ── 3. Full-Width Recent Activity Feed ── */}
                  {bundle.activity && bundle.activity.length > 0 && (
                    <section className="space-y-5 rounded-[32px] bg-white/[0.03] p-7 sm:p-8">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3.5">
                          <KagemiIcon
                            name="activity"
                            size={36}
                            active
                            className="shrink-0 text-[#f87171]"
                          />
                          <div>
                            <h3 className="text-[21px] sm:text-[23px] font-semibold leading-[1.15] text-white">
                              Recent Activity
                            </h3>
                            <p className="mt-0.5 text-[13px] text-white/46">
                              Posts, watch rooms &amp; library updates
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                        {bundle.activity.slice(0, 6).map((act) => (
                          <Link
                            key={`${act.activity_type}-${act.activity_id}`}
                            href={
                              act.activity_type === 'room'
                                ? '/rooms'
                                : act.activity_type === 'watch'
                                  ? '/library'
                                  : '/social'
                            }
                            className="flex items-center justify-between gap-4 rounded-[22px] bg-white/[0.035] px-5 py-4 transition-colors hover:bg-white/[0.075]"
                          >
                            <span className="flex min-w-0 items-center gap-3.5">
                              <KagemiIcon
                                name={
                                  act.activity_type === 'room'
                                    ? 'watch-party'
                                    : act.activity_type === 'watch'
                                      ? 'anime'
                                      : 'message'
                                }
                                size={24}
                                active
                                className="shrink-0 text-[#f87171]"
                              />
                              <span className="truncate text-[14.5px] font-medium text-white/88">
                                {act.title || act.activity_type}
                              </span>
                            </span>
                            <span className="shrink-0 text-[12px] text-white/40">
                              {act.activity_at
                                ? formatDistanceToNow(new Date(act.activity_at), {
                                    addSuffix: true,
                                  })
                                : ''}
                            </span>
                          </Link>
                        ))}
                      </div>
                    </section>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          )}
        </section>
      </div>

      <Footer compact hideAds />

      {/* ================= PORTALED MODALS ================= */}
      {typeof window !== 'undefined' && (
        <>
          <AvatarSelectorModal
            isOpen={avatarPickerOpen}
            onClose={() => setAvatarPickerOpen(false)}
            currentUrl={profile.avatar_url || undefined}
            onSelect={(url) => {
              setAvatarPickerOpen(false);
              if (url.startsWith('data:') || url.startsWith('blob:')) {
                setCropperSrc(url);
              } else {
                saveAvatarUrl(url);
              }
            }}
          />

          {cropperSrc && (
            <AvatarCropperModal
              isOpen
              imageSrc={cropperSrc}
              activeFrameId={profile.frame_id || 'none'}
              onClose={() => setCropperSrc(null)}
              onCropComplete={(cropped) => {
                setCropperSrc(null);
                saveAvatarUrl(cropped);
              }}
            />
          )}

          {/* Edit Profile Modal */}
          {createPortal(
            <AnimatePresence>
              {editOpen && (
                <div className="fixed inset-0 z-[100020] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xl font-sans overscroll-contain">
                  <div className="absolute inset-0" onClick={() => setEditOpen(false)} />
                  <motion.form
                    onSubmit={handleSaveProfile}
                    initial={{ scale: 0.96, opacity: 0, y: 12 }}
                    animate={{ scale: 1, opacity: 1, y: 0 }}
                    exit={{ scale: 0.96, opacity: 0, y: 12 }}
                    className="relative z-10 flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-[32px] bg-[#101015]/95 text-white shadow-[0_32px_96px_rgba(0,0,0,0.88)] backdrop-blur-2xl"
                  >
                    <div className="flex shrink-0 items-center justify-between px-6 pt-6 pb-4">
                      <h3 className="text-[20px] font-semibold">Edit Profile</h3>
                      <button
                        type="button"
                        onClick={() => setEditOpen(false)}
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-white/60 hover:text-white cursor-pointer"
                      >
                        <KagemiIcon name="close" size={16} />
                      </button>
                    </div>

                    <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-6 pb-6 custom-scrollbar">
                      <div>
                        <label className="mb-1.5 block text-[12px] font-medium text-white/50">Display Name (change anytime)</label>
                        <input
                          type="text"
                          value={editDraft.full_name}
                          onChange={(e) => setEditDraft((d) => ({ ...d, full_name: e.target.value }))}
                          maxLength={40}
                          className="h-11 w-full rounded-[18px] bg-white/[0.06] px-4 text-[14px] text-white outline-none focus:bg-white/[0.1]"
                        />
                        <p className="mt-1 text-[11.5px] text-white/38">
                          Username ({usernameHandle}) can be changed once every 6 months in{' '}
                          <Link href="/settings" onClick={() => setEditOpen(false)} className="text-[#f3e6cc] hover:underline">
                            Settings
                          </Link>.
                        </p>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-[12px] font-medium text-white/50">Bio</label>
                        <textarea
                          value={editDraft.bio}
                          onChange={(e) => setEditDraft((d) => ({ ...d, bio: e.target.value }))}
                          rows={3}
                          maxLength={320}
                          className="w-full rounded-[18px] bg-white/[0.06] p-4 text-[14px] text-white outline-none focus:bg-white/[0.1]"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <input
                          placeholder="Location"
                          value={editDraft.location}
                          onChange={(e) => setEditDraft((d) => ({ ...d, location: e.target.value }))}
                          className="h-11 rounded-[18px] bg-white/[0.06] px-4 text-[13.5px] text-white placeholder-white/32 outline-none"
                        />
                        <input
                          placeholder="Website"
                          value={editDraft.website}
                          onChange={(e) => setEditDraft((d) => ({ ...d, website: e.target.value }))}
                          className="h-11 rounded-[18px] bg-white/[0.06] px-4 text-[13.5px] text-white placeholder-white/32 outline-none"
                        />
                        <input
                          placeholder="X / Twitter handle"
                          value={editDraft.twitter_url}
                          onChange={(e) => setEditDraft((d) => ({ ...d, twitter_url: e.target.value }))}
                          className="h-11 rounded-[18px] bg-white/[0.06] px-4 text-[13.5px] text-white placeholder-white/32 outline-none"
                        />
                        <input
                          placeholder="Instagram handle"
                          value={editDraft.instagram_url}
                          onChange={(e) => setEditDraft((d) => ({ ...d, instagram_url: e.target.value }))}
                          className="h-11 rounded-[18px] bg-white/[0.06] px-4 text-[13.5px] text-white placeholder-white/32 outline-none"
                        />
                        <input
                          placeholder="GitHub username"
                          value={editDraft.github_url}
                          onChange={(e) => setEditDraft((d) => ({ ...d, github_url: e.target.value }))}
                          className="h-11 rounded-[18px] bg-white/[0.06] px-4 text-[13.5px] text-white placeholder-white/32 outline-none"
                        />
                        <input
                          placeholder="Discord handle"
                          value={editDraft.discord_id}
                          onChange={(e) => setEditDraft((d) => ({ ...d, discord_id: e.target.value }))}
                          className="h-11 rounded-[18px] bg-white/[0.06] px-4 text-[13.5px] text-white placeholder-white/32 outline-none"
                        />
                      </div>

                      <div className="flex items-center justify-between rounded-[20px] bg-white/[0.04] px-4 py-3">
                        <div>
                          <p className="text-[13.5px] font-medium text-white">Private Profile</p>
                          <p className="text-[11.5px] text-white/42">Hide your posts and library from other users</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditDraft((d) => ({ ...d, privacy_mode: !d.privacy_mode }))}
                          className={cn(
                            'relative h-6 w-11 rounded-full transition-colors cursor-pointer',
                            editDraft.privacy_mode ? 'bg-[#5eead4]' : 'bg-white/[0.15]'
                          )}
                        >
                          <span
                            className={cn(
                              'absolute top-0.5 h-5 w-5 rounded-full bg-[#09090b] transition-transform',
                              editDraft.privacy_mode ? 'left-[22px]' : 'left-0.5'
                            )}
                          />
                        </button>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center justify-end gap-2.5 bg-white/[0.02] px-6 py-4">
                      <button
                        type="button"
                        onClick={() => setEditOpen(false)}
                        className="h-10 rounded-full bg-white/[0.07] px-5 text-[13px] font-semibold text-white/80 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingEdit}
                        className="flex h-10 items-center gap-2 rounded-full bg-white px-6 text-[13px] font-semibold text-[#09090b] disabled:opacity-50 cursor-pointer"
                      >
                        {savingEdit ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save changes'}
                      </button>
                    </div>
                  </motion.form>
                </div>
              )}
            </AnimatePresence>,
            document.body
          )}

          {/* Banner Picker Modal */}
          {createPortal(
            <AnimatePresence>
              {bannerMenuOpen && (
                <div className="fixed inset-0 z-[100020] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xl font-sans">
                  <div className="absolute inset-0" onClick={() => setBannerMenuOpen(false)} />
                  <motion.div
                    initial={{ scale: 0.96, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.96, opacity: 0 }}
                    className="relative z-10 w-full max-w-md space-y-4 rounded-[30px] bg-[#101015]/95 p-6 text-white shadow-2xl"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-[18px] font-semibold">Edit Cover</h3>
                      <button
                        type="button"
                        onClick={() => setBannerMenuOpen(false)}
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-white/60 hover:text-white cursor-pointer"
                      >
                        <KagemiIcon name="close" size={14} />
                      </button>
                    </div>
                    <input ref={bannerInputRef} type="file" accept="image/*" className="hidden" onChange={handleBannerUpload} />
                    <button
                      type="button"
                      disabled={uploadingBanner}
                      onClick={() => bannerInputRef.current?.click()}
                      className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-white text-[13.5px] font-semibold text-[#09090b] cursor-pointer"
                    >
                      {uploadingBanner ? <Loader2 className="h-4 w-4 animate-spin" /> : <><KagemiIcon name="upload" size={15} /><span>Upload image</span></>}
                    </button>
                    <div className="grid grid-cols-2 gap-2.5">
                      {COVER_PRESETS.map((url) => (
                        <button
                          key={url}
                          type="button"
                          onClick={() => handleSelectBannerPreset(url)}
                          className="aspect-[16/7] overflow-hidden rounded-[14px] bg-black/40 transition-transform hover:scale-[1.03] cursor-pointer"
                        >
                          <img src={url} alt="" className="h-full w-full object-cover" />
                        </button>
                      ))}
                    </div>
                    {profile.banner_url && (
                      <button
                        type="button"
                        onClick={() => handleSelectBannerPreset(null)}
                        className="h-10 w-full rounded-full bg-rose-500/15 text-[13px] font-semibold text-rose-300 hover:bg-rose-500/25 cursor-pointer"
                      >
                        Remove cover
                      </button>
                    )}
                  </motion.div>
                </div>
              )}
            </AnimatePresence>,
            document.body
          )}

          {/* Followers / Following Modal */}
          {createPortal(
            <AnimatePresence>
              {connectionsModal && (
                <div className="fixed inset-0 z-[100020] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xl font-sans overscroll-contain">
                  <div className="absolute inset-0" onClick={() => setConnectionsModal(null)} />
                  <motion.div
                    initial={{ scale: 0.96, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.96, opacity: 0 }}
                    className="relative z-10 w-full max-w-sm space-y-4 rounded-[30px] bg-[#101015]/95 p-6 text-white shadow-2xl"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-[18px] font-semibold capitalize">{connectionsModal}</h3>
                      <button
                        type="button"
                        onClick={() => setConnectionsModal(null)}
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-white/60 hover:text-white cursor-pointer"
                      >
                        <KagemiIcon name="close" size={14} />
                      </button>
                    </div>
                    <div className="max-h-72 space-y-1.5 overflow-y-auto overscroll-contain custom-scrollbar">
                      {connectionsLoading ? (
                        <div className="flex items-center justify-center py-10 text-white/45">
                          <Loader2 className="h-5 w-5 animate-spin text-[#f87171]" />
                        </div>
                      ) : connectionsList.length === 0 ? (
                        <p className="py-10 text-center text-[13px] text-white/42">
                          No {connectionsModal} yet.
                        </p>
                      ) : (
                        connectionsList.map((u) => (
                          <Link
                            key={u.id}
                            href={`/profile/${u.username || u.id}`}
                            onClick={() => setConnectionsModal(null)}
                            className="flex items-center gap-3 rounded-[18px] p-2 hover:bg-white/[0.07]"
                          >
                            <ProfileAvatar profile={u} className="h-10 w-10 shrink-0 rounded-full" />
                            <div className="min-w-0">
                              <p className="truncate text-[13.5px] font-semibold text-white">
                                {getDisplayName(u)}
                              </p>
                              <UserTitleBadge user={u} variant="bracket" />
                            </div>
                          </Link>
                        ))
                      )}
                    </div>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>,
            document.body
          )}

          {/* Report Modal */}
          {createPortal(
            <AnimatePresence>
              {reportOpen && (
                <div className="fixed inset-0 z-[100020] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xl font-sans">
                  <div className="absolute inset-0" onClick={() => setReportOpen(false)} />
                  <motion.form
                    onSubmit={handleSubmitReport}
                    initial={{ scale: 0.96, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.96, opacity: 0 }}
                    className="relative z-10 w-full max-w-sm space-y-4 rounded-[28px] bg-[#101015]/95 p-6 text-white shadow-2xl"
                  >
                    <h3 className="text-[18px] font-semibold">Report {displayName}</h3>
                    <textarea
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value)}
                      placeholder="Describe the issue..."
                      rows={3}
                      required
                      className="w-full rounded-[18px] bg-white/[0.06] p-3.5 text-[13.5px] text-white outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setReportOpen(false)}
                        className="h-9 rounded-full bg-white/[0.07] px-4 text-[12.5px] font-semibold text-white/75 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={reportBusy}
                        className="h-9 rounded-full bg-rose-500 px-5 text-[12.5px] font-semibold text-white cursor-pointer"
                      >
                        {reportBusy ? 'Submitting...' : 'Submit report'}
                      </button>
                    </div>
                  </motion.form>
                </div>
              )}
            </AnimatePresence>,
            document.body
          )}
        </>
      )}
    </div>
  );
}
