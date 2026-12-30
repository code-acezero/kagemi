'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import {
  ReaderTopBar,
  ReaderChapterEnd,
  ReaderBottomDock,
  ReaderSpinner,
  ReaderChapterRef,
} from '@/components/Manga/ReaderChrome';
import { getLanguageMeta } from '@/lib/translator';
import { cn } from '@/lib/utils';
import { useUserData } from '@/context/UserDataContext';
import { playTapSound } from '@/lib/audioManager';
import Footer from '@/components/Anime/Footer';

type NovelTheme = 'carbon' | 'midnight' | 'sepia' | 'paper';
type NovelFont = 'serif' | 'rounded' | 'sans';

const THEME_STYLES: Record<
  NovelTheme,
  { bg: string; text: string; bar: string; menu: string; light: boolean; label: string }
> = {
  carbon: {
    bg: 'bg-[#09090b]',
    text: 'text-white/90',
    bar: 'bg-[#09090b]/[0.92] text-white',
    menu: 'bg-[#141419]/[0.96] text-white',
    light: false,
    label: 'Carbon',
  },
  midnight: {
    bg: 'bg-[#0b1020]',
    text: 'text-slate-100',
    bar: 'bg-[#0f162c]/[0.92] text-slate-100',
    menu: 'bg-[#141c36]/[0.96] text-slate-100',
    light: false,
    label: 'Night',
  },
  sepia: {
    bg: 'bg-[#f6ebd4]',
    text: 'text-[#35281a]',
    bar: 'bg-[#efe1c2]/[0.94] text-[#35281a]',
    menu: 'bg-[#f9f0dc]/[0.98] text-[#35281a]',
    light: true,
    label: 'Sepia',
  },
  paper: {
    bg: 'bg-[#fafafa]',
    text: 'text-[#18181b]',
    bar: 'bg-white/[0.94] text-[#18181b]',
    menu: 'bg-white/[0.98] text-[#18181b]',
    light: true,
    label: 'Paper',
  },
};

const NOVEL_LANGUAGES = ['en', 'hi', 'bn', 'es', 'fr', 'ja'];

