'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import { ExploreItem, REALM_LABELS } from '@/lib/exploreEngine';
import {
  isExploreSaved,
  recordExploreInteraction,
  subscribeExploreState,
  toggleExploreSaved,
} from '@/lib/exploreTaste';
import { playGummyTap } from '@/lib/audioManager';
import { toast } from '@/lib/toast';

interface ExploreSpotlightProps {
  items: ExploreItem[];
}

export default function ExploreSpotlight({ items }: ExploreSpotlightProps) {
  const [index, setIndex] = useState(0);
  const [saved, setSaved] = useState(false);

  const safeItems = items.filter((it) => it && it.poster);
  const current = safeItems[index % Math.max(1, safeItems.length)];

  useEffect(() => {
    setIndex(0);
  }, [safeItems.length]);

  useEffect(() => {
    if (!current) return;
    setSaved(isExploreSaved(current.key));
    return subscribeExploreState(() => {
      setSaved(isExploreSaved(current.key));
    });
  }, [current]);

  if (!current) return null;

  const isReader = current.realm === 'manga';
  const meta: string[] = [REALM_LABELS[current.realm]];
  if (current.year) meta.push(String(current.year));
  if (current.score && current.score > 0) meta.push(current.score.toFixed(1));

  const handleSave = () => {
    playGummyTap();
    const next = toggleExploreSaved(current);
    setSaved(next);
    toast[next ? 'success' : 'info'](next ? 'Saved' : 'Removed');
  };

  return (
    <section
      aria-label="Featured"
      className="relative min-h-[260px] w-full overflow-hidden rounded-[32px] bg-[#121216] sm:min-h-[340px] sm:rounded-[38px] lg:min-h-[380px]"
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={current.key}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.55, ease: [0.32, 0.72, 0, 1] }}
          className="absolute inset-0"
        >
          <img
            src={current.backdrop || current.poster}
            alt=""
            aria-hidden="true"
            className="h-full w-full object-cover object-center opacity-70"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, rgba(9,9,11,0.94) 0%, rgba(9,9,11,0.72) 42%, rgba(9,9,11,0.16) 80%, rgba(9,9,11,0.08) 100%)',
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(9,9,11,0) 40%, rgba(9,9,11,0.88) 100%)',
            }}
          />
        </motion.div>
      </AnimatePresence>

      <div className="relative z-10 flex min-h-[260px] flex-col justify-end p-7 sm:min-h-[340px] sm:p-11 lg:min-h-[380px] lg:p-14">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <AnimatePresence mode="wait">
            <motion.div
              key={current.key}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.36, ease: [0.32, 0.72, 0, 1] }}
              className="max-w-xl space-y-2.5"
            >
              <p className="text-[13px] font-medium text-zinc-300/90">
                {meta.join(' · ')}
              </p>

              <h2 className="pb-1 text-[32px] font-semibold leading-[1.15] tracking-tight text-white sm:text-[42px] lg:text-[48px]">
                {current.title}
              </h2>

              {current.overview && (
                <p className="line-clamp-2 max-w-lg text-[15px] leading-[1.58] text-zinc-300/85">
                  {current.overview}
                </p>
              )}

              <div className="flex items-center gap-2.5 pt-3">
                <Link
                  href={current.href}
                  onClick={() => {
                    playGummyTap();
                    recordExploreInteraction(current);
                  }}
                  className="exp-press inline-flex h-11 items-center gap-2 rounded-full bg-white px-6 text-[14.5px] font-semibold text-[#09090b] hover:bg-zinc-200"
                >
                  <KagemiIcon name={isReader ? 'manga' : 'play'} size={16} active cutoutColor="#ffffff" />
                  <span>{isReader ? 'Read' : 'Watch'}</span>
                </Link>

                <button
                  type="button"
                  onClick={handleSave}
                  aria-label={saved ? 'Remove from saved' : 'Save'}
                  className="exp-press flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-md"
                  style={{
                    backgroundColor: saved ? '#f3e6cc' : 'rgba(255,255,255,0.12)',
                    color: saved ? '#161412' : '#fafafa',
                  }}
                >
                  <KagemiIcon name="bookmark" size={17} active={saved} cutoutColor={saved ? '#f3e6cc' : '#09090b'} />
                </button>
              </div>
            </motion.div>
          </AnimatePresence>

          {/* Subtle Next/Prev controls instead of cramped pill dashes */}
          {safeItems.length > 1 && (
            <div className="flex items-center gap-2 self-start sm:self-end">
              <button
                type="button"
                onClick={() => {
                  playGummyTap();
                  setIndex((p) => (p - 1 + safeItems.length) % safeItems.length);
                }}
                aria-label="Previous"
                className="exp-press flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur-md hover:bg-white/18"
              >
                <KagemiIcon name="chevron-left" size={16} />
              </button>
              <button
                type="button"
                onClick={() => {
                  playGummyTap();
                  setIndex((p) => (p + 1) % safeItems.length);
                }}
                aria-label="Next"
                className="exp-press flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur-md hover:bg-white/18"
              >
                <KagemiIcon name="chevron-right" size={16} />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
