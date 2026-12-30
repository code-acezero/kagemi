'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import {
  ReaderTopBar,
  ReaderChapterEnd,
  ReaderBottomDock,
  ReaderSpinner,
} from '@/components/Manga/ReaderChrome';
import { ChapterPagesResult, ReadingChapter } from '@/lib/manga';
import { getLanguageMeta } from '@/lib/translator';
import { cn } from '@/lib/utils';
import { useUserData } from '@/context/UserDataContext';
import { playTapSound } from '@/lib/audioManager';
import Footer from '@/components/Anime/Footer';

export default function MangaReaderPage() {
  const { saveReadingProgress } = useUserData();
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();

  const id = params?.id as string;
  const chapterId = params?.chapterId as string;
  const lang = searchParams?.get('lang') || 'en';

  const [seriesTitle, setSeriesTitle] = useState<string>('');
  const [pagesData, setPagesData] = useState<ChapterPagesResult | null>(null);
  const [chapters, setChapters] = useState<ReadingChapter[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [readingMode, setReadingMode] = useState<'webtoon' | 'single'>('webtoon');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const controlsTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedKeyRef = useRef<string>('');

  useEffect(() => {
    if (!id) return;
    async function loadSeriesInfo() {
      try {
        const res = await fetch(`/api/manga/details?id=${encodeURIComponent(id)}`);
        if (res.ok) {
          const json = await res.json();
          if (json.data?.title) setSeriesTitle(json.data.title);
        }
      } catch {}
    }
    loadSeriesInfo();
  }, [id]);

  useEffect(() => {
    if (!chapterId) return;
    let isSubscribed = true;
    async function loadPages() {
      setLoading(true);
      try {
        const res = await fetch(`/api/manga/pages?chapterId=${encodeURIComponent(chapterId)}`);
        if (res.ok) {
          const json = await res.json();
          if (isSubscribed && json.data) {
            setPagesData(json.data);
            setCurrentPage(1);
          }
        }
      } catch (err) {
        console.error('Failed to load chapter pages:', err);
      } finally {
        if (isSubscribed) setLoading(false);
      }
    }
    loadPages();
    return () => {
      isSubscribed = false;
    };
  }, [chapterId]);

  useEffect(() => {
    if (!id) return;
    async function loadChapters() {
      try {
        const res = await fetch(`/api/manga/chapters?id=${encodeURIComponent(id)}&order=asc`);
        if (res.ok) {
          const json = await res.json();
          if (json.data) {
            const allChaps: ReadingChapter[] = json.data;
            const langChaps = allChaps.filter(
              (c) => (c.language || 'en').toLowerCase() === lang.toLowerCase()
            );
            setChapters(langChaps.length > 0 ? langChaps : allChaps);
          }
        }
      } catch {}
    }
    loadChapters();
  }, [id, lang]);

  const toggleFullscreen = () => {
    playTapSound();
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const handleMouseMove = () => {
    setShowControls((prev) => (prev ? prev : true));
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = setTimeout(() => {
      setShowControls(false);
    }, 4500);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'd') {
        if (readingMode === 'single') {
          setCurrentPage((p) => Math.min(pagesData?.pages.length || 1, p + 1));
        }
      } else if (e.key === 'ArrowLeft' || e.key === 'a') {
        if (readingMode === 'single') {
          setCurrentPage((p) => Math.max(1, p - 1));
        }
      } else if (e.key === 'f') {
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pagesData, readingMode]);

  const currentIndex = chapters.findIndex((c) => c.id === chapterId);
  const currentChapter = chapters[currentIndex] || chapters.find((c) => c.id === chapterId);
  const currentChapterNum = currentChapter?.chapter || '1';
  const prevChapter = currentIndex > 0 ? chapters[currentIndex - 1] : null;
  const nextChapter =
    currentIndex >= 0 && currentIndex < chapters.length - 1
      ? chapters[currentIndex + 1]
      : null;

  const totalPages = pagesData?.pages.length || 0;
  const langMeta = getLanguageMeta(lang);

  useEffect(() => {
    if (!id || !chapterId || !pagesData) return;
    const chapNum = parseFloat(currentChapterNum) || 1;
    const totalChaptersCount = chapters.length > 0 ? chapters.length : undefined;
    const isAtLastChapter = !nextChapter && chapters.length > 0;
    const isCompleted =
      isAtLastChapter && (currentPage >= (totalPages || 1) || readingMode === 'webtoon');

    const saveKey = `${id}|${chapterId}|${currentPage}|${totalPages}|${isCompleted}`;
    if (lastSavedKeyRef.current === saveKey) return;
    lastSavedKeyRef.current = saveKey;

    saveReadingProgress({
      manga_id: id,
      title: seriesTitle || 'Manga',
      cover_image: pagesData.pages?.[0] || '',
      chapter_id: chapterId,
      chapter_number: chapNum,
      chapter_title: currentChapter?.title || `Chapter ${currentChapterNum}`,
      page_progress: currentPage,
      total_pages: totalPages || 1,
      total_chapters: totalChaptersCount,
      is_completed: isCompleted,
      media_type: 'manga',
    }).catch(() => {});
  }, [
    id,
    chapterId,
    seriesTitle,
    currentChapterNum,
    currentChapter?.title,
    currentPage,
    pagesData,
    totalPages,
    chapters.length,
    nextChapter,
    readingMode,
    saveReadingProgress,
  ]);

  const handleImageError = (
    e: React.SyntheticEvent<HTMLImageElement, Event>,
    originalUrl: string
  ) => {
    const img = e.currentTarget;
    if (!img.src.includes('/api/proxy')) {
      img.src = `/api/proxy?url=${encodeURIComponent(originalUrl)}`;
    }
  };

  const goChapter = (chapId: string) =>
    router.push(`/manga/read/${id}/${chapId}?lang=${lang}`);

  return (
    <div
      onMouseMove={handleMouseMove}
      className="flex min-h-screen w-full flex-col bg-[#09090b] text-white font-sans select-none"
    >
      <ReaderTopBar
        backHref={`/manga/${id}`}
        seriesTitle={seriesTitle || 'Manga'}
        subtitle={`Ch. ${currentChapterNum} · ${langMeta.native} · ${totalPages} pages`}
        currentChapterNum={currentChapterNum}
        chapters={chapters}
        activeChapterId={chapterId}
        onSelectChapter={(c) => goChapter(c.id)}
        hasPrev={Boolean(prevChapter)}
        hasNext={Boolean(nextChapter)}
        onPrevChapter={() => prevChapter && goChapter(prevChapter.id)}
        onNextChapter={() => nextChapter && goChapter(nextChapter.id)}
        visible={showControls}
        rightSlot={
          <>
            <div className="flex items-center gap-0.5 rounded-full bg-white/[0.07] p-1">
              <button
                type="button"
                onClick={() => {
                  playTapSound();
                  setReadingMode('webtoon');
                }}
                className={cn(
                  'flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-colors cursor-pointer',
                  readingMode === 'webtoon'
                    ? 'bg-white text-[#09090b]'
                    : 'text-white/65 hover:text-white'
                )}
              >
                <KagemiIcon name="layers" size={14} active={readingMode === 'webtoon'} />
                <span className="hidden sm:inline">Scroll</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  playTapSound();
                  setReadingMode('single');
                }}
                className={cn(
                  'flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-colors cursor-pointer',
                  readingMode === 'single'
                    ? 'bg-white text-[#09090b]'
                    : 'text-white/65 hover:text-white'
                )}
              >
                <KagemiIcon name="manga" size={14} active={readingMode === 'single'} />
                <span className="hidden sm:inline">Page</span>
              </button>
            </div>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label="Toggle fullscreen"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.07] text-white transition-colors hover:bg-white/[0.14] cursor-pointer"
            >
              <KagemiIcon name={isFullscreen ? 'exit-fullscreen' : 'fullscreen'} size={16} />
            </button>
          </>
        }
      />

      <main className="flex min-h-screen w-full flex-1 flex-col items-center justify-center pb-20 pt-20">
        {loading ? (
          <ReaderSpinner label="Loading chapter pages..." />
        ) : totalPages === 0 ? (
          <div className="flex flex-col items-center gap-2 py-24 text-center">
            <KagemiIcon name="manga" size={40} className="text-white/25" />
            <p className="text-[15px] font-semibold text-white/75">
              No pages available for this chapter
            </p>
          </div>
        ) : readingMode === 'webtoon' ? (
          <div className="flex w-full max-w-3xl flex-col items-center">
            {pagesData?.pages.map((imgUrl, idx) => (
              <div key={idx} className="relative min-h-[260px] w-full bg-[#0c0c10]">
                <img
                  src={imgUrl}
                  alt={`Page ${idx + 1}`}
                  loading={idx < 3 ? 'eager' : 'lazy'}
                  onError={(e) => handleImageError(e, imgUrl)}
                  className="block h-auto w-full select-none"
                />
                <span className="pointer-events-none absolute bottom-2 right-2.5 rounded-full bg-black/70 px-2.5 py-0.5 text-[11px] font-medium text-white/70 backdrop-blur-sm tabular-nums">
                  {idx + 1} / {totalPages}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex w-full max-w-4xl flex-col items-center px-3">
            <div
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const x = e.clientX - rect.left;
                if (x < rect.width / 2) {
                  setCurrentPage((p) => Math.max(1, p - 1));
                } else {
                  setCurrentPage((p) => Math.min(totalPages, p + 1));
                }
              }}
              className="relative max-h-[84vh] cursor-pointer overflow-hidden rounded-[22px] bg-[#0c0c10] shadow-[0_24px_72px_rgba(0,0,0,0.75)]"
            >
              <img
                src={pagesData?.pages[currentPage - 1]}
                alt={`Page ${currentPage}`}
                onError={(e) =>
                  handleImageError(e, pagesData?.pages[currentPage - 1] || '')
                }
                className="mx-auto block max-h-[84vh] w-auto select-none object-contain"
              />
            </div>
            <p className="mt-4 text-[13px] font-medium text-white/50 tabular-nums">
              Page {currentPage} of {totalPages} · Tap sides or use A / D
            </p>
          </div>
        )}

        {!loading && totalPages > 0 && (
          <ReaderChapterEnd
            chapterNum={currentChapterNum}
            chapterTitle={currentChapter?.title}
            seriesTitle={seriesTitle || 'this series'}
            backHref={`/manga/${id}`}
            hasPrev={Boolean(prevChapter)}
            hasNext={Boolean(nextChapter)}
            onPrev={() => prevChapter && goChapter(prevChapter.id)}
            onNext={() => nextChapter && goChapter(nextChapter.id)}
          />
        )}
      </main>

      <ReaderBottomDock
        label={
          readingMode === 'single'
            ? `Page ${currentPage} / ${totalPages}`
            : `Ch. ${currentChapterNum} · ${totalPages}p`
        }
        hasPrev={Boolean(prevChapter)}
        hasNext={Boolean(nextChapter)}
        onPrev={() => prevChapter && goChapter(prevChapter.id)}
        onNext={() => nextChapter && goChapter(nextChapter.id)}
        visible={showControls}
      />

      <Footer compact hideAds />
    </div>
  );
}
