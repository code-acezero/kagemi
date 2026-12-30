"use client";

import React, { useState, useEffect, useRef } from 'react';
import {
  Image as ImageIcon,
  BarChart2,
  X,
  Plus,
  Loader2,
  EyeOff,
  Smile,
  Search,
  AtSign,
} from 'lucide-react';
import { useSmartHashtags } from '@/hooks/useSmartHashtags';
import HashtagDropdown from '@/components/ui/HashtagDropdown';
import ProfileAvatar from '@/components/User/ProfileAvatar';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/lib/toast';
import { ImageAPI } from '@/lib/api';
import { PollData, AttachedMedia } from './NholmPostCard';
import ChibiAnimeIcon from './ChibiAnimeIcon';
import { useMentions } from '@/hooks/useMentions';
import MentionDropdown from '@/components/ui/MentionDropdown';
import { playGummyPop } from '@/lib/audioManager';
import { atraxSquishTapVariants } from '@/lib/atraxMotion';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';

export interface NholmPostComposerProps {
  user: any;
  profile: any;
  onAuthRequired: () => void;
  onPostCreated: (postData: { content: string; images: string[]; pollData?: PollData }) => Promise<void>;
  clanThemeColor?: string;
}

const KAOMOJI_PRESETS = [
  '(≧◡≦)',
  '(✿◠‿◠)',
  '(¬‿¬)',
  '(づ｡◕‿‿◕｡)づ',
  '(★ω★)',
  '(ง •̀_•́)ง',
  '(*/_＼)',
  '(╯°□°)╯︵ ┻━┻',
];

const POPULAR_ANIME_SUGGESTIONS = [
  'Solo Leveling',
  'Bleach: TYBW',
  'Jujutsu Kaisen',
  'Frieren',
  'Chainsaw Man',
  'One Piece',
];

