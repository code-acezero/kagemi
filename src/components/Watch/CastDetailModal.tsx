'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import { playTapSound } from '@/lib/audioManager';
import { cn, getWatchRoute } from '@/lib/utils';

export interface CastModalData {
  id?: string | number;
  name: string;
  character?: string | null;
  role?: string | null;
  image?: string | null;
  profileLarge?: string | null;
  department?: string | null;
  popularity?: number | string | null;
  mediaType?: 'anime' | 'movie' | 'drama' | 'tv';
  voiceActor?: {
    id?: string | number;
    name: string;
    poster?: string | null;
    language?: string | null;
  } | null;
}

interface CastDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: CastModalData | null;
}

interface MediaNode {
  id: number | string;
  title?: {
    english?: string | null;
    romaji?: string | null;
    native?: string | null;
  } | null;
  coverImage?: {
    large?: string | null;
    medium?: string | null;
  } | null;
  format?: string | null;
  mediaType?: 'movie' | 'tv' | 'drama' | 'anime' | null;
  startDate?: {
    year?: number | null;
  } | null;
}

interface FullCharacterData {
  id: number | string;
  name: { full: string; native?: string | null; alternative?: string[] | null };
  image: { large?: string | null; medium?: string | null };
  description?: string | null;
  gender?: string | null;
  dateOfBirth?: { year?: number | null; month?: number | null; day?: number | null } | null;
  age?: string | null;
  bloodType?: string | null;
  favourites?: number | null;
  media?: {
    edges?: Array<{ characterRole?: string | null; node: MediaNode }>;
  };
}

interface FullVoiceArtistData {
  id: number | string;
  name: { full: string; native?: string | null; alternative?: string[] | null };
  languageV2?: string | null;
  image: { large?: string | null; medium?: string | null };
  description?: string | null;
  gender?: string | null;
  dateOfBirth?: { year?: number | null; month?: number | null; day?: number | null } | null;
  age?: string | number | null;
  yearsActive?: number[] | null;
  homeTown?: string | null;
  bloodType?: string | null;
  favourites?: number | null;
  primaryOccupations?: string[] | null;
  isLiveAction?: boolean;
  characters?: {
    edges?: Array<{
      role?: string | null;
      mediaType?: 'movie' | 'tv' | 'drama' | 'anime';
      node: {
        id: number | string;
        name: { full: string; native?: string | null; alternative?: string[] | null };
        image?: { large?: string | null; medium?: string | null } | null;
        description?: string | null;
        gender?: string | null;
        age?: string | null;
        bloodType?: string | null;
        favourites?: number | null;
        dateOfBirth?: { year?: number | null; month?: number | null; day?: number | null } | null;
      };
      media?: MediaNode[];
    }>;
  };
}

