'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import ImageCropper from '@/components/AI/ImageCropper';
import { MoeAPI } from '@/lib/moeApi';
import { AnimeService } from '@/lib/api';
import { playGummyTap } from '@/lib/audioManager';
import { cn } from '@/lib/utils';

interface ExploreImageSearchProps {
  onClose: () => void;
  onSelectTitle: (title: string) => void;
}

const formatTime = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

export default function ExploreImageSearch({ onClose, onSelectTitle }: ExploreImageSearchProps) {
  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rawSrc, setRawSrc] = useState<string | null>(null);
  const [isCropping, setIsCropping] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [matches, setMatches] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Please choose a valid image file.');
      return;
    }
    const url = URL.createObjectURL(file);
    setRawSrc(url);
    setPreviewUrl(url);
    setSelectedFile(file);
    setIsCropping(false);
    setError(null);
    setMatches([]);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files?.[0]) handleFile(e.dataTransfer.files[0]);
  };

  const runScan = async () => {
    if (!selectedFile) return;
    playGummyTap();
    setScanning(true);
    setError(null);
    try {
      const moeRes = await MoeAPI.searchByImage(selectedFile, { anilistInfo: true });
      if (moeRes.error) throw new Error(moeRes.error);
      if (!moeRes.result?.length) throw new Error('No matching anime scenes found.');

      const unique = moeRes.result
        .filter(
          (r: any, idx: number, arr: any[]) =>
            arr.findIndex((x: any) => x.anilist?.id === r.anilist?.id) === idx
        )
        .slice(0, 5);

      const mapped = await Promise.all(
        unique.map(async (res: any) => {
          const info = res.anilist || {};
          const title = info?.title?.english || info?.title?.romaji || info?.title?.native || 'Unknown';
          let targetUrl = '';
          let image = res.image;
          let displayTitle = title;

          try {
            const found = await AnimeService.search(title, 1);
            const first = found?.results?.[0];
            if (first?.id) {
              displayTitle = first.title || title;
              image = first.poster || res.image;
              targetUrl = `/watch/${first.id}?ep=${res.episode}&t=${Math.floor(res.from)}`;
            }
          } catch {
            // Keep trace.moe metadata
          }

          return {
            title: displayTitle,
            image,
            episode: res.episode,
            similarity: Math.round(res.similarity * 100),
            timeStr: formatTime(res.from),
            targetUrl: targetUrl || (info?.id ? `/watch/${info.id}?ep=${res.episode}&t=${Math.floor(res.from)}` : ''),
          };
        })
      );

      setMatches(mapped);
    } catch (err: any) {
      setError(err?.message || 'Scene recognition failed. Try a clearer frame.');
    } finally {
      setScanning(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: -8, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -8, scale: 0.985 }}
      transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
      className="w-full rounded-[32px] bg-[#141418] p-5 text-left sm:p-7"
      style={{ boxShadow: '0 24px 64px rgba(0, 0, 0, 0.45)' }}
    >
      {/* Header */}
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#2dd4bf]/15 text-[#5eead4]">
            <KagemiIcon name="scan" size={20} />
          </div>
          <div>
            <h3 className="text-[16px] font-semibold leading-snug text-white">Scene Search</h3>
            <p className="text-[13px] text-zinc-400">
              Drop a screenshot to find the anime, episode, and timestamp
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            playGummyTap();
            onClose();
          }}
          aria-label="Close scene search"
          className="exp-press flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-zinc-300 hover:bg-white/12 hover:text-white"
        >
          <KagemiIcon name="close" size={16} />
        </button>
      </div>

      {isCropping && rawSrc ? (
        <ImageCropper
          imageSrc={rawSrc}
          onCropComplete={(file, url) => {
            setSelectedFile(file);
            setPreviewUrl(url);
            setIsCropping(false);
            setMatches([]);
          }}
          onCancel={() => setIsCropping(false)}
        />
      ) : (
        <div className="space-y-4">
          {!previewUrl ? (
            <div
              role="button"
              tabIndex={0}
              onClick={() => fileRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') fileRef.current?.click();
              }}
              onDragEnter={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={cn(
                'flex h-40 w-full cursor-pointer flex-col items-center justify-center gap-2.5 rounded-[26px] transition-all',
                dragActive ? 'bg-[#2dd4bf]/15 scale-[1.005]' : 'bg-white/[0.04] hover:bg-white/[0.07]'
              )}
            >
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
              />
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/[0.07] text-[#5eead4]">
                <KagemiIcon name="upload" size={22} />
              </div>
              <p className="text-[14.5px] font-medium text-zinc-100">Drop screenshot or click to upload</p>
              <p className="text-[12.5px] text-zinc-500">PNG, JPG, or WebP frame</p>
            </div>
          ) : (
            <div className="relative overflow-hidden rounded-[26px] bg-black/50">
              <div className="flex h-48 w-full items-center justify-center p-2">
                <img src={previewUrl} alt="Scene preview" className="max-h-44 max-w-full rounded-2xl object-contain" />
              </div>
              <div className="absolute right-3 top-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsCropping(true)}
                  className="exp-press inline-flex h-8 items-center gap-1.5 rounded-full bg-black/75 px-3 text-[12px] font-medium text-white backdrop-blur-md hover:bg-black"
                >
                  <KagemiIcon name="crop" size={14} />
                  <span>Crop</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewUrl(null);
                    setSelectedFile(null);
                    setRawSrc(null);
                    setMatches([]);
                    setError(null);
                  }}
                  aria-label="Remove image"
                  className="exp-press flex h-8 w-8 items-center justify-center rounded-full bg-black/75 text-white backdrop-blur-md hover:bg-black"
                >
                  <KagemiIcon name="close" size={14} />
                </button>
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={runScan}
              disabled={!selectedFile || scanning}
              className={cn(
                'exp-press inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full text-[14px] font-semibold',
                !selectedFile || scanning
                  ? 'cursor-not-allowed bg-white/[0.06] text-zinc-500'
                  : 'bg-white text-[#09090b] hover:bg-zinc-200'
              )}
            >
              <KagemiIcon name={scanning ? 'refresh' : 'bolt'} size={17} className={scanning ? 'animate-spin' : ''} />
              <span>{scanning ? 'Scanning frame...' : 'Identify scene'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="exp-press h-11 rounded-full bg-white/[0.06] px-5 text-[13.5px] font-medium text-zinc-300 hover:bg-white/12 hover:text-white"
            >
              Back
            </button>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-2xl bg-white/[0.05] px-4 py-3 text-[13px] text-[#f3e6cc]">
              <KagemiIcon name="alert" size={16} />
              <span>{error}</span>
            </div>
          )}

          {matches.length > 0 && (
            <div className="space-y-2 pt-2">
              <p className="px-1 text-[12.5px] font-medium text-zinc-400">
                {matches.length} scene matches found
              </p>
              <div className="space-y-2">
                {matches.map((m, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-3 rounded-[22px] bg-white/[0.04] p-2.5 transition-colors hover:bg-white/[0.07]"
                  >
                    <img
                      src={m.image}
                      alt={m.title}
                      className="h-14 w-20 shrink-0 rounded-2xl object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14.5px] font-semibold text-white">{m.title}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12.5px] text-zinc-400">
                        <span className="font-medium text-[#5eead4]">{m.similarity}% match</span>
                        <span>·</span>
                        <span>Ep {m.episode}</span>
                        <span>·</span>
                        <span>{m.timeStr}</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {m.targetUrl && (
                        <Link
                          href={m.targetUrl}
                          className="exp-press inline-flex h-9 items-center gap-1 rounded-full bg-[#f3e6cc] px-4 text-[13px] font-semibold text-[#161412]"
                        >
                          <span>Watch</span>
                          <KagemiIcon name="arrow-up-right" size={14} />
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectTitle(m.title)}
                        className="exp-press h-9 rounded-full bg-white/[0.08] px-3.5 text-[12.5px] font-medium text-zinc-200 hover:bg-white/14"
                      >
                        Search
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </motion.div>
  );
}
