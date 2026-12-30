"use client";

import React, { useState, useRef, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import AvatarCropperModal from '@/components/User/AvatarCropperModal';
import { cn } from '@/lib/utils';
import {
  ANIME_CLAN_EMBLEMS,
  CLAN_EMBLEM_CATEGORIES,
  type ClanEmblem,
} from './emblemManifest';

export { ANIME_CLAN_EMBLEMS, type ClanEmblem };

export const getRandomClanEmblem = (): string => {
  const randomIndex = Math.floor(Math.random() * ANIME_CLAN_EMBLEMS.length);
  return ANIME_CLAN_EMBLEMS[randomIndex].url;
};

interface ClanEmblemModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectEmblem: (url: string) => void;
  currentUrl?: string;
}

const PAGE_SIZE = 60;

export default function ClanEmblemModal({
  isOpen,
  onClose,
  onSelectEmblem,
  currentUrl,
}: ClanEmblemModalProps) {
  const [activeTab, setActiveTab] = useState<'preset' | 'upload'>('preset');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [uploadedImageSrc, setUploadedImageSrc] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Lock background page & IosScrollGlide scrolling while modal is open
  useEffect(() => {
    if (!isOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevDocOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevDocOverflow;
    };
  }, [isOpen]);

  const filteredEmblems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ANIME_CLAN_EMBLEMS.filter((e) => {
      const matchCat = selectedCategory === 'All' || e.category === selectedCategory;
      const matchSearch =
        !q || e.name.toLowerCase().includes(q) || e.category.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [selectedCategory, searchQuery]);

  const displayedEmblems = useMemo(
    () => filteredEmblems.slice(0, visibleCount),
    [filteredEmblems, visibleCount]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result) {
        setUploadedImageSrc(reader.result as string);
      }
    };
    reader.readAsDataURL(file);
  };

  if (!isOpen) return null;

  if (uploadedImageSrc) {
    return (
      <AvatarCropperModal
        isOpen
        imageSrc={uploadedImageSrc}
        activeFrameId="default"
        onClose={() => setUploadedImageSrc(null)}
        onCropComplete={(croppedDataUrl) => {
          onSelectEmblem(croppedDataUrl);
          setUploadedImageSrc(null);
          setActiveTab('preset');
          onClose();
        }}
      />
    );
  }

  const modalContent = (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[100010] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xl font-sans sm:p-6 overscroll-contain"
        data-modal-open="true"
      >
        <div className="absolute inset-0" onClick={onClose} />

        <motion.div
          initial={{ scale: 0.96, opacity: 0, y: 12 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.96, opacity: 0, y: 12 }}
          transition={{ duration: 0.26, ease: [0.32, 0.72, 0, 1] }}
          className="relative z-10 flex h-[84vh] max-h-[700px] w-full max-w-5xl flex-col overflow-hidden rounded-[32px] bg-[#0e0e12]/95 shadow-[0_32px_96px_rgba(0,0,0,0.85)] backdrop-blur-2xl"
        >
          {/* Clean Non-Overlapping Header */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-4 px-5 pt-5 pb-4 sm:px-7 sm:pt-6">
            <div className="flex min-w-0 items-center gap-3.5">
              <KagemiIcon name="shield" size={32} active className="shrink-0 text-[#f3e6cc]" />
              <div className="min-w-0">
                <h3 className="truncate text-[20px] font-semibold leading-tight tracking-tight text-white">
                  Clan Emblem Library
                </h3>
                <p className="text-[12.5px] text-white/45">
                  {ANIME_CLAN_EMBLEMS.length} unique crests
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <div className="flex items-center gap-1 rounded-full bg-white/[0.05] p-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('preset')}
                  className={cn(
                    'rounded-full px-4 py-1.5 text-[12.5px] font-semibold transition-colors cursor-pointer',
                    activeTab === 'preset' ? 'bg-white text-[#09090b]' : 'text-white/55 hover:text-white'
                  )}
                >
                  Presets
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('upload')}
                  className={cn(
                    'flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12.5px] font-semibold transition-colors cursor-pointer',
                    activeTab === 'upload' ? 'bg-white text-[#09090b]' : 'text-white/55 hover:text-white'
                  )}
                >
                  <KagemiIcon name="upload" size={13} /> Upload
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-white/60 transition-colors hover:bg-white/[0.14] hover:text-white cursor-pointer"
              >
                <KagemiIcon name="close" size={16} />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex flex-1 flex-col overflow-hidden md:flex-row">
            {activeTab === 'preset' ? (
              <>
                <div className="flex shrink-0 flex-row gap-1.5 overflow-x-auto overscroll-contain px-5 pb-3 custom-scrollbar md:w-56 md:flex-col md:overflow-x-visible md:overflow-y-auto md:px-5 md:pb-6">
                  {CLAN_EMBLEM_CATEGORIES.map((cat) => {
                    const isSelected = selectedCategory === cat;
                    const count =
                      cat === 'All'
                        ? ANIME_CLAN_EMBLEMS.length
                        : ANIME_CLAN_EMBLEMS.filter((e) => e.category === cat).length;

                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setSelectedCategory(cat);
                          setVisibleCount(PAGE_SIZE);
                        }}
                        className={cn(
                          'flex shrink-0 items-center justify-between gap-2 rounded-full px-3.5 py-2 text-[13px] font-medium transition-colors cursor-pointer md:w-full',
                          isSelected
                            ? 'bg-white text-[#09090b] font-semibold'
                            : 'text-white/58 hover:bg-white/[0.07] hover:text-white'
                        )}
                      >
                        <span className="truncate">{cat}</span>
                        <span
                          className={cn(
                            'text-[11px]',
                            isSelected ? 'text-[#09090b]/65' : 'text-white/35'
                          )}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-1 flex-col overflow-hidden px-5 pb-6 sm:px-6">
                  <div className="relative mb-4 shrink-0">
                    <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/40">
                      <KagemiIcon name="search" size={15} />
                    </span>
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setVisibleCount(PAGE_SIZE);
                      }}
                      placeholder={`Search ${ANIME_CLAN_EMBLEMS.length} crests (e.g. Oni, Dragon, Samurai, Reaper)...`}
                      className="h-11 w-full rounded-full bg-white/[0.05] pl-11 pr-10 text-[13.5px] text-white placeholder-white/35 outline-none transition-colors focus:bg-white/[0.09]"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-white/45 hover:bg-white/10 hover:text-white cursor-pointer"
                      >
                        <KagemiIcon name="close" size={13} />
                      </button>
                    )}
                  </div>

                  <div className="flex-1 overflow-y-auto overscroll-contain pr-1 custom-scrollbar">
                    {filteredEmblems.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center gap-2 text-white/40">
                        <KagemiIcon name="shield" size={28} className="opacity-35" />
                        <p className="text-[13.5px]">No emblems matched your search.</p>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-3 gap-x-4 gap-y-5 px-0.5 pt-1 pb-4 sm:grid-cols-4 lg:grid-cols-5">
                          {displayedEmblems.map((emblem) => {
                            const isSelected = currentUrl === emblem.url;
                            return (
                              <button
                                key={emblem.id}
                                type="button"
                                onClick={() => {
                                  onSelectEmblem(emblem.url);
                                  onClose();
                                }}
                                className="group flex flex-col items-center gap-2 text-center outline-none cursor-pointer"
                              >
                                <div
                                  className={cn(
                                    'relative aspect-square w-full overflow-hidden rounded-[22px] bg-[#08080b] transition-all duration-200',
                                    isSelected
                                      ? 'ring-2 ring-[#f3e6cc] ring-offset-2 ring-offset-[#0e0e12]'
                                      : 'ring-1 ring-white/[0.06] group-hover:ring-white/25 group-hover:shadow-[0_12px_32px_rgba(0,0,0,0.65)]'
                                  )}
                                >
                                  <img
                                    src={emblem.url}
                                    alt={emblem.name}
                                    loading="lazy"
                                    decoding="async"
                                    className="h-full w-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-[1.07]"
                                  />
                                  {isSelected && (
                                    <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#f3e6cc] text-[#161412] shadow-[0_2px_8px_rgba(0,0,0,0.5)]">
                                      <KagemiIcon name="check" size={12} strokeWidth={3} />
                                    </span>
                                  )}
                                </div>
                                <span
                                  className={cn(
                                    'line-clamp-1 w-full px-0.5 text-[11.5px] font-medium transition-colors',
                                    isSelected
                                      ? 'text-[#f3e6cc]'
                                      : 'text-white/55 group-hover:text-white'
                                  )}
                                >
                                  {emblem.name}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {displayedEmblems.length < filteredEmblems.length && (
                          <div className="flex justify-center pt-1 pb-3">
                            <button
                              type="button"
                              onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                              className="h-10 rounded-full bg-white/[0.07] px-6 text-[13px] font-semibold text-[#f3e6cc] transition-colors hover:bg-white/[0.14] cursor-pointer"
                            >
                              Load more ({filteredEmblems.length - displayedEmblems.length} left)
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center p-6">
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  accept="image/*"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="group flex w-full max-w-md flex-col items-center justify-center gap-3 rounded-[28px] bg-white/[0.04] px-8 py-14 text-center transition-colors hover:bg-white/[0.075] cursor-pointer"
                >
                  <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/[0.07] text-[#f3e6cc] transition-transform duration-300 group-hover:scale-105">
                    <KagemiIcon name="upload" size={26} />
                  </span>
                  <div className="space-y-1">
                    <h4 className="text-[16px] font-semibold text-white">
                      Upload a custom emblem
                    </h4>
                    <p className="text-[13px] text-white/48">
                      PNG, JPG, WEBP, or SVG — opens the crop editor right away.
                    </p>
                  </div>
                </button>
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );

  return typeof window !== 'undefined' ? createPortal(modalContent, document.body) : null;
}