function cleanAniListDescription(text?: string | null): string[] {
  if (!text) return [];
  const cleaned = text
    .replace(/~!([\s\S]*?)!~/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  return cleaned
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function formatBirthday(
  dob?: { year?: number | null; month?: number | null; day?: number | null } | null
): string | null {
  if (!dob || (!dob.month && !dob.day)) return null;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = dob.month ? months[dob.month - 1] : '';
  const d = dob.day ? `${dob.day}` : '';
  const y = dob.year ? `, ${dob.year}` : '';
  return `${m} ${d}${y}`.trim();
}

// Instant client-side dossier cache so reopening/switching characters takes 0ms
const clientDossierCache = new Map<string, { character: FullCharacterData | null; voiceArtist: FullVoiceArtistData | null }>();

export default function CastDetailModal({ isOpen, onClose, data }: CastDetailModalProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'character' | 'voiceArtist'>('character');
  const [loading, setLoading] = useState(false);
  const [fullChar, setFullChar] = useState<FullCharacterData | null>(null);
  const [fullStaff, setFullStaff] = useState<FullVoiceArtistData | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  const isLiveAction = Boolean(
    data?.mediaType === 'movie' ||
      data?.mediaType === 'drama' ||
      data?.department === 'Acting' ||
      (!data?.voiceActor && data?.character)
  );

  useEffect(() => {
    if (!isOpen || !data) {
      setFullChar(null);
      setFullStaff(null);
      setActiveTab('character');
      return;
    }

    setActiveTab(isLiveAction ? 'voiceArtist' : 'character');
    let active = true;
    setLoading(true);

    const isActorOnly = isLiveAction && !data.voiceActor;
    const params = [
      data.id && !isActorOnly ? `characterId=${encodeURIComponent(data.id)}` : '',
      data.character
        ? `characterName=${encodeURIComponent(data.character)}`
        : !isActorOnly && data.name
          ? `characterName=${encodeURIComponent(data.name)}`
          : '',
      isActorOnly && data.id
        ? `staffId=${encodeURIComponent(data.id)}`
        : data.voiceActor?.id
          ? `staffId=${encodeURIComponent(data.voiceActor.id)}`
          : '',
      isActorOnly && data.name
        ? `staffName=${encodeURIComponent(data.name)}`
        : data.voiceActor?.name
          ? `staffName=${encodeURIComponent(data.voiceActor.name)}`
          : '',
      data.mediaType ? `mediaType=${encodeURIComponent(data.mediaType)}` : '',
    ]
      .filter(Boolean)
      .join('&');

    // Instant 0ms render from client cache when previously viewed
    const memHit = clientDossierCache.get(params);
    if (memHit) {
      if (memHit.character) setFullChar(memHit.character);
      if (memHit.voiceArtist) setFullStaff(memHit.voiceArtist);
      setLoading(false);
      return;
    }

    fetch(`/api/anime/character-details?${params}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((result) => {
        if (!active || !result) return;
        clientDossierCache.set(params, {
          character: result.character || null,
          voiceArtist: result.voiceArtist || null,
        });
        if (result.character) setFullChar(result.character);
        if (result.voiceArtist) setFullStaff(result.voiceArtist);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, data, isLiveAction]);

  if (!isOpen || !data || !mounted) return null;

  const hasVoiceArtist = Boolean(data.voiceActor?.name || fullStaff?.name?.full || isLiveAction);
  const isCharacterView = activeTab === 'character' || !hasVoiceArtist;

  const charImage =
    fullChar?.image?.large ||
    fullChar?.image?.medium ||
    data.profileLarge ||
    data.image ||
    '/images/placeholder-no-img.jpg';
  const charName = fullChar?.name?.full || data.character || data.name;
  const charNative = fullChar?.name?.native;
  const charRole = data.role || (isLiveAction ? 'Character' : 'Main');
  const charFavorites =
    fullChar?.favourites ?? (typeof data.popularity === 'number' ? data.popularity : null);
  const charBirthday = formatBirthday(fullChar?.dateOfBirth);
  const charMeta = [
    charBirthday,
    fullChar?.age ? `Age ${fullChar.age}` : null,
    fullChar?.gender,
    fullChar?.bloodType ? `Blood ${fullChar.bloodType}` : null,
  ].filter(Boolean) as string[];
  const charBio = cleanAniListDescription(fullChar?.description);
  const charMedia = fullChar?.media?.edges || [];

  const vaImage =
    fullStaff?.image?.large ||
    fullStaff?.image?.medium ||
    (isLiveAction ? data.profileLarge || data.image : data.voiceActor?.poster) ||
    '/images/no-avatar.png';
  const vaName =
    fullStaff?.name?.full ||
    (isLiveAction ? data.name : data.voiceActor?.name) ||
    'Voice Artist';
  const vaNative = fullStaff?.name?.native;
  const vaLanguage =
    fullStaff?.languageV2 ||
    (isLiveAction ? data.department || 'Acting' : data.voiceActor?.language || 'Japanese');
  const vaBirthday = formatBirthday(fullStaff?.dateOfBirth);
  const vaMeta = [
    vaLanguage,
    vaBirthday,
    fullStaff?.age ? `Age ${fullStaff.age}` : null,
    fullStaff?.homeTown,
  ].filter(Boolean) as string[];
  const vaBio = cleanAniListDescription(fullStaff?.description);
  const vaRoles = fullStaff?.characters?.edges || [];

  const handleSelectRoleCharacter = (edge: any) => {
    playTapSound();
    const roleChar = edge.node;
    const mediaNodes: MediaNode[] = edge.media || [];
    setFullChar({
      id: roleChar.id,
      name: roleChar.name || { full: 'Character' },
      image: roleChar.image || {},
      description: roleChar.description || null,
      gender: roleChar.gender,
      dateOfBirth: roleChar.dateOfBirth,
      age: roleChar.age,
      bloodType: roleChar.bloodType,
      favourites: roleChar.favourites,
      media: {
        edges: mediaNodes.map((m) => ({ characterRole: edge.role, node: m })),
      },
    });
    setActiveTab('character');

    if (roleChar.id && !roleChar.description && !isLiveAction) {
      fetch(`/api/anime/character-details?characterId=${roleChar.id}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((res) => {
          if (res?.character) setFullChar(res.character);
        })
        .catch(() => {});
    }
  };

  const handlePlayMedia = (mediaNode: MediaNode) => {
    playTapSound();
    onClose();
    const mediaId = mediaNode?.id;
    if (!mediaId) return;
    const title = mediaNode.title?.english || mediaNode.title?.romaji || undefined;
    if (
      isLiveAction ||
      mediaNode.mediaType === 'movie' ||
      mediaNode.mediaType === 'drama' ||
      mediaNode.mediaType === 'tv'
    ) {
      const isMovie = mediaNode.mediaType === 'movie' || mediaNode.format === 'MOVIE';
      router.push(isMovie ? `/movies-watch/${mediaId}` : `/drama-watch/${mediaId}`);
    } else {
      router.push(getWatchRoute(String(mediaId), undefined, 'anime', title));
    }
  };

  return createPortal(
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-[100020] flex items-end justify-center bg-black/75 p-0 backdrop-blur-xl sm:items-center sm:p-5 font-sans"
      >
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.96 }}
          transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="relative flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[32px] bg-[#111116]/[0.97] text-white shadow-[0_32px_90px_rgba(0,0,0,0.88)] sm:max-h-[82vh] sm:rounded-[32px]"
        >
          {/* Mobile handle */}
          <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-white/20 sm:hidden" />

          {/* Header Bar */}
          <div className="flex shrink-0 items-center justify-between gap-3 px-5 pb-3 pt-4 sm:px-6 sm:pt-5">
            {hasVoiceArtist ? (
              <div className="flex items-center gap-0.5 rounded-full bg-white/[0.06] p-1">
                <button
                  type="button"
                  onClick={() => {
                    playTapSound();
                    setActiveTab('character');
                  }}
                  className={cn(
                    'flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition-colors cursor-pointer',
                    isCharacterView
                      ? 'bg-white text-[#09090b]'
                      : 'text-white/62 hover:text-white'
                  )}
                >
                  <KagemiIcon name="user" size={14} active={isCharacterView} />
                  <span>Character</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playTapSound();
                    setActiveTab('voiceArtist');
                  }}
                  className={cn(
                    'flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition-colors cursor-pointer',
                    !isCharacterView
                      ? 'bg-white text-[#09090b]'
                      : 'text-white/62 hover:text-white'
                  )}
                >
                  <KagemiIcon name="mic" size={14} active={!isCharacterView} />
                  <span>{isLiveAction ? 'Actor' : 'Voice Artist'}</span>
                </button>
              </div>
            ) : (
              <span className="text-[15px] font-semibold text-white">Character Profile</span>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.07] text-white/75 transition-colors hover:bg-white/[0.15] hover:text-white cursor-pointer"
            >
              <KagemiIcon name="close" size={16} />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="custom-scrollbar flex-1 space-y-6 overflow-y-auto px-5 pb-6 pt-2 sm:px-6">
            {isCharacterView ? (
              <>
                {/* Character Identity Row */}
                <div className="flex items-start gap-4 sm:gap-5">
                  <div className="h-36 w-28 shrink-0 overflow-hidden rounded-[20px] bg-white/[0.05] shadow-[0_18px_44px_rgba(0,0,0,0.6)] sm:h-48 sm:w-36">
                    <img
                      src={charImage}
                      alt={charName}
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        e.currentTarget.src = '/images/placeholder-no-img.jpg';
                      }}
                    />
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] font-medium text-white/58">
                      <span className="font-semibold capitalize text-white/90">{charRole}</span>
                      {charFavorites !== null && charFavorites !== undefined && charFavorites > 0 && (
                        <span className="inline-flex items-center gap-1 font-semibold text-[#f3e6cc] tabular-nums">
                          ·
                          <KagemiIcon name="star" size={12} active className="text-[#f3e6cc]" />
                          <span>{charFavorites.toLocaleString()}</span>
                        </span>
                      )}
                    </div>

                    <h2 className="pb-0.5 text-[22px] sm:text-[28px] font-semibold leading-[1.12] tracking-tight text-white">
                      {charName}
                    </h2>
                    {charNative && (
                      <p className="-mt-1 text-[13.5px] text-white/46">{charNative}</p>
                    )}

                    {charMeta.length > 0 && (
                      <p className="text-[13px] text-white/55">{charMeta.join(' · ')}</p>
                    )}

                    {hasVoiceArtist && (
                      <button
                        type="button"
                        onClick={() => {
                          playTapSound();
                          setActiveTab('voiceArtist');
                        }}
                        className="group mt-2 flex w-full items-center justify-between gap-3 rounded-[20px] bg-white/[0.055] p-2.5 text-left transition-colors hover:bg-white/[0.1] cursor-pointer"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <img
                            src={vaImage}
                            alt={vaName}
                            className="h-11 w-11 shrink-0 rounded-full object-cover bg-white/[0.08]"
                            onError={(e) => {
                              e.currentTarget.src = '/images/no-avatar.png';
                            }}
                          />
                          <div className="min-w-0">
                            <span className="block text-[11.5px] text-white/45">
                              Voiced by · {vaLanguage}
                            </span>
                            <span className="block truncate text-[14px] font-semibold text-white">
                              {vaName}
                            </span>
                          </div>
                        </div>
                        <KagemiIcon
                          name="chevron-right"
                          size={16}
                          className="shrink-0 text-white/35 transition-transform group-hover:translate-x-0.5 group-hover:text-white"
                        />
                      </button>
                    )}
                  </div>
                </div>

                {/* Bio */}
                {loading && charBio.length === 0 ? (
                  <p className="text-[13.5px] text-white/42">Loading profile...</p>
                ) : charBio.length > 0 ? (
                  <div className="space-y-2.5">
                    <h3 className="text-[15px] font-semibold text-white">About</h3>
                    <div className="space-y-2 text-[14px] leading-relaxed text-white/70">
                      {charBio.slice(0, 4).map((p, i) => (
                        <p key={i}>{p}</p>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-[13.5px] text-white/42">
                    No biography listed for this character yet.
                  </p>
                )}

                {/* Appearances */}
                {charMedia.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-[15px] font-semibold text-white">Appearances</h3>
                      <span className="text-[12.5px] font-medium text-white/42 tabular-nums">
                        {charMedia.length}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {charMedia.slice(0, 8).map((edge, idx) => {
                        const node = edge.node;
                        const t =
                          node.title?.english || node.title?.romaji || node.title?.native || 'Title';
                        const img =
                          node.coverImage?.large ||
                          node.coverImage?.medium ||
                          '/images/no-poster.png';
                        return (
                          <button
                            key={`${node.id}-${idx}`}
                            type="button"
                            onClick={() => handlePlayMedia(node)}
                            className="group flex items-center gap-3 rounded-[20px] bg-white/[0.045] p-2.5 text-left transition-colors hover:bg-white/[0.1] cursor-pointer"
                          >
                            <img
                              src={img}
                              alt={t}
                              className="h-14 w-10 shrink-0 rounded-[12px] object-cover bg-white/[0.06]"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[13.5px] font-semibold text-white">
                                {t}
                              </p>
                              <p className="mt-0.5 truncate text-[12px] text-white/45">
                                {[node.startDate?.year, edge.characterRole?.toLowerCase()]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            </div>
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-white transition-colors group-hover:bg-white group-hover:text-[#09090b]">
                              <KagemiIcon name="play" size={12} active />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <>
                {/* Voice Artist Identity Row */}
                <div className="flex items-start gap-4 sm:gap-5">
                  <div className="h-36 w-28 shrink-0 overflow-hidden rounded-[20px] bg-white/[0.05] shadow-[0_18px_44px_rgba(0,0,0,0.6)] sm:h-48 sm:w-36">
                    <img
                      src={vaImage}
                      alt={vaName}
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        e.currentTarget.src = '/images/no-avatar.png';
                      }}
                    />
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-x-2.5 text-[12.5px] font-medium text-white/58">
                      <span className="font-semibold text-white/90">
                        {isLiveAction ? 'Actor' : 'Voice Artist'}
                      </span>
                      {fullStaff?.favourites ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-[#f3e6cc] tabular-nums">
                          ·
                          <KagemiIcon name="star" size={12} active className="text-[#f3e6cc]" />
                          <span>{fullStaff.favourites.toLocaleString()}</span>
                        </span>
                      ) : null}
                    </div>

                    <h2 className="pb-0.5 text-[22px] sm:text-[28px] font-semibold leading-[1.12] tracking-tight text-white">
                      {vaName}
                    </h2>
                    {vaNative && (
                      <p className="-mt-1 text-[13.5px] text-white/46">{vaNative}</p>
                    )}
                    {vaMeta.length > 0 && (
                      <p className="text-[13px] text-white/55">{vaMeta.join(' · ')}</p>
                    )}
                  </div>
                </div>

                {loading && vaBio.length === 0 ? (
                  <p className="text-[13.5px] text-white/42">Loading biography...</p>
                ) : vaBio.length > 0 ? (
                  <div className="space-y-2.5">
                    <h3 className="text-[15px] font-semibold text-white">About</h3>
                    <div className="space-y-2 text-[14px] leading-relaxed text-white/70">
                      {vaBio.slice(0, 4).map((p, i) => (
                        <p key={i}>{p}</p>
                      ))}
                    </div>
                  </div>
                ) : null}

                {vaRoles.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-[15px] font-semibold text-white">Notable Roles</h3>
                      <span className="text-[12.5px] font-medium text-white/42 tabular-nums">
                        {vaRoles.length}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {vaRoles.slice(0, 10).map((edge, idx) => {
                        const rc = edge.node;
                        const rcImg =
                          rc.image?.large || rc.image?.medium || '/images/placeholder-no-img.jpg';
                        const show = edge.media?.[0];
                        const showTitle =
                          show?.title?.english || show?.title?.romaji || '';
                        return (
                          <button
                            key={`${rc.id}-${idx}`}
                            type="button"
                            onClick={() => handleSelectRoleCharacter(edge)}
                            className="group flex items-center gap-3 rounded-[20px] bg-white/[0.045] p-2.5 text-left transition-colors hover:bg-white/[0.1] cursor-pointer"
                          >
                            <img
                              src={rcImg}
                              alt={rc.name.full}
                              className="h-14 w-10 shrink-0 rounded-[12px] object-cover bg-white/[0.06]"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[13.5px] font-semibold text-white">
                                {rc.name.full}
                              </p>
                              {showTitle && (
                                <p className="mt-0.5 truncate text-[12px] text-white/45">
                                  {showTitle}
                                </p>
                              )}
                            </div>
                            <KagemiIcon
                              name="chevron-right"
                              size={15}
                              className="shrink-0 text-white/30 group-hover:text-white"
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body
  );
}