export default function NovelReaderPage() {
  const { saveReadingProgress } = useUserData();
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();

  const id = params?.id as string;
  const chapterId = params?.chapterId as string;
  const initialLang = searchParams?.get('lang') || 'en';

  const [currentLang, setCurrentLang] = useState<string>(initialLang);
  const [seriesTitle, setSeriesTitle] = useState<string>('');
  const [chapterList, setChapterList] = useState<ReaderChapterRef[]>([]);
  const [chapterData, setChapterData] = useState<{
    title: string;
    chapterNumber: string;
    content: string;
    language: string;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [translating, setTranslating] = useState(false);
  const [theme, setTheme] = useState<NovelTheme>('carbon');
  const [fontSize, setFontSize] = useState<number>(18);
  const [fontFamily, setFontFamily] = useState<NovelFont>('serif');
  const [showSettings, setShowSettings] = useState(false);
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const langMenuRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  const lastSavedKeyRef = useRef<string>('');
  const chapterNum = chapterId?.replace(/^chap-/, '') || '1';

  useEffect(() => {
    if (initialLang && initialLang !== currentLang) {
      setCurrentLang(initialLang);
    }
  }, [initialLang, currentLang]);

  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (langMenuRef.current && !langMenuRef.current.contains(target)) {
        setShowLangMenu(false);
      }
      if (settingsRef.current && !settingsRef.current.contains(target)) {
        setShowSettings(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowLangMenu(false);
        setShowSettings(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    const onScroll = () => {
      const total = document.documentElement.scrollHeight - window.innerHeight;
      if (total > 0) setScrollProgress((window.scrollY / total) * 100);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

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
    if (!id) return;
    async function loadChapters() {
      try {
        const res = await fetch(`/api/manga/chapters?id=${encodeURIComponent(id)}`);
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json.data)) setChapterList(json.data);
        }
      } catch {}
    }
    loadChapters();
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let isSubscribed = true;
    async function loadContent() {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/manga/novel-chapter?id=${encodeURIComponent(id)}&chapter=${chapterNum}&lang=${currentLang}`
        );
        if (res.ok) {
          const json = await res.json();
          if (isSubscribed && json.data) setChapterData(json.data);
        }
      } catch (err) {
        console.error('Failed to load novel chapter:', err);
      } finally {
        if (isSubscribed) setLoading(false);
      }
    }
    loadContent();
    return () => {
      isSubscribed = false;
    };
  }, [id, chapterNum, currentLang]);

  useEffect(() => {
    if (!id || !chapterId || !chapterData) return;
    const chapNumber = parseFloat(chapterNum) || 1;
    const maxChap =
      chapterList.length > 0
        ? Math.max(...chapterList.map((c) => parseFloat(c.chapter) || 0))
        : 0;
    const totalChaptersCount =
      maxChap > 0 ? maxChap : chapterList.length > 0 ? chapterList.length : undefined;
    const isAtLastChapter = totalChaptersCount ? chapNumber >= totalChaptersCount : false;
    const isCompleted = isAtLastChapter && scrollProgress >= 85;

    const saveKey = `${id}|${chapterId}|${isCompleted}`;
    if (lastSavedKeyRef.current === saveKey) return;
    lastSavedKeyRef.current = saveKey;

    saveReadingProgress({
      manga_id: id,
      title: seriesTitle || 'Light Novel',
      cover_image: '',
      chapter_id: chapterId,
      chapter_number: chapNumber,
      chapter_title: chapterData.title || `Chapter ${chapterNum}`,
      page_progress: 1,
      total_pages: 1,
      total_chapters: totalChaptersCount,
      is_completed: isCompleted,
      media_type: 'light_novel',
    }).catch(() => {});
  }, [
    id,
    chapterId,
    chapterNum,
    chapterData,
    seriesTitle,
    chapterList,
    scrollProgress,
    saveReadingProgress,
  ]);

  const handleLanguageChange = async (newLang: string) => {
    playTapSound();
    setShowLangMenu(false);
    if (newLang === currentLang) return;
    setCurrentLang(newLang);
    setTranslating(true);
    try {
      const res = await fetch(
        `/api/manga/novel-chapter?id=${encodeURIComponent(id)}&chapter=${chapterNum}&lang=${newLang}`
      );
      if (res.ok) {
        const json = await res.json();
        if (json.data) setChapterData(json.data);
      }
    } catch {}
    finally {
      setTranslating(false);
    }
  };

  const toggleTTS = () => {
    playTapSound();
    if (typeof window === 'undefined') return;
    const synth = window.speechSynthesis;
    if (!synth) return;

    if (isSpeaking) {
      synth.cancel();
      setIsSpeaking(false);
      return;
    }

    if (chapterData?.content) {
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(chapterData.content);
      const langMap: Record<string, string> = {
        hi: 'hi-IN',
        bn: 'bn-BD',
        es: 'es-ES',
        fr: 'fr-FR',
        ja: 'ja-JP',
      };
      utterance.lang = langMap[currentLang] || 'en-US';
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      synth.speak(utterance);
      setIsSpeaking(true);
    }
  };

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const currentTheme = THEME_STYLES[theme];
  const currentNumInt = parseInt(chapterNum, 10) || 1;
  const nextChapterNum = currentNumInt + 1;
  const prevChapterNum = Math.max(1, currentNumInt - 1);
  const hasPrev = prevChapterNum !== currentNumInt;
  const activeMeta = getLanguageMeta(currentLang);
  const fallbackChapters: ReaderChapterRef[] =
    chapterList.length > 0
      ? chapterList
      : Array.from({ length: Math.max(30, currentNumInt + 5) }, (_, i) => ({
          id: `chap-${i + 1}`,
          chapter: String(i + 1),
          title: `Chapter ${i + 1}`,
        }));

  const goChapter = (num: string | number) =>
    router.push(`/novel/read/${id}/chap-${num}?lang=${currentLang}`);

  return (
    <div
      className={cn(
        'relative flex min-h-screen w-full flex-col transition-colors duration-300 font-sans',
        currentTheme.bg,
        currentTheme.text
      )}
    >
      {/* Top Reading Progress Hairline */}
      <div
        className="fixed left-0 top-0 z-[60] h-[2.5px] transition-all duration-150"
        style={{
          width: `${scrollProgress}%`,
          background: 'linear-gradient(90deg, #c8102e 0%, #db2777 55%, #9333ea 100%)',
        }}
      />

      <ReaderTopBar
        backHref={`/manga/${id}`}
        seriesTitle={seriesTitle || 'Light Novel'}
        subtitle={`Ch. ${chapterNum} · ${chapterData?.title || 'Loading...'}`}
        currentChapterNum={chapterNum}
        chapters={fallbackChapters}
        activeChapterId={chapterId}
        onSelectChapter={(c) => goChapter(c.chapter)}
        hasPrev={hasPrev}
        hasNext
        onPrevChapter={() => goChapter(prevChapterNum)}
        onNextChapter={() => goChapter(nextChapterNum)}
        light={currentTheme.light}
        surfaceClass={currentTheme.bar}
        rightSlot={
          <>
            {/* Language Dropdown */}
            <div ref={langMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  playTapSound();
                  setShowLangMenu((v) => !v);
                }}
                className={cn(
                  'flex h-9 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold transition-colors cursor-pointer',
                  currentTheme.light
                    ? 'bg-black/[0.06] hover:bg-black/[0.12]'
                    : 'bg-white/[0.07] hover:bg-white/[0.14]'
                )}
              >
                <KagemiIcon name="globe" size={14} />
                <span>{activeMeta.native}</span>
                <KagemiIcon
                  name="chevron-down"
                  size={12}
                  className={cn('opacity-60 transition-transform duration-200', showLangMenu && 'rotate-180')}
                />
              </button>

              <AnimatePresence>
                {showLangMenu && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.97 }}
                    transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
                    className={cn(
                      'absolute right-0 top-[calc(100%+8px)] z-50 w-48 overflow-hidden rounded-[22px] p-1.5 backdrop-blur-2xl shadow-[0_24px_64px_rgba(0,0,0,0.75)]',
                      currentTheme.menu
                    )}
                  >
                    {NOVEL_LANGUAGES.map((code) => {
                      const meta = getLanguageMeta(code);
                      const isSelected = currentLang.toLowerCase() === code.toLowerCase();
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => handleLanguageChange(code)}
                          className={cn(
                            'flex w-full items-center justify-between rounded-[14px] px-3 py-2 text-left text-[13px] font-medium transition-colors cursor-pointer',
                            isSelected
                              ? currentTheme.light
                                ? 'bg-[#09090b] text-white font-semibold'
                                : 'bg-white text-[#09090b] font-semibold'
                              : currentTheme.light
                                ? 'hover:bg-black/[0.06]'
                                : 'hover:bg-white/[0.08]'
                          )}
                        >
                          <span>{meta.native}</span>
                          {isSelected && <KagemiIcon name="check" size={13} strokeWidth={2.8} />}
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Voice Narration */}
            <button
              type="button"
              onClick={toggleTTS}
              aria-label={isSpeaking ? 'Stop narration' : 'Listen to chapter'}
              className={cn(
                'flex h-9 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold transition-colors cursor-pointer',
                isSpeaking
                  ? 'bg-[#b91c1c] text-white'
                  : currentTheme.light
                    ? 'bg-black/[0.06] hover:bg-black/[0.12]'
                    : 'bg-white/[0.07] hover:bg-white/[0.14]'
              )}
            >
              <KagemiIcon name={isSpeaking ? 'volume-off' : 'volume'} size={15} active={isSpeaking} />
              <span className="hidden sm:inline">{isSpeaking ? 'Stop' : 'Listen'}</span>
            </button>

            {/* Appearance Settings */}
            <div ref={settingsRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  playTapSound();
                  setShowSettings((v) => !v);
                }}
                aria-label="Reading settings"
                className={cn(
                  'flex h-9 w-9 items-center justify-center rounded-full transition-colors cursor-pointer',
                  showSettings
                    ? currentTheme.light
                      ? 'bg-[#09090b] text-white'
                      : 'bg-white text-[#09090b]'
                    : currentTheme.light
                      ? 'bg-black/[0.06] hover:bg-black/[0.12]'
                      : 'bg-white/[0.07] hover:bg-white/[0.14]'
                )}
              >
                <KagemiIcon name="sliders" size={15} />
              </button>

              <AnimatePresence>
                {showSettings && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.97 }}
                    transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
                    className={cn(
                      'absolute right-0 top-[calc(100%+8px)] z-50 flex w-72 flex-col gap-4 rounded-[26px] p-4 backdrop-blur-2xl shadow-[0_24px_64px_rgba(0,0,0,0.78)]',
                      currentTheme.menu
                    )}
                  >
                    <div>
                      <span className="mb-2 block text-[12px] font-semibold opacity-60">
                        Theme
                      </span>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(['carbon', 'midnight', 'sepia', 'paper'] as NovelTheme[]).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setTheme(t)}
                            className={cn(
                              'h-9 rounded-[14px] text-[11.5px] font-semibold transition-all cursor-pointer',
                              t === 'carbon' && 'bg-[#09090b] text-white',
                              t === 'midnight' && 'bg-[#0b1020] text-slate-100',
                              t === 'sepia' && 'bg-[#f6ebd4] text-[#35281a]',
                              t === 'paper' && 'bg-white text-[#18181b]',
                              theme === t && 'scale-105 shadow-[0_0_0_2px_#c8102e]'
                            )}
                          >
                            {THEME_STYLES[t].label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between text-[12px] font-semibold opacity-60">
                        <span>Text size</span>
                        <span className="tabular-nums">{fontSize}px</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setFontSize((s) => Math.max(14, s - 2))}
                          className={cn(
                            'h-9 flex-1 rounded-full text-[13px] font-semibold cursor-pointer',
                            currentTheme.light ? 'bg-black/[0.06]' : 'bg-white/[0.08]'
                          )}
                        >
                          A−
                        </button>
                        <button
                          type="button"
                          onClick={() => setFontSize((s) => Math.min(28, s + 2))}
                          className={cn(
                            'h-9 flex-1 rounded-full text-[13px] font-semibold cursor-pointer',
                            currentTheme.light ? 'bg-black/[0.06]' : 'bg-white/[0.08]'
                          )}
                        >
                          A+
                        </button>
                      </div>
                    </div>

                    <div>
                      <span className="mb-1.5 block text-[12px] font-semibold opacity-60">
                        Font style
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'serif', label: 'Serif' },
                            { id: 'rounded', label: 'Rounded' },
                            { id: 'sans', label: 'Clean' },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setFontFamily(f.id)}
                            className={cn(
                              'h-9 rounded-full text-[12.5px] font-semibold transition-colors cursor-pointer',
                              fontFamily === f.id
                                ? currentTheme.light
                                  ? 'bg-[#09090b] text-white'
                                  : 'bg-white text-[#09090b]'
                                : currentTheme.light
                                  ? 'bg-black/[0.06]'
                                  : 'bg-white/[0.08]'
                            )}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </>
        }
      />

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-24 pt-24 sm:px-6">
        {loading || translating ? (
          <ReaderSpinner
            light={currentTheme.light}
            label={
              translating
                ? `Translating into ${activeMeta.native}...`
                : 'Loading novel chapter...'
            }
          />
        ) : (
          <article className="space-y-6">
            <div className="mb-10 pb-8 text-center">
              <span className="mb-2 block text-[13px] font-medium opacity-55">
                {seriesTitle || 'Light Novel'}
              </span>
              <h1 className="pb-1 text-[28px] sm:text-[34px] font-semibold leading-[1.15] tracking-tight">
                {chapterData?.title || `Chapter ${chapterNum}`}
              </h1>
              <span className="mt-2 inline-flex items-center gap-1.5 text-[12.5px] font-medium opacity-55">
                <KagemiIcon name="globe" size={13} />
                <span>{activeMeta.native}</span>
              </span>
            </div>

            <div
              className={cn(
                'space-y-6',
                fontFamily === 'serif' && 'font-serif',
                fontFamily === 'rounded' && 'font-sans',
                fontFamily === 'sans' && 'font-poppins'
              )}
              style={{ fontSize: `${fontSize}px`, lineHeight: 1.85 }}
            >
              {chapterData?.content.split('\n\n').map((para, i) => (
                <p key={i} className="leading-[1.85]">
                  {para}
                </p>
              ))}
            </div>

            <ReaderChapterEnd
              chapterNum={chapterNum}
              chapterTitle={chapterData?.title}
              seriesTitle={seriesTitle || 'this series'}
              backHref={`/manga/${id}`}
              hasPrev={hasPrev}
              hasNext
              onPrev={() => goChapter(prevChapterNum)}
              onNext={() => goChapter(nextChapterNum)}
              light={currentTheme.light}
            />
          </article>
        )}
      </main>

      <ReaderBottomDock
        label={`Chapter ${chapterNum}`}
        hasPrev={hasPrev}
        hasNext
        onPrev={() => goChapter(prevChapterNum)}
        onNext={() => goChapter(nextChapterNum)}
        light={currentTheme.light}
        surfaceClass={currentTheme.bar}
      />

      <Footer compact hideAds />
    </div>
  );
}
