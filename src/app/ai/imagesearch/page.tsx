'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { MoeAPI } from '@/lib/moeApi';
import { AnimeService } from '@/lib/api';
import { playTapSound } from '@/lib/audioManager';
import { cn } from '@/lib/utils';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import Footer from '@/components/Anime/Footer';
import ImageCropper, {
  detectAnimeScene,
  createCroppedImage,
} from '@/components/AI/ImageCropper';

const formatTime = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

interface ScanMatch {
  id: string | number;
  matchedId: string | null;
  title: string;
  secondaryTitle: string;
  poster: string;
  sceneImage: string;
  videoPreview?: string;
  episode: number | null;
  from: number;
  to: number;
  similarity: number;
  targetUrl: string;
  timeStr: string;
  timeEndStr: string;
  type: string;
  year: string;
  episodesCount: number | null;
  rating: string;
  filename: string;
}

export default function ImageSearchPage() {
  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Crop states
  const [rawImageSrc, setRawImageSrc] = useState<string | null>(null);
  const [isCropping, setIsCropping] = useState(false);
  const [initialCropBox, setInitialCropBox] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);

  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<ScanMatch[]>([]);
  const [error, setError] = useState<string | null>(null);

  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = 'Visual Scanner | Kagemi';
    }
  }, []);

  // Global clipboard paste support (Ctrl+V / Cmd+V any anime screenshot)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') setDragActive(true);
    else if (e.type === 'dragleave') setDragActive(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (e.target.files && e.target.files[0]) {
      handleFile(e.target.files[0]);
    }
  };

  const handleFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Please upload an image file (PNG, JPG, or WebP).');
      return;
    }

    const rawUrl = URL.createObjectURL(file);
    setRawImageSrc(rawUrl);
    setPreviewUrl(rawUrl);
    setSelectedFile(file);
    setIsCropping(false);
    setError(null);
    setResults([]);

    // Automatically detect letterbox borders & reframe the anime scene
    const img = new Image();
    img.onload = async () => {
      try {
        const scene = detectAnimeScene(img);
        if (scene && scene.hasLetterbox) {
          const { croppedFile, croppedUrl } = await createCroppedImage(
            img,
            scene,
            file.name
          );
          setSelectedFile(croppedFile);
          setPreviewUrl(croppedUrl);
          setInitialCropBox({ x: scene.x, y: scene.y, w: scene.w, h: scene.h });
        } else if (scene) {
          setInitialCropBox({ x: scene.x, y: scene.y, w: scene.w, h: scene.h });
        } else {
          setInitialCropBox({ x: 0, y: 0, w: 100, h: 100 });
        }
      } catch (err) {
        console.warn('Auto crop failed:', err);
      }
    };
    img.src = rawUrl;
  };

  const handleCropComplete = (croppedFile: File, croppedUrl: string) => {
    setSelectedFile(croppedFile);
    setPreviewUrl(croppedUrl);
    setIsCropping(false);
    setResults([]);
  };

  const handleClear = () => {
    playTapSound();
    setPreviewUrl(null);
    setSelectedFile(null);
    setRawImageSrc(null);
    setIsCropping(false);
    setResults([]);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const doSearch = async () => {
    if (!selectedFile) return;
    playTapSound();
    setLoading(true);
    setError(null);
    try {
      const moeRes = await MoeAPI.searchByImage(selectedFile, {
        anilistInfo: true,
      });
      if (moeRes.error) throw new Error(moeRes.error);
      if (!moeRes.result || moeRes.result.length === 0) {
        throw new Error('No matching scenes found.');
      }

      const uniqueResults = moeRes.result
        .filter(
          (r: any, idx: number, arr: any[]) =>
            arr.findIndex((x: any) => (x.anilist as any)?.id === (r.anilist as any)?.id) ===
            idx
        )
        .slice(0, 5);

      const mappedResults: ScanMatch[] = await Promise.all(
        uniqueResults.map(async (res: any) => {
          const anilistInfo = res.anilist as any;
          const romajiTitle = anilistInfo?.title?.romaji || '';
          const englishTitle = anilistInfo?.title?.english || '';
          const nativeTitle = anilistInfo?.title?.native || '';
          const primaryTitle =
            englishTitle || romajiTitle || nativeTitle || 'Unknown Anime';
          const secondaryTitle =
            englishTitle && romajiTitle && englishTitle !== romajiTitle
              ? romajiTitle
              : nativeTitle || '';

          let matchedId: string | null = null;
          let displayTitle = primaryTitle;
          let poster = res.image;
          let animeType = '';
          let year = '';
          let episodesCount: number | null = null;
          let rating = '';
          let targetUrl = '';

          try {
            const anikotoRes = await AnimeService.search(
              primaryTitle || romajiTitle,
              1
            );
            if (
              anikotoRes &&
              anikotoRes.results &&
              anikotoRes.results.length > 0
            ) {
              const top = anikotoRes.results[0];
              matchedId = top.id;
              displayTitle = top.title || primaryTitle;
              poster = top.poster || res.image;
              animeType = top.type || '';
              year = top.year ? String(top.year) : '';
              episodesCount =
                top.episodesCount || (top.episodes as any)?.eps || null;
              rating =
                top.rating || top.score ? String(top.score || top.rating) : '';
              targetUrl = `/watch/${matchedId}?ep=${res.episode}&t=${Math.floor(
                res.from
              )}`;
            }
          } catch {}

          return {
            id: matchedId || anilistInfo?.id,
            matchedId,
            title: displayTitle,
            secondaryTitle,
            poster,
            sceneImage: res.image,
            videoPreview: res.video,
            episode: res.episode ?? null,
            from: res.from,
            to: res.to,
            similarity: Math.round(res.similarity * 100),
            targetUrl,
            timeStr: formatTime(res.from),
            timeEndStr: res.to ? formatTime(res.to) : '',
            type: animeType,
            year,
            episodesCount,
            rating,
            filename: res.filename || '',
          };
        })
      );

      setResults(mappedResults);
    } catch (err: any) {
      setError(err.message || 'Image search failed. Please try another frame.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#09090b] text-white font-sans safe-top overflow-x-clip">
      <div className="w-full flex-1 px-3 pb-28 pt-5 sm:px-5 space-y-6">
        {/* ── 1. Symmetrical Header Lockup (aligned flush with TopNav px-3 sm:px-5) ── */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <KagemiIcon
              name="scan"
              size={40}
              active
              className="shrink-0 text-white"
            />
            <div className="flex min-w-0 flex-col justify-center">
              <h1 className="truncate pb-0.5 text-[24px] sm:text-[28px] font-semibold leading-[1.08] tracking-tight text-white">
                Visual Scanner
              </h1>
              <p className="mt-0.5 truncate text-[12.5px] leading-none text-white/48">
                Find the exact anime scene &amp; timestamp
              </p>
            </div>
          </div>

          {results.length > 0 && (
            <span className="shrink-0 rounded-full bg-white/[0.07] px-3.5 py-1.5 text-[13px] font-semibold text-white/85 tabular-nums">
              {results.length} {results.length === 1 ? 'match' : 'matches'}
            </span>
          )}
        </header>

        {/* ── 2. Full-Width Equal-Height Split Workspace (aligned flush with TopNav edges) ── */}
        <div className="grid w-full grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch lg:gap-6">
          {/* Left Column: Upload & Crop Studio */}
          <div className="flex flex-col lg:col-span-5">
            <div className="flex h-full flex-col rounded-[32px] bg-white/[0.035] p-5 sm:p-6">
              {isCropping && rawImageSrc ? (
                <ImageCropper
                  imageSrc={rawImageSrc}
                  initialCropBox={initialCropBox}
                  embedded
                  onCropComplete={handleCropComplete}
                  onCancel={() => setIsCropping(false)}
                />
              ) : (
                <div className="flex flex-1 flex-col gap-4">
                  {!previewUrl ? (
                    <div
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          fileInputRef.current?.click();
                        }
                      }}
                      onDragEnter={handleDrag}
                      onDragLeave={handleDrag}
                      onDragOver={handleDrag}
                      onDrop={handleDrop}
                      onClick={() => fileInputRef.current?.click()}
                      className={cn(
                        'group relative flex aspect-video w-full cursor-pointer flex-col items-center justify-center gap-3 overflow-hidden rounded-[24px] px-5 text-center transition-all duration-300 outline-none',
                        dragActive
                          ? 'bg-white/[0.11] scale-[1.012]'
                          : 'bg-white/[0.04] hover:bg-white/[0.07]'
                      )}
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        className="hidden"
                        accept="image/*"
                        onChange={handleChange}
                      />

                      {/* Subtle crimson → purple ambient halo on hover/drag */}
                      <span
                        aria-hidden="true"
                        className={cn(
                          'pointer-events-none absolute h-44 w-44 rounded-full blur-[64px] transition-opacity duration-500',
                          dragActive ? 'opacity-25' : 'opacity-0 group-hover:opacity-[0.14]'
                        )}
                        style={{
                          background: 'radial-gradient(circle, #c8102e 0%, #9333ea 65%, transparent 100%)',
                        }}
                      />

                      {/* Minimal rounded viewfinder corner reticles (zero full wireframe box) */}
                      <span aria-hidden="true" className="pointer-events-none absolute left-4 top-4 h-5 w-5 rounded-tl-[8px] border-l-2 border-t-2 border-white/20 transition-colors group-hover:border-white/40" />
                      <span aria-hidden="true" className="pointer-events-none absolute right-4 top-4 h-5 w-5 rounded-tr-[8px] border-r-2 border-t-2 border-white/20 transition-colors group-hover:border-white/40" />
                      <span aria-hidden="true" className="pointer-events-none absolute bottom-4 left-4 h-5 w-5 rounded-bl-[8px] border-b-2 border-l-2 border-white/20 transition-colors group-hover:border-white/40" />
                      <span aria-hidden="true" className="pointer-events-none absolute bottom-4 right-4 h-5 w-5 rounded-br-[8px] border-b-2 border-r-2 border-white/20 transition-colors group-hover:border-white/40" />

                      <span
                        className={cn(
                          'relative z-10 flex h-14 w-14 items-center justify-center rounded-full transition-all duration-300',
                          dragActive
                            ? 'bg-white text-[#09090b] scale-110'
                            : 'bg-white/[0.09] text-white/85 group-hover:bg-white/[0.15] group-hover:text-white'
                        )}
                      >
                        <KagemiIcon name="upload" size={26} active={dragActive} />
                      </span>
                      <div className="relative z-10">
                        <p className="text-[16px] font-semibold leading-tight text-white">
                          {dragActive ? 'Release to upload' : 'Drop or paste a frame'}
                        </p>
                        <p className="mt-1 text-[12.5px] text-white/48">
                          PNG, JPG, or WebP · Click or Ctrl+V
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="group/preview relative aspect-video w-full overflow-hidden rounded-[24px] bg-black/75">
                      <img
                        src={previewUrl}
                        alt="Uploaded screenshot preview"
                        className="h-full w-full object-contain transition-transform duration-500 group-hover/preview:scale-[1.03]"
                      />
                      <div className="absolute inset-0 flex items-center justify-center gap-2.5 bg-black/45 opacity-0 backdrop-blur-[3px] transition-opacity duration-200 group-hover/preview:opacity-100">
                        <button
                          type="button"
                          onClick={() => {
                            playTapSound();
                            setIsCropping(true);
                          }}
                          className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-5 text-[13.5px] font-semibold text-[#09090b] transition-transform hover:bg-white/90 active:scale-95 cursor-pointer"
                        >
                          <KagemiIcon name="crop" size={16} active />
                          <span>Crop</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleClear}
                          className="inline-flex h-10 items-center gap-2 rounded-full bg-black/65 px-5 text-[13.5px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-[#b91c1c] active:scale-95 cursor-pointer"
                        >
                          <KagemiIcon name="close" size={15} />
                          <span>Clear</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Primary Action CTA */}
                  <button
                    type="button"
                    onClick={doSearch}
                    disabled={!previewUrl || loading}
                    className={cn(
                      'flex h-12 w-full items-center justify-center gap-2.5 rounded-full text-[15px] font-semibold transition-all duration-200 cursor-pointer',
                      !previewUrl || loading
                        ? 'bg-white/[0.07] text-white/45 cursor-not-allowed'
                        : 'bg-white text-[#09090b] hover:bg-white/90 active:scale-[0.985]'
                    )}
                  >
                    {loading ? (
                      <>
                        <svg
                          viewBox="0 0 24 24"
                          className="h-4.5 w-4.5 animate-spin"
                          style={{ animationDuration: '0.8s' }}
                          aria-hidden="true"
                        >
                          <circle
                            cx="12"
                            cy="12"
                            r="9"
                            fill="none"
                            stroke="rgba(255,255,255,0.22)"
                            strokeWidth="2.8"
                          />
                          <path
                            d="M12 3 A9 9 0 0 1 21 12"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.8"
                            strokeLinecap="round"
                          />
                        </svg>
                        <span>Scanning scene...</span>
                      </>
                    ) : (
                      <>
                        <KagemiIcon name="scan" size={18} active={Boolean(previewUrl)} />
                        <span>Scan scene</span>
                      </>
                    )}
                  </button>

                  {previewUrl && !loading && (
                    <div className="flex items-center justify-center gap-4 pt-0.5 sm:hidden">
                      <button
                        type="button"
                        onClick={() => setIsCropping(true)}
                        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-white/65 hover:text-white cursor-pointer"
                      >
                        <KagemiIcon name="crop" size={15} />
                        <span>Crop frame</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleClear}
                        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#f87171] hover:text-[#fca5a5] cursor-pointer"
                      >
                        <KagemiIcon name="close" size={14} />
                        <span>Clear</span>
                      </button>
                    </div>
                  )}

                  {error && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="flex items-center justify-center gap-2 rounded-[20px] bg-[#b91c1c]/15 px-4 py-3 text-center text-[13px] font-medium text-[#fca5a5]"
                    >
                      <KagemiIcon name="alert" size={16} className="shrink-0" />
                      <span>{error}</span>
                    </motion.div>
                  )}

                  {/* Integrated quiet tip at bottom of left card so both columns match height */}
                  <p className="mt-auto pt-1 text-[12.5px] leading-relaxed text-white/40">
                    Tip: Crop out black bars and focus on the character for the highest
                    match accuracy.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Scan Matches */}
          <div className="flex flex-col lg:col-span-7">
            <div className="flex h-full min-h-[260px] flex-col rounded-[32px] bg-white/[0.025] p-5 sm:p-6 lg:min-h-[420px]">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="text-[19px] sm:text-[21px] font-semibold leading-tight text-white">
                  Matches
                </h2>
                <span className="text-[13px] font-medium text-white/42 tabular-nums">
                  {loading
                    ? 'Analyzing frame'
                    : `${results.length} ${results.length === 1 ? 'result' : 'results'}`}
                </span>
              </div>

              {/* Empty State with compact container-less 3-step guide */}
              {!results.length && !loading && (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 py-8 text-center lg:py-12">
                  <KagemiIcon
                    name="camera"
                    size={44}
                    className="text-white/22"
                  />
                  <div>
                    <p className="text-[17px] font-semibold text-white/80">
                      Ready to scan
                    </p>
                    <p className="mx-auto mt-1 max-w-sm text-[13px] leading-relaxed text-white/44">
                      Add any anime screenshot to identify the title, episode, and exact
                      timestamp.
                    </p>
                  </div>

                  {/* Sleek container-less 3-step flow */}
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 text-[12.5px] font-medium text-white/48">
                    <span className="inline-flex items-center gap-1.5">
                      <KagemiIcon name="upload" size={14} className="text-[#f3e6cc]/80" />
                      <span>Drop or paste</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <KagemiIcon name="crop" size={14} className="text-[#f3e6cc]/80" />
                      <span>Auto-crop borders</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <KagemiIcon name="play" size={13} active className="text-[#f3e6cc]/80" />
                      <span>Jump to episode</span>
                    </span>
                  </div>
                </div>
              )}

              {/* Loading State (smooth crimson → purple ring, zero pulsing dots) */}
              {loading && (
                <div className="flex flex-1 flex-col items-center justify-center gap-4 py-16 text-center">
                  <div className="relative flex h-20 w-20 items-center justify-center">
                    <svg
                      viewBox="0 0 64 64"
                      className="h-20 w-20 animate-spin"
                      style={{ animationDuration: '1.1s' }}
                      aria-hidden="true"
                    >
                      <defs>
                        <linearGradient id="scanRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="#c8102e" />
                          <stop offset="55%" stopColor="#db2777" />
                          <stop offset="100%" stopColor="#9333ea" />
                        </linearGradient>
                      </defs>
                      <circle
                        cx="32"
                        cy="32"
                        r="26"
                        fill="none"
                        stroke="rgba(255,255,255,0.08)"
                        strokeWidth="4"
                      />
                      <path
                        d="M32 6 A26 26 0 0 1 58 32"
                        fill="none"
                        stroke="url(#scanRingGrad)"
                        strokeWidth="4"
                        strokeLinecap="round"
                      />
                    </svg>
                    <KagemiIcon
                      name="scan"
                      size={24}
                      active
                      className="absolute text-white"
                    />
                  </div>
                  <div>
                    <p className="text-[16px] font-semibold text-white">
                      Matching scene frames
                    </p>
                    <p className="mt-1 text-[13px] text-white/45">
                      Comparing visual fingerprints...
                    </p>
                  </div>
                </div>
              )}

              {/* Results List */}
              {results.length > 0 && !loading && (
                <div className="flex flex-col gap-4">
                  <AnimatePresence initial={false}>
                    {results.map((res, i) => (
                      <motion.article
                        key={`${res.id}-${i}`}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          delay: i * 0.055,
                          duration: 0.28,
                          ease: [0.32, 0.72, 0, 1],
                        }}
                        className="group flex flex-col gap-4 rounded-[26px] bg-white/[0.035] p-4 transition-colors duration-200 hover:bg-white/[0.06] sm:p-5"
                      >
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                          {/* Poster */}
                          <div className="relative aspect-[3/4] w-24 shrink-0 overflow-hidden rounded-[18px] bg-[#141419] sm:w-28">
                            <img
                              src={res.poster || res.sceneImage}
                              alt={res.title}
                              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                            />
                            <span
                              className={cn(
                                'absolute left-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums leading-tight shadow-md',
                                res.similarity >= 85
                                  ? 'bg-white text-[#09090b]'
                                  : res.similarity >= 75
                                    ? 'bg-[#f3e6cc] text-[#09090b]'
                                    : 'bg-black/75 text-white backdrop-blur-md'
                              )}
                            >
                              {res.similarity}%
                            </span>
                          </div>

                          {/* Core Info */}
                          <div className="flex min-w-0 flex-1 flex-col gap-2.5">
                            <div>
                              <h3 className="line-clamp-1 text-[18px] sm:text-[20px] font-semibold leading-snug text-white">
                                {res.title}
                              </h3>
                              {res.secondaryTitle && (
                                <p className="mt-0.5 line-clamp-1 text-[13px] text-white/45">
                                  {res.secondaryTitle}
                                </p>
                              )}
                            </div>

                            {/* Quiet container-less metadata row */}
                            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[13px] text-white/70">
                              {res.episode !== null && (
                                <span className="inline-flex items-center gap-1.5 font-medium text-white/90">
                                  <KagemiIcon name="tv" size={14} className="text-white/55" />
                                  <span>Episode {res.episode}</span>
                                </span>
                              )}
                              {res.timeStr && (
                                <span className="inline-flex items-center gap-1.5 tabular-nums">
                                  <KagemiIcon name="clock" size={14} className="text-white/45" />
                                  <span>
                                    {res.timeStr}
                                    {res.timeEndStr ? ` – ${res.timeEndStr}` : ''}
                                  </span>
                                </span>
                              )}
                              {res.year && (
                                <span className="inline-flex items-center gap-1.5 tabular-nums">
                                  <KagemiIcon name="calendar" size={14} className="text-white/45" />
                                  <span>{res.year}</span>
                                </span>
                              )}
                              {res.type && (
                                <span className="inline-flex items-center gap-1.5">
                                  <KagemiIcon name="layers" size={14} className="text-white/45" />
                                  <span>{res.type}</span>
                                </span>
                              )}
                              {res.rating && (
                                <span className="inline-flex items-center gap-1 font-medium text-[#f3e6cc] tabular-nums">
                                  <KagemiIcon name="star" size={13} active className="text-[#f3e6cc]" />
                                  <span>{res.rating}</span>
                                </span>
                              )}
                            </div>

                            {/* Smooth crimson → purple match confidence bar */}
                            <div className="flex items-center gap-3 pt-0.5">
                              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
                                <div
                                  className="h-full rounded-full transition-all duration-500"
                                  style={{
                                    width: `${Math.max(4, Math.min(100, res.similarity))}%`,
                                    background:
                                      res.similarity >= 85
                                        ? 'linear-gradient(90deg, #c8102e 0%, #db2777 55%, #9333ea 100%)'
                                        : 'rgba(255,255,255,0.55)',
                                  }}
                                />
                              </div>
                              <span className="shrink-0 text-[12px] font-medium text-white/50 tabular-nums">
                                {res.similarity}% match
                              </span>
                            </div>

                            {res.filename && (
                              <p
                                className="truncate text-[11.5px] text-white/30"
                                title={res.filename}
                              >
                                {res.filename}
                              </p>
                            )}

                            {/* Actions */}
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                              {res.targetUrl ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    playTapSound();
                                    router.push(res.targetUrl);
                                  }}
                                  className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-5 text-[13.5px] font-semibold text-[#09090b] transition-transform hover:bg-white/90 active:scale-95 cursor-pointer"
                                >
                                  <KagemiIcon name="play" size={14} active />
                                  <span>Play episode {res.episode ?? ''}</span>
                                </button>
                              ) : (
                                <span className="inline-flex h-9 items-center rounded-full bg-white/[0.05] px-4 text-[12.5px] font-medium text-white/40">
                                  Not in catalog
                                </span>
                              )}

                              {res.matchedId && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    playTapSound();
                                    router.push(`/anime/${res.matchedId}`);
                                  }}
                                  className="inline-flex h-10 items-center gap-1 rounded-full bg-white/[0.07] px-4 text-[13.5px] font-medium text-white/85 transition-colors hover:bg-white/[0.13] hover:text-white active:scale-95 cursor-pointer"
                                >
                                  <span>Overview</span>
                                  <KagemiIcon name="chevron-right" size={14} className="text-white/50" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Desktop Exact Scene Frame Preview */}
                          {res.sceneImage && (
                            <div className="hidden w-44 shrink-0 flex-col gap-1.5 xl:flex">
                              <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-white/48">
                                <KagemiIcon name="check" size={12} strokeWidth={2.8} className="text-[#f3e6cc]" />
                                <span>Matched frame</span>
                              </span>
                              <div className="relative aspect-video w-full overflow-hidden rounded-[16px] bg-black/75">
                                <img
                                  src={res.sceneImage}
                                  alt="Matched scene frame"
                                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                                />
                                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/85 via-black/40 to-transparent px-2.5 pb-1.5 pt-5 text-[11px] font-medium text-white/85 tabular-nums">
                                  <span>{res.timeStr}</span>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Mobile / Tablet Scene Frame */}
                        {res.sceneImage && (
                          <div className="flex flex-col gap-1.5 xl:hidden">
                            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-white/48">
                              <KagemiIcon name="check" size={12} strokeWidth={2.8} className="text-[#f3e6cc]" />
                              <span>Matched frame · {res.timeStr}</span>
                            </span>
                            <div className="relative aspect-video w-full max-w-md overflow-hidden rounded-[18px] bg-black/75">
                              <img
                                src={res.sceneImage}
                                alt="Matched scene frame"
                                className="h-full w-full object-cover"
                              />
                            </div>
                          </div>
                        )}
                      </motion.article>
                    ))}
                  </AnimatePresence>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <Footer compact hideAds />
    </div>
  );
}