export default function NholmPostComposer({
  user,
  profile,
  onAuthRequired,
  onPostCreated,
  clanThemeColor,
}: NholmPostComposerProps) {
  const [activeTab, setActiveTab] = useState<'standard' | 'poll' | 'quiz'>('standard');
  const [content, setContent] = useState('');
  const [selectedImages, setSelectedImages] = useState<File[]>([]);
  const [isPublishing, setIsPublishing] = useState(false);

  // Attached Anime Media State
  const [attachedMedia, setAttachedMedia] = useState<AttachedMedia | null>(null);
  const [showMediaSearch, setShowMediaSearch] = useState(false);
  const [mediaSearchQuery, setMediaSearchQuery] = useState('');
  const [mediaSearchResults, setMediaSearchResults] = useState<any[]>([]);
  const [isSearchingMedia, setIsSearchingMedia] = useState(false);
  const searchDebounceRef = useRef<NodeJS.Timeout | null>(null);

  // Spoiler Warning State
  const [isSpoiler, setIsSpoiler] = useState(false);

  // Kaomoji Picker Tray State
  const [showKaomojiTray, setShowKaomojiTray] = useState(false);

  const {
    mentionState,
    handleKeyDown: handleMentionKeyDown,
    insertMention,
  } = useMentions(content, (username) => {
    setContent(insertMention(username));
  });

  // Smart Hashtags
  const {
    isTypingHashtag,
    suggestions: hashtagSuggestions,
    selectedIndex: hashtagSelectedIndex,
    allCandidateTags: smartCandidateTags,
    selectHashtag,
    handleKeyDown: handleHashtagKeyDown,
    recordAllFromContent,
  } = useSmartHashtags({
    content,
    setContent,
    attachedAnimeTitle: attachedMedia?.title,
  });

  // Poll / Quiz state
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [quizCorrectIdx, setQuizCorrectIdx] = useState<number>(0);

  useEffect(() => {
    if (!showMediaSearch || !mediaSearchQuery.trim()) {
      setMediaSearchResults([]);
      return;
    }

    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);

    searchDebounceRef.current = setTimeout(async () => {
      setIsSearchingMedia(true);
      try {
        const query = `
          query ($search: String) {
            Page(page: 1, perPage: 6) {
              media(search: $search, type: ANIME, sort: SEARCH_MATCH) {
                id
                title { romaji english native }
                coverImage { medium large }
                format
                episodes
                averageScore
              }
            }
          }
        `;
        const res = await fetch('/api/anime/anilist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query, variables: { search: mediaSearchQuery.trim() } }),
        });
        const data = await res.json();
        if (data.data?.Page?.media) {
          setMediaSearchResults(data.data.Page.media);
        }
      } catch (err) {
        console.error('Anime search error:', err);
      } finally {
        setIsSearchingMedia(false);
      }
    }, 300);

    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, [mediaSearchQuery, showMediaSearch]);

  const handleSelectMedia = (anime: any) => {
    playGummyPop(0.35);
    setAttachedMedia({
      id: anime.id,
      title: anime.title?.romaji || anime.title?.english || 'Anime',
      image: anime.coverImage?.large || anime.coverImage?.medium || '',
      type: anime.format || 'Anime',
      score: anime.averageScore ? (anime.averageScore / 10).toFixed(1) : undefined,
      episodes: anime.episodes || undefined,
    });
    setShowMediaSearch(false);
    setMediaSearchQuery('');
    toast.success(`Attached ${anime.title?.romaji || 'Anime'}`);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const files = Array.from(e.target.files);
    playGummyPop(0.3);
    setSelectedImages((prev) => [...prev, ...files].slice(0, 4));
  };

  const handleAddOption = () => {
    if (pollOptions.length >= 4) return toast.error('Maximum 4 options allowed');
    playGummyPop(0.25);
    setPollOptions((prev) => [...prev, '']);
  };

  const handleOptionChange = (index: number, val: string) => {
    setPollOptions((prev) => {
      const copy = [...prev];
      copy[index] = val;
      return copy;
    });
  };

  const handleRemoveOption = (index: number) => {
    if (pollOptions.length <= 2) return toast.error('Minimum 2 options required');
    playGummyPop(0.25);
    setPollOptions((prev) => prev.filter((_, i) => i !== index));
    if (quizCorrectIdx >= pollOptions.length - 1) {
      setQuizCorrectIdx(0);
    }
  };

  const handleAddKaomoji = (kaomoji: string) => {
    playGummyPop(0.3);
    setContent((prev) => `${prev} ${kaomoji}`.trim());
    setShowKaomojiTray(false);
  };

  const handlePublish = async () => {
    if (!user) {
      onAuthRequired();
      return;
    }

    if (activeTab === 'standard' && !content.trim() && selectedImages.length === 0 && !attachedMedia) {
      return toast.error('Write a thought, attach a photo, or tag a title first');
    }

    if ((activeTab === 'poll' || activeTab === 'quiz') && !pollQuestion.trim()) {
      return toast.error('Please enter a question');
    }

    if (activeTab !== 'standard') {
      const validOptions = pollOptions.filter((o) => o.trim().length > 0);
      if (validOptions.length < 2) {
        return toast.error('Please provide at least 2 valid options');
      }
    }

    setIsPublishing(true);
    playGummyPop(0.4);
    try {
      const uploadedUrls: string[] = [];
      for (const file of selectedImages) {
        const url = await ImageAPI.uploadImage(file);
        uploadedUrls.push(url);
      }

      let pollData: PollData | undefined = undefined;
      let finalContent = content.trim();

      if (attachedMedia) {
        const encodedMedia = `<!--MEDIA_ATTACH:${JSON.stringify(attachedMedia)}-->`;
        finalContent = finalContent ? `${finalContent}\n\n${encodedMedia}` : encodedMedia;
      }

      if (isSpoiler) {
        const encodedSpoiler = `<!--SPOILER:true-->`;
        finalContent = finalContent ? `${finalContent}\n\n${encodedSpoiler}` : encodedSpoiler;
      }

      if (activeTab === 'poll' || activeTab === 'quiz') {
        const validOpts = pollOptions.filter((o) => o.trim().length > 0);
        pollData = {
          type: activeTab,
          question: pollQuestion.trim(),
          options: validOpts.map((text, idx) => ({ id: idx, text: text.trim(), votes: [] })),
          correctOptionIndex: activeTab === 'quiz' ? quizCorrectIdx : undefined,
        };

        const encodedComment = `<!--POLL_DATA:${JSON.stringify(pollData)}-->`;
        finalContent = finalContent ? `${finalContent}\n\n${encodedComment}` : encodedComment;
      }

      await onPostCreated({
        content: finalContent,
        images: uploadedUrls,
        pollData,
      });

      recordAllFromContent(finalContent);

      setContent('');
      setSelectedImages([]);
      setPollQuestion('');
      setPollOptions(['', '']);
      setActiveTab('standard');
      setAttachedMedia(null);
      setIsSpoiler(false);
      setShowMediaSearch(false);
      toast.success('Post published!');
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || 'Failed to create post');
    } finally {
      setIsPublishing(false);
    }
  };

  const toolBtnBase =
    'flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.045] text-white/60 transition-all duration-200 hover:bg-white/[0.11] hover:text-white active:scale-95 cursor-pointer';
  const toolBtnActive = 'bg-[#f3e6cc]/16 text-[#f3e6cc] hover:bg-[#f3e6cc]/22 hover:text-[#f3e6cc]';

  return (
    <div className="relative w-full rounded-[28px] bg-white/[0.032] p-4 sm:p-5 transition-colors">
      {/* Main Input Row */}
      <div className="flex gap-3.5">
        <ProfileAvatar profile={profile} className="h-10 w-10 shrink-0 rounded-full" />

        <div className="relative min-w-0 flex-1">
          <Textarea
            id="composer-input"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onKeyDown={(e) => {
              const hashtagHandled = handleHashtagKeyDown(e);
              if (!hashtagHandled) {
                handleMentionKeyDown(e);
              }
            }}
            placeholder={
              activeTab === 'standard'
                ? "Share what you're watching, a hot take, or fan art..."
                : 'Ask the community a question...'
            }
            className="min-h-[68px] max-h-44 w-full resize-none border-0 bg-transparent p-0 pt-1 text-[15px] leading-[1.55] text-white placeholder-white/38 focus-visible:ring-0 outline-none font-sans"
          />

          <MentionDropdown
            suggestions={mentionState.users}
            selectedIndex={mentionState.selectedIndex}
            onSelect={(username) => setContent(insertMention(username))}
            isFetching={false}
            position="bottom"
          />

          {isTypingHashtag && (
            <HashtagDropdown
              suggestions={hashtagSuggestions}
              selectedIndex={hashtagSelectedIndex}
              onSelect={selectHashtag}
              position="bottom"
            />
          )}
        </div>
      </div>

      {/* Attached Anime Preview */}
      {attachedMedia && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-[20px] bg-white/[0.05] px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src={attachedMedia.image}
              alt=""
              className="h-11 w-8 shrink-0 rounded-[10px] object-cover"
            />
            <div className="min-w-0">
              <p className="truncate text-[14px] font-semibold leading-snug text-white">
                {attachedMedia.title}
              </p>
              <p className="flex items-center gap-1.5 text-[12px] text-white/50">
                <ChibiAnimeIcon size={12} className="inline-block shrink-0 text-[#f3e6cc]" />
                <span>{attachedMedia.type || 'Anime'}</span>
                {attachedMedia.score && <span>· {attachedMedia.score}</span>}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              playGummyPop(0.2);
              setAttachedMedia(null);
            }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-white/60 transition-colors hover:bg-white/[0.14] hover:text-white cursor-pointer"
            title="Remove tagged title"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Inline Anime Search Well */}
      <AnimatePresence>
        {showMediaSearch && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
            className="mt-3 space-y-2.5 rounded-[22px] bg-white/[0.045] p-3"
          >
            <div className="relative flex items-center">
              <Search size={15} className="pointer-events-none absolute left-3.5 text-white/40" />
              <input
                type="text"
                autoFocus
                value={mediaSearchQuery}
                onChange={(e) => setMediaSearchQuery(e.target.value)}
                placeholder="Search an anime to tag..."
                className="h-11 w-full rounded-[18px] bg-black/35 pl-10 pr-10 text-[13.5px] text-white placeholder-white/38 outline-none transition-colors focus:bg-black/50"
              />
              <button
                type="button"
                onClick={() => setShowMediaSearch(false)}
                className="absolute right-2.5 flex h-7 w-7 items-center justify-center rounded-full text-white/45 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                title="Close search"
              >
                <X size={13} />
              </button>
            </div>

            {!mediaSearchQuery.trim() && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1.5 text-[12px]">
                <span className="text-white/40">Quick pick:</span>
                {POPULAR_ANIME_SUGGESTIONS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => {
                      playGummyPop(0.2);
                      setMediaSearchQuery(item);
                    }}
                    className="text-white/65 transition-colors hover:text-[#f3e6cc] cursor-pointer"
                  >
                    {item}
                  </button>
                ))}
              </div>
            )}

            {isSearchingMedia && (
              <div className="flex items-center justify-center gap-2 py-3 text-[12.5px] text-white/50">
                <Loader2 size={14} className="animate-spin text-[#f3e6cc]" />
                <span>Searching library...</span>
              </div>
            )}

            {mediaSearchResults.length > 0 && (
              <div className="max-h-52 divide-y divide-white/[0.05] overflow-y-auto no-scrollbar">
                {mediaSearchResults.map((anime) => (
                  <button
                    type="button"
                    key={anime.id}
                    onClick={() => handleSelectMedia(anime)}
                    className="flex w-full items-center justify-between gap-3 rounded-[14px] px-2.5 py-2 text-left transition-colors hover:bg-white/[0.06] cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <img
                        src={anime.coverImage?.medium || anime.coverImage?.large}
                        alt=""
                        className="h-11 w-8 shrink-0 rounded-[8px] object-cover"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-medium text-white">
                          {anime.title?.romaji || anime.title?.english}
                        </p>
                        <p className="text-[11.5px] text-white/45">
                          {anime.format || 'TV'}
                          {anime.averageScore ? ` · ${(anime.averageScore / 10).toFixed(1)}` : ''}
                          {anime.episodes ? ` · ${anime.episodes} ep` : ''}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-white/[0.08] px-3 py-1 text-[11.5px] font-medium text-[#f3e6cc]">
                      Tag
                    </span>
                  </button>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Kaomoji Tray */}
      <AnimatePresence>
        {showKaomojiTray && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
            className="mt-3 flex flex-wrap gap-1.5 rounded-[20px] bg-white/[0.045] p-2.5"
          >
            {KAOMOJI_PRESETS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => handleAddKaomoji(k)}
                className="rounded-full bg-white/[0.06] px-3 py-1.5 text-[12.5px] text-white/80 transition-colors hover:bg-white/[0.14] hover:text-white cursor-pointer"
              >
                {k}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Minimalist Hashtag Suggestions */}
      {smartCandidateTags.length > 0 && (
        <div className="mt-3 flex items-center gap-3 overflow-x-auto py-0.5 text-[12.5px] scrollbar-none select-none">
          {smartCandidateTags.slice(0, 5).map((item) => (
            <button
              key={item.tag}
              type="button"
              onClick={() => selectHashtag(item.tag)}
              className={cn(
                'shrink-0 font-medium transition-colors cursor-pointer hover:text-white',
                item.type === 'context' ? 'text-[#f3e6cc]' : 'text-white/42'
              )}
              title={item.countText || item.tag}
            >
              #{item.tag.replace(/^#/, '')}
            </button>
          ))}
        </div>
      )}

      {/* Selected Images Preview */}
      {selectedImages.length > 0 && (
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {selectedImages.map((file, idx) => (
            <div key={idx} className="group relative aspect-square overflow-hidden rounded-[18px] bg-black/40">
              <img
                src={URL.createObjectURL(file)}
                alt="Selected upload"
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={() => setSelectedImages((prev) => prev.filter((_, i) => i !== idx))}
                className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white backdrop-blur-md transition-colors hover:bg-white hover:text-[#09090b] cursor-pointer"
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Poll Builder */}
      {activeTab === 'poll' && (
        <div className="mt-3 space-y-2.5 rounded-[22px] bg-white/[0.045] p-3.5">
          <input
            type="text"
            placeholder="Poll question..."
            value={pollQuestion}
            onChange={(e) => setPollQuestion(e.target.value)}
            className="h-11 w-full rounded-[16px] bg-black/35 px-3.5 text-[13.5px] text-white placeholder-white/38 outline-none transition-colors focus:bg-black/50"
          />

          <div className="space-y-2">
            {pollOptions.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder={`Option ${idx + 1}`}
                  value={opt}
                  onChange={(e) => handleOptionChange(idx, e.target.value)}
                  className="h-10 flex-1 rounded-[15px] bg-black/30 px-3.5 text-[13.5px] text-white placeholder-white/35 outline-none transition-colors focus:bg-black/45"
                />

                {pollOptions.length > 2 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveOption(idx)}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.05] text-white/50 transition-colors hover:bg-white/[0.12] hover:text-white cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>

          {pollOptions.length < 4 && (
            <button
              type="button"
              onClick={handleAddOption}
              className="flex items-center gap-1.5 rounded-full bg-white/[0.06] px-3.5 py-1.5 text-[12.5px] font-medium text-[#f3e6cc] transition-colors hover:bg-white/[0.12] cursor-pointer"
            >
              <Plus size={14} /> Add option
            </button>
          )}
        </div>
      )}

      {/* Spoiler active note */}
      {isSpoiler && (
        <div className="mt-3 flex items-center justify-between rounded-[16px] bg-[#f3e6cc]/[0.09] px-3.5 py-2 text-[12.5px] text-[#f3e6cc]">
          <span className="flex items-center gap-2">
            <EyeOff size={14} /> Spoiler shield enabled
          </span>
          <button
            type="button"
            onClick={() => setIsSpoiler(false)}
            className="text-white/60 hover:text-white cursor-pointer"
          >
            Remove
          </button>
        </div>
      )}

      {/* Bottom Action Bar */}
      <div className="mt-3.5 flex items-center justify-between gap-2 pt-3 border-t border-white/[0.05]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => document.getElementById('composer-file-input')?.click()}
            className={cn(toolBtnBase, selectedImages.length > 0 && toolBtnActive)}
            title="Attach photos"
          >
            <ImageIcon size={17} />
          </button>

          <button
            type="button"
            onClick={() => {
              playGummyPop(0.25);
              setShowMediaSearch(!showMediaSearch);
              if (!showMediaSearch) {
                setShowKaomojiTray(false);
                if (activeTab === 'poll') setActiveTab('standard');
              }
            }}
            className={cn(toolBtnBase, (attachedMedia || showMediaSearch) && toolBtnActive)}
            title="Tag anime title"
          >
            <ChibiAnimeIcon size={17} className="h-[17px] w-[17px]" />
          </button>

          <button
            type="button"
            onClick={() => {
              playGummyPop(0.2);
              setActiveTab(activeTab === 'poll' ? 'standard' : 'poll');
            }}
            className={cn(toolBtnBase, activeTab === 'poll' && toolBtnActive)}
            title="Create poll"
          >
            <BarChart2 size={17} />
          </button>

          <button
            type="button"
            onClick={() => {
              playGummyPop(0.25);
              setIsSpoiler(!isSpoiler);
              toast.info(isSpoiler ? 'Spoiler shield removed' : 'Spoiler shield enabled');
            }}
            className={cn(toolBtnBase, isSpoiler && toolBtnActive)}
            title="Toggle spoiler shield"
          >
            <EyeOff size={17} />
          </button>

          <button
            type="button"
            onClick={() => {
              playGummyPop(0.2);
              setShowKaomojiTray(!showKaomojiTray);
            }}
            className={cn(toolBtnBase, showKaomojiTray && toolBtnActive)}
            title="Expressions"
          >
            <Smile size={17} />
          </button>

          <button
            type="button"
            onClick={() => setContent((prev) => prev + (prev.endsWith(' ') || prev === '' ? '@' : ' @'))}
            className={toolBtnBase}
            title="Mention someone"
          >
            <AtSign size={16} />
          </button>

          <input
            id="composer-file-input"
            type="file"
            hidden
            multiple
            accept="image/*"
            onChange={handleImageUpload}
          />
        </div>

        <motion.button
          variants={atraxSquishTapVariants}
          initial="initial"
          whileHover="hover"
          whileTap="tap"
          type="button"
          onClick={handlePublish}
          disabled={isPublishing}
          className="flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#f3e6cc] px-5 text-[13.5px] font-semibold text-[#161412] transition-all hover:brightness-105 disabled:opacity-40 cursor-pointer"
          style={
            clanThemeColor
              ? (() => {
                  const hex = clanThemeColor.replace('#', '');
                  const isLightBg =
                    hex.length === 6 &&
                    (parseInt(hex.slice(0, 2), 16) * 299 +
                      parseInt(hex.slice(2, 4), 16) * 587 +
                      parseInt(hex.slice(4, 6), 16) * 114) /
                      1000 >
                      150;
                  return {
                    backgroundColor: clanThemeColor,
                    color: isLightBg ? '#141311' : '#ffffff',
                  };
                })()
              : undefined
          }
        >
          {isPublishing ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Post'}
        </motion.button>
      </div>
    </div>
  );
}
