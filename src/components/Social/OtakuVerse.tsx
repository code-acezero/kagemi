"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { 
  Heart, MessageCircle, Share2, MoreHorizontal, Image as ImageIcon, 
  Smile, Send, Bookmark, Flag, Trash2, X, Repeat2, Menu,
  ShieldCheck, Eye, Flame, Link as LinkIcon, Home, Hash, Users, Bell, User as UserIcon, Settings,
  Facebook, MessageSquare, SendHorizontal, MessageCircleMore, Loader2, ThumbsUp, Newspaper, Shield, ArrowUp, Tv
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Textarea } from '@/components/ui/textarea';
import ProfileAvatar from '@/components/User/ProfileAvatar';
import { 
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger 
} from '@/components/ui/dropdown-menu';
import { 
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger 
} from '@/components/ui/dialog';
import * as VisuallyHidden from "@radix-ui/react-visually-hidden";

import { AppUser, ImageAPI } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { getOptimizedImageUrl } from '@/lib/imageUtils';
import { useTravellerProfile } from '@/hooks/useTravellerProfile';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from '@/lib/toast';
import { formatDistanceToNow } from 'date-fns';
import ImageLightbox from './ImageLightbox';

import ClanSystem from './Clans/ClanSystem';
import ShadowComments from '@/components/Comments/NholmCommentEngine';
import { UserTitleBadge } from '@/components/ui/UserTitleBadge';
import Link from 'next/link';
import Footer from '@/components/Anime/Footer';
import NholmPostCard from './NholmPostCard';
import NholmPostComposer from './NholmPostComposer';
import NholmCommentsModal from './NholmCommentsModal';
import { processMentionsAndNotify } from '@/lib/mentions';
import MonetLineIcon from '@/components/UIx/MonetLineIcon';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import { rankSocialFeed } from '@/lib/socialAlgorithm';
import { playGummyPop, playGummyTap } from '@/lib/audioManager';
import { cn } from '@/lib/utils';

// --- TYPES ---
interface Comment {
  id: string;
  post_id: string;
  user_id: string;
  parent_id: string | null;
  content: string;
  created_at: string;
  likes_count?: number;
  user: { username: string; avatar_url: string; role?: string; admin_title?: string };
  replies?: Comment[];
}

interface SocialPost {
  id: string;
  content: string;
  images: string[];
  created_at: string;
  user_id: string;
  user: {
    username: string;
    avatar_url: string;
    role?: string;
    admin_title?: string;
  };
  likes_count: number;
  comments_count: number;
  is_liked_by_user: boolean;
  is_bookmarked: boolean;
  tags: string[];
}

interface OtakuVerseProps {
  user: AppUser | null;
  onAuthRequired: () => void;
  highlightId?: string;
  initialNewsId?: string;
  initialTab?: string;
}

export default function OtakuVerse({ user, onAuthRequired, highlightId, initialNewsId, initialTab }: OtakuVerseProps) {
  const { profile } = useAuth();
  const travellerProfile = useTravellerProfile();
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [newPost, setNewPost] = useState('');
  const [selectedImages, setSelectedImages] = useState<File[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isTrendingLoading, setIsTrendingLoading] = useState(true);

  // Layout states
  const [isInClan, setIsInClan] = useState(false);

  useEffect(() => {
     const handleEnter = () => setIsInClan(true);
     const handleExit = () => setIsInClan(false);
     window.addEventListener('shadow-clan-enter', handleEnter);
     window.addEventListener('shadow-clan-exit', handleExit);
     return () => {
       window.removeEventListener('shadow-clan-enter', handleEnter);
       window.removeEventListener('shadow-clan-exit', handleExit);
     }
  }, []);

  const [activeTab, setActiveTab] = useState<'feed' | 'following' | 'news' | 'clans'>(() => {
    if (initialTab === 'clans' || initialTab === 'following' || initialTab === 'news' || initialTab === 'feed') {
      return initialTab;
    }
    return 'feed';
  });

  useEffect(() => {
    if (initialTab && (initialTab === 'clans' || initialTab === 'following' || initialTab === 'news' || initialTab === 'feed')) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Issue 1 Fix: Sync activeTab into browser URL query string so refreshing preserves clans list
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/social')) {
      const url = new URL(window.location.href);
      if (url.searchParams.get('tab') !== activeTab) {
        url.searchParams.set('tab', activeTab);
        window.history.replaceState(null, '', url.pathname + url.search);
      }
    }
  }, [activeTab]);

  // Issue 4 Fix: Auto-scroll to highlighted post when shared link is opened
  useEffect(() => {
    if (highlightId && posts.length > 0) {
      const timer = setTimeout(() => {
        const targetPost = document.getElementById(`post-${highlightId}`);
        if (targetPost) {
          targetPost.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 350);
      return () => clearTimeout(timer);
    }
  }, [highlightId, posts.length]);

  const [isLoading, setIsLoading] = useState(true);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isLeftCollapsed, setIsLeftCollapsed] = useState(false);
  const [hasUnreadMessages, setHasUnreadMessages] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const feedColumnRef = useRef<HTMLDivElement>(null);
  const [scrollTopLeft, setScrollTopLeft] = useState<number | null>(null);

  useEffect(() => {
    try {
      const collapsed = localStorage.getItem('kagemi_social_sidebar_collapsed') === '1';
      setIsLeftCollapsed(collapsed);
      window.dispatchEvent(new CustomEvent('kagemi-social-sidebar-changed', { detail: { collapsed } }));
    } catch {}
  }, []);

  useEffect(() => {
    const el = feedColumnRef.current;
    if (!el) return;

    const updateAnchor = () => {
      const rect = el.getBoundingClientRect();
      // Pin the 36px arrow button tightly to the inner right edge of the posts feed column
      setScrollTopLeft(Math.max(16, Math.min(window.innerWidth - 52, Math.round(rect.right - 40))));
    };

    updateAnchor();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateAnchor) : null;
    ro?.observe(el);
    window.addEventListener('resize', updateAnchor);

    // Also track the sidebar width transition parent so left/right shifts glide frame-by-frame
    let rafId: number | null = null;
    const start = performance.now();
    const trackTransition = () => {
      updateAnchor();
      if (performance.now() - start < 440) {
        rafId = requestAnimationFrame(trackTransition);
      }
    };
    rafId = requestAnimationFrame(trackTransition);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', updateAnchor);
    };
  }, [isLeftCollapsed, activeTab]);

  const toggleLeftSidebar = () => {
    playGummyTap();
    setIsLeftCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('kagemi_social_sidebar_collapsed', next ? '1' : '0');
        window.dispatchEvent(new CustomEvent('kagemi-social-sidebar-changed', { detail: { collapsed: next } }));
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    const handleScroll = () => {
      const scrollY = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
      setShowScrollTop(scrollY > 150);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    document.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();

    return () => {
      window.removeEventListener('scroll', handleScroll);
      document.removeEventListener('scroll', handleScroll);
    };
  }, []);
  
  useEffect(() => {
    if (user && supabase) {
      const checkUnread = async () => {
        const { data, error } = await supabase.from('chat_participants').select('conversation_id, last_read_at').eq('user_id', user.id);
        if (data && !error) {
           const convIds = data.map((d: any) => d.conversation_id);
           if (convIds.length === 0) return;
           const { data: convData } = await supabase.from('chat_conversations').select('id, updated_at').in('id', convIds);
           let unread = false;
           if (convData) {
              data.forEach((p: any) => {
                 const c = convData.find((x: any) => x.id === p.conversation_id);
                 if (c && c.updated_at && (!p.last_read_at || new Date(c.updated_at) > new Date(p.last_read_at))) {
                    unread = true;
                 }
              });
           }
           setHasUnreadMessages(unread);
        }
      };
      checkUnread();
    }
  }, [user]);

  // Feature States
  const [activePostForComments, setActivePostForComments] = useState<SocialPost | null>(null);
  const [activeNewsItem, setActiveNewsItem] = useState<any | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [replyTarget, setReplyTarget] = useState<{ id: string; name: string } | null>(null);
  
  // News Comment States
  const [newsComments, setNewsComments] = useState<Comment[]>([]);
  const [newsCommentText, setNewsCommentText] = useState('');
  const [newsReplyTarget, setNewsReplyTarget] = useState<{ id: string; name: string } | null>(null);


  const [lightbox, setLightbox] = useState<{ isOpen: boolean; src: string }>({ isOpen: false, src: '' });
  const [searchQuery, setSearchQuery] = useState('');
  const [trendingTags, setTrendingTags] = useState<{tag: string, count: number, cat: string}[]>([]);
  const [aniListNews, setAniListNews] = useState<any[]>([]);
  const [isAniNewsLoading, setIsAniNewsLoading] = useState(true);

  const postRefs = useRef<{ [key: string]: HTMLDivElement | null }>({});

  // --- SCROLLBAR FIX ---
  useEffect(() => {
    const observer = new MutationObserver(() => {
      if (document.body.style.overflow === 'hidden' || document.body.hasAttribute('data-radix-scroll-lock')) {
        document.body.style.setProperty('overflow', 'auto', 'important');
        document.body.style.setProperty('padding-right', '0px', 'important');
      }
    });

    observer.observe(document.body, { attributes: true, attributeFilter: ['style', 'data-radix-scroll-lock'] });
    return () => observer.disconnect();
  }, []);

  // --- ANILIST NEWS LOGIC (Via internal proxy & cache) ---
  useEffect(() => {
    const fetchAniListNews = async () => {
      try {
        setIsAniNewsLoading(true);
        const res = await fetch('/api/social/news');
        if (res.ok) {
          const data = await res.json();
          if (data.threads && Array.isArray(data.threads)) {
            setAniListNews(data.threads);
          }
        }
      } catch (e) {
        // Silently handled without raising console error
      } finally {
        setIsAniNewsLoading(false);
      }
    };
    fetchAniListNews();
  }, []);

  // --- HANDLE INITIAL NEWS ID ---
  useEffect(() => {
    if (initialNewsId && aniListNews.length > 0 && !activeNewsItem) {
      const thread = aniListNews.find(t => t.id.toString() === initialNewsId);
      if (thread) {
        setActiveNewsItem(thread);
        fetchNewsComments(thread.id);
      } else {
        // Fetch specific thread via internal proxy
        fetch(`/api/social/news?id=${initialNewsId}`)
          .then(res => res.ok ? res.json() : null)
          .then(data => {
            if (data?.thread) {
              setActiveNewsItem(data.thread);
              fetchNewsComments(data.thread.id);
            }
          })
          .catch(() => {});
      }
    }
  }, [initialNewsId, aniListNews]);

  // --- FETCH POSTS LOGIC WITH FACEBOOK-STYLE RANKING ALGORITHM ---
  const fetchPosts = useCallback(async (showLoading = false) => {
    if (!supabase) return;

    if (showLoading) setIsLoading(true);
    try {
      // 1. Get user's followed accounts and joined clans for priority ranking
      let followedUserIds: string[] = [];
      let joinedClanIds: string[] = [];

      if (user) {
        const [{ data: followingData }, { data: clanMembersData }] = await Promise.all([
          supabase.from('follows').select('following_id').eq('follower_id', user.id),
          supabase.from('clan_members').select('clan_id').eq('user_id', user.id)
        ]);

        followedUserIds = (followingData as any)?.map((f: any) => f.following_id) || [];
        joinedClanIds = (clanMembersData as any)?.map((c: any) => c.clan_id) || [];
      }

      let query = supabase
        .from('social_posts')
        .select(`
          *,
          user:profiles(*),
          clan:clans(id, name, avatar_url)
        `)
        .order('created_at', { ascending: false });

      if (activeTab === 'following') {
        if (!user || followedUserIds.length === 0) {
          setPosts([]);
          setIsLoading(false);
          return;
        }
        query = query.in('user_id', followedUserIds);
      } 

      let { data, error } = await query;

      // Fallback query if clan relationship or optional column joins fail
      if (error) {
        console.warn('Primary posts query failed, trying fallback:', error.message);
        const fallback = await supabase
          .from('social_posts')
          .select('*, user:profiles(*)')
          .order('created_at', { ascending: false });
        data = fallback.data;
      }

      const postsWithMetadata = await Promise.all((data || []).map(async (post: any) => {
        let isLiked = false;
        let isBookmarked = false;
        let lCount = 0;
        let cCount = 0;

        const { count: lc } = await supabase.from('social_likes').select('*', { count: 'exact', head: true }).eq('post_id', post.id);
        const { count: cc } = await supabase.from('social_comments').select('*', { count: 'exact', head: true }).eq('post_id', post.id);
        
        lCount = lc || 0;
        cCount = cc || 0;

        if (user) {
          const { data: likeData } = await supabase.from('social_likes').select('user_id').eq('post_id', post.id).eq('user_id', user.id).maybeSingle();
          const { data: bmData } = await supabase.from('social_bookmarks').select('user_id').eq('post_id', post.id).eq('user_id', user.id).maybeSingle();
          isLiked = !!likeData;
          isBookmarked = !!bmData;
        }

        let previewComments: any[] = [];
        try {
          const { data: recentComments, error: rcErr } = await supabase
            .from('social_comments')
            .select('id, content, created_at, parent_id, user:profiles!social_comments_user_id_fkey_profiles(id, username, full_name, avatar_url, role, level, admin_title, title, frame_id, show_level, settings, updated_at)')
            .eq('post_id', post.id)
            .order('created_at', { ascending: false })
            .limit(3);

          if (!rcErr && recentComments) {
            previewComments = recentComments;
          } else {
            const { data: fallbackComments } = await supabase
              .from('social_comments')
              .select('id, content, created_at, parent_id, user:profiles!social_comments_user_id_fkey_profiles(username, avatar_url, role, level, admin_title, title, frame_id, show_level, settings, updated_at)')
              .eq('post_id', post.id)
              .order('created_at', { ascending: false })
              .limit(3);
            previewComments = fallbackComments || [];
          }
        } catch {}

        // Compute Facebook-style Algorithmic Priority Tier:
        // Tier 3: Followed Users (highest priority multiplier)
        // Tier 2: Joined Clans
        // Tier 1: General Public Feed
        const isFollowedUser = user && followedUserIds.includes(post.user_id);
        const isJoinedClan = user && post.clan_id && joinedClanIds.includes(post.clan_id);
        const priorityTier = isFollowedUser ? 3 : (isJoinedClan ? 2 : 1);

        return {
          ...post,
          likes_count: lCount,
          comments_count: cCount,
          is_liked_by_user: isLiked,
          is_bookmarked: isBookmarked,
          latest_comment: previewComments[0] || null,
          preview_comments: previewComments,
          user: post.user || { username: 'Otaku Explorer', avatar_url: 'https://cdn.myanimelist.net/images/characters/9/310307.jpg' },
          priorityTier
        };
      }));

      // --- SMART SOCIAL MEDIA RANKING ALGORITHM ---
      // Combines engagement weight, log dampening, time-decay gravity,
      // relationship affinity (followed users & joined clans), negative signals
      // (hidden posts & muted authors), and author-diversity interleaving.
      const rankedPosts = rankSocialFeed(postsWithMetadata, {
        currentUserId: user?.id,
        followedUserIds,
        joinedClanIds,
        mode: activeTab === 'following' ? 'following' : 'for_you',
        applyFeedback: true,
      });

      setPosts(rankedPosts);
    } catch (err) {
      console.error('Fetch posts error:', err);
    } finally {
      setIsLoading(false);
    }
  }, [user?.id, activeTab]);

  useEffect(() => {
    fetchPosts(true);

    if (!supabase) return;
    const channel = supabase
      .channel('public:social_posts')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'social_posts' }, () => {
        fetchPosts(false);
      })
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  }, [fetchPosts]);

  // Handle Image Upload
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const filesArray = Array.from(e.target.files);
      if (selectedImages.length + filesArray.length > 4) {
        toast.error("Maximum 4 images allowed per post");
        return;
      }
      setSelectedImages(prev => [...prev, ...filesArray]);
    }
  };

  // Submit Post
  const handleCreatePost = async () => {
    if (!user) {
      onAuthRequired();
      return;
    }
    if (!newPost.trim() && selectedImages.length === 0) return;

    setIsUploading(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of selectedImages) {
        const url = await ImageAPI.uploadImage(file);
        uploadedUrls.push(url);
      }

      const { data, error } = await supabase
        .from('social_posts')
        .insert({
          user_id: user.id,
          content: newPost,
          images: uploadedUrls,
          tags: []
        })
        .select(`*, user:profiles(username, avatar_url, role, level, admin_title, title, frame_id, show_level, settings, updated_at)`)
        .single();

      if (error) throw error;

      // Process mention notifications
      processMentionsAndNotify(supabase, newPost, user.id, profile?.username || 'Agent', 'post');

      // Check if Alpha was mentioned
      if (newPost.toLowerCase().includes('@alpha')) {
        fetch('/api/alpha/agent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            context: `User ${user.user_metadata?.preferred_username || 'Someone'} mentioned you in a new post.`,
            action: 'evaluate_mention',
            data: { 
              message: newPost, 
              user_id: user.id, 
              post_id: data.id,
              user_role: profile?.role || 'user',
              admin_title: profile?.admin_title || '' 
            }
          })
        }).catch(console.error);
      }

      toast.success("Post published!");
      setNewPost('');
      setSelectedImages([]);
      fetchPosts();
    } catch (err: any) {
      toast.error(err.message || "Failed to create post");
    } finally {
      setIsUploading(false);
    }
  };

  // Like Toggle
  const handleLike = async (post: SocialPost) => {
    if (!user) {
      onAuthRequired();
      return;
    }

    setPosts(prev => prev.map(p => {
      if (p.id === post.id) {
        return {
          ...p,
          is_liked_by_user: !p.is_liked_by_user,
          likes_count: p.is_liked_by_user ? p.likes_count - 1 : p.likes_count + 1
        };
      }
      return p;
    }));

    try {
      if (post.is_liked_by_user) {
        await supabase.from('social_likes').delete().eq('post_id', post.id).eq('user_id', user.id);
      } else {
        await supabase.from('social_likes').insert({ post_id: post.id, user_id: user.id });
      }
    } catch (err) {
      console.error('Like error:', err);
    }
  };

  // Bookmark Toggle
  const handleBookmark = async (post: SocialPost) => {
    if (!user) {
      onAuthRequired();
      return;
    }

    const willBookmark = !post.is_bookmarked;
    setPosts(prev => prev.map(p => {
      if (p.id === post.id) {
        return {
          ...p,
          is_bookmarked: willBookmark
        };
      }
      return p;
    }));

    try {
      if (!willBookmark) {
        await supabase.from('social_bookmarks').delete().eq('post_id', post.id).eq('user_id', user.id);
        toast.success('Removed from saved');
      } else {
        await supabase.from('social_bookmarks').insert({ post_id: post.id, user_id: user.id });
        toast.success('Saved to collection');
      }
    } catch (err) {
      console.error('Bookmark error:', err);
    }
  };

  // Fetch Comments
  const fetchComments = async (postId: string) => {
    if (!supabase) return;
    try {
      let { data, error } = await supabase
        .from('social_comments')
        .select(`*, user:profiles!social_comments_user_id_fkey_profiles(id, username, full_name, avatar_url, role, level, admin_title, title, frame_id, show_level, settings, updated_at)`)
        .eq('post_id', postId)
        .order('created_at', { ascending: true });

      if (error) {
        const retry = await supabase
          .from('social_comments')
          .select(`*, user:profiles!social_comments_user_id_fkey_profiles(username, avatar_url, role, level, admin_title, title, frame_id, show_level, settings, updated_at)`)
          .eq('post_id', postId)
          .order('created_at', { ascending: true });
        data = retry.data;
        error = retry.error;
      }

      if (error) throw error;

      const commentMap = new Map<string, Comment>();
      const rootComments: Comment[] = [];

      (data || []).forEach((c: any) => {
        const item: Comment = { 
          ...c, 
          replies: [],
          user: c.user || { username: 'Adventurer', avatar_url: 'https://cdn.myanimelist.net/images/characters/9/310307.jpg' } 
        };
        commentMap.set(c.id, item);
      });

      commentMap.forEach(item => {
        if (item.parent_id && commentMap.has(item.parent_id)) {
          commentMap.get(item.parent_id)!.replies!.push(item);
        } else {
          rootComments.push(item);
        }
      });

      setComments(rootComments);
    } catch (err) {
      console.error('Fetch comments error:', err);
    }
  };

  // Submit Comment
  const handlePostComment = async () => {
    if (!user) {
      onAuthRequired();
      return;
    }
    if (!commentText.trim() || !activePostForComments) return;

    try {
      const { data, error } = await supabase.from('social_comments').insert({
        post_id: activePostForComments.id,
        user_id: user.id,
        parent_id: replyTarget?.id || null,
        content: commentText
      }).select().single();

      if (error) throw error;

      processMentionsAndNotify(supabase, commentText, user.id, profile?.username || 'Agent', 'comment');

      // Check if Alpha was mentioned
      if (commentText.toLowerCase().includes('@alpha')) {
        fetch('/api/alpha/agent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            context: `User ${user.user_metadata?.preferred_username || 'Someone'} mentioned you in a comment.`,
            action: 'evaluate_mention',
            data: { 
              message: commentText, 
              user_id: user.id, 
              post_id: activePostForComments.id,
              parent_id: data.id,
              user_role: profile?.role || 'user',
              admin_title: profile?.admin_title || '' 
            }
          })
        }).catch(console.error);
      }

      setCommentText('');
      setReplyTarget(null);
      fetchComments(activePostForComments.id);
      fetchPosts();
      toast.success("Comment posted");
    } catch (err) {
      toast.error("Failed to post comment");
    }
  };

  // Fetch News Comments (using general comments table with episode_id)
  const fetchNewsComments = async (newsId: string) => {
    if (!supabase) return;
    try {
      const { data, error } = await supabase
        .from('comments')
        .select(`*, user:profiles(username, avatar_url, role, level, admin_title, title, frame_id, show_level, settings, updated_at)`)
        .eq('episode_id', `news_${newsId}`)
        .order('created_at', { ascending: true });

      if (error) throw error;

      const commentMap = new Map<string, Comment>();
      const rootComments: Comment[] = [];

      (data || []).forEach((c: any) => {
        const item: Comment = { 
          ...c, 
          replies: [],
          user: c.user || { username: 'Adventurer', avatar_url: 'https://cdn.myanimelist.net/images/characters/9/310307.jpg' } 
        };
        commentMap.set(c.id, item);
      });

      commentMap.forEach(item => {
        if (item.parent_id && commentMap.has(item.parent_id)) {
          commentMap.get(item.parent_id)!.replies!.push(item);
        } else {
          rootComments.push(item);
        }
      });

      setNewsComments(rootComments);
    } catch (err) {
      console.error('Fetch news comments error:', err);
    }
  };

  const handlePostNewsComment = async () => {
    if (!user) {
      onAuthRequired();
      return;
    }
    if (!newsCommentText.trim() || !activeNewsItem) return;

    try {
      const { error } = await supabase.from('comments').insert({
        episode_id: `news_${activeNewsItem.id}`,
        user_id: user.id,
        parent_id: newsReplyTarget?.id || null,
        content: newsCommentText
      });

      if (error) throw error;

      setNewsCommentText('');
      setNewsReplyTarget(null);
      fetchNewsComments(activeNewsItem.id);
      toast.success("Comment posted");
    } catch (err) {
      toast.error("Failed to post comment");
    }
  };


  const filteredPosts = posts.filter(p => {
    if (!searchQuery) return true;
    return p.content.toLowerCase().includes(searchQuery.toLowerCase()) || 
           p.user?.username?.toLowerCase().includes(searchQuery.toLowerCase());
  });

  return (
    <div
      className="min-h-screen w-full bg-[#09090b] text-white"
      style={{ fontFamily: 'var(--font-m3-display), var(--font-m3-body), ui-rounded, sans-serif' }}
    >
      <div className="flex w-full items-start justify-between gap-4 px-3 pb-16 pt-3 sm:px-5 lg:gap-8 lg:pt-4">
        
        {/* LEFT RAIL — Smooth Right-to-Left Collapsible Nholm Navigation (tablet + desktop) */}
        <aside
          className={cn(
            'sticky top-[76px] hidden h-[calc(100dvh-172px)] shrink-0 flex-col items-start justify-between overflow-x-hidden pb-2 transition-[width] duration-[380ms] ease-[cubic-bezier(0.32,0.72,0,1)] sm:flex',
            isLeftCollapsed ? 'w-[44px]' : 'w-[216px] lg:w-60 xl:w-64'
          )}
        >
          <div className="flex w-full flex-col items-start gap-1">
            <div className="mb-3 flex h-9 w-full items-center justify-start overflow-hidden">
              <button
                type="button"
                onClick={toggleLeftSidebar}
                aria-label={isLeftCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                title={isLeftCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.05] text-white/60 transition-colors hover:bg-white/[0.11] hover:text-white cursor-pointer"
              >
                <KagemiIcon name={isLeftCollapsed ? 'sidebar-open' : 'sidebar-close'} size={18} />
              </button>
              <span
                className={cn(
                  'inline-block overflow-hidden whitespace-nowrap pb-0.5 text-[20px] font-semibold leading-[1.2] tracking-tight text-white transition-[opacity,max-width,margin] duration-[320ms] ease-[cubic-bezier(0.32,0.72,0,1)] lg:text-[21px]',
                  isLeftCollapsed ? 'ml-0 max-w-0 opacity-0 pointer-events-none' : 'ml-3 max-w-[180px] opacity-100'
                )}
              >
                OtakuVerse
              </span>
            </div>

            <NavButton iconName="home" label="Feed" active={activeTab === 'feed'} collapsed={isLeftCollapsed} onClick={() => setActiveTab('feed')} />
            <NavButton iconName="shield" label="Clans" active={activeTab === 'clans'} collapsed={isLeftCollapsed} onClick={() => setActiveTab('clans')} />
            <NavButton iconName="user" label="Following" active={activeTab === 'following'} collapsed={isLeftCollapsed} onClick={() => setActiveTab('following')} />
            {/* News button moves into left rail whenever the right News rail is hidden (< lg) */}
            <div className="w-full lg:hidden">
              <NavButton iconName="globe" label="News" active={activeTab === 'news'} collapsed={isLeftCollapsed} onClick={() => setActiveTab('news')} />
            </div>
            <NavButton iconName="message" label="Messages" collapsed={isLeftCollapsed} onClick={() => { window.location.href = '/messages'; }} badge={hasUnreadMessages} />
            <NavButton iconName="tv" label="Watch Rooms" collapsed={isLeftCollapsed} onClick={() => { window.location.href = '/rooms'; }} />

            <button
              type="button"
              onClick={() => {
                playGummyTap();
                if (user) {
                  setActiveTab('feed');
                  setTimeout(() => document.getElementById('composer-input')?.focus(), 60);
                } else {
                  onAuthRequired();
                }
              }}
              className={cn(
                'exp-press mt-4 flex h-11 items-center justify-start rounded-full bg-[#f3e6cc] text-[14px] font-semibold text-[#161412] transition-[width,padding,transform] duration-[380ms] ease-[cubic-bezier(0.32,0.72,0,1)] hover:scale-[1.02] cursor-pointer overflow-hidden',
                isLeftCollapsed ? 'w-11 pl-[13px] pr-0' : 'w-full pl-4 pr-5'
              )}
              title="Create a new post"
            >
              <KagemiIcon name="plus" size={18} strokeWidth={2.7} className="shrink-0" />
              <span
                className={cn(
                  'inline-block whitespace-nowrap overflow-hidden transition-[opacity,max-width,margin] duration-[280ms] ease-[cubic-bezier(0.32,0.72,0,1)]',
                  isLeftCollapsed ? 'ml-0 max-w-0 opacity-0' : 'ml-2.5 max-w-[96px] opacity-100'
                )}
              >
                New Post
              </span>
            </button>
          </div>

          {!user && (
            <div
              className={cn(
                'w-full overflow-hidden rounded-[26px] bg-white/[0.035] transition-[opacity,max-height,padding] duration-[340ms] ease-[cubic-bezier(0.32,0.72,0,1)]',
                isLeftCollapsed ? 'max-h-0 p-0 opacity-0 pointer-events-none' : 'max-h-[160px] p-4 opacity-100'
              )}
            >
              <p className="text-[13.5px] font-medium leading-snug text-zinc-300">
                Join the guild to post, reply, and follow creators.
              </p>
              <button
                type="button"
                onClick={() => {
                  playGummyTap();
                  onAuthRequired();
                }}
                className="exp-press mt-3 inline-flex h-9 w-full items-center justify-center rounded-full bg-white text-[13px] font-semibold text-[#09090b]"
              >
                Sign in
              </button>
            </div>
          )}
        </aside>

        {/* CENTER STREAM — Borderless Editorial Community Feed */}
        <main className="relative flex min-w-0 flex-1 flex-col gap-5">
          {/* Mobile Header */}
          <div className="sticky top-0 z-40 flex items-center justify-between rounded-[22px] bg-[#121216]/85 px-3 py-2.5 backdrop-blur-2xl sm:hidden">
            <button
              type="button"
              onClick={() => {
                playGummyTap();
                setIsMobileMenuOpen(true);
              }}
              aria-label="Open OtakuVerse menu"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.07] text-zinc-200"
            >
              <KagemiIcon name="menu" size={18} />
            </button>
            <h1 className="text-[18px] font-semibold leading-[1.2] tracking-tight text-white">
              OtakuVerse
            </h1>
            <Link
              href="/messages"
              aria-label="Messages"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.07] text-zinc-200"
            >
              <KagemiIcon name="message" size={17} />
            </Link>
          </div>

          {/* Sleek Center Feed Toolbar (Mobile Tabs + Inline Search) */}
          <div className={cn('mx-auto flex w-full max-w-[740px] flex-wrap items-center justify-between gap-3', activeTab === 'clans' && 'sm:hidden')}>
            <div className="inline-flex items-center rounded-full bg-white/[0.045] p-1 sm:hidden">
              {([
                { id: 'feed', label: 'Feed' },
                { id: 'clans', label: 'Clans' },
                { id: 'following', label: 'Following' },
                { id: 'news', label: 'News' },
              ] as const).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    playGummyTap();
                    setActiveTab(t.id);
                  }}
                  className={cn(
                    'rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors',
                    activeTab === t.id
                      ? 'bg-white text-[#09090b] font-semibold'
                      : 'text-zinc-400 hover:text-white'
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {activeTab !== 'clans' && (
              <div className="relative w-full">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400">
                  <KagemiIcon name="search" size={16} />
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search posts, creators, or topics..."
                  className="h-11 w-full rounded-full bg-white/[0.045] pl-11 pr-10 text-[14px] text-white placeholder:text-zinc-500 transition-colors focus:bg-white/[0.075] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-zinc-400 hover:bg-white/10 hover:text-white"
                  >
                    <KagemiIcon name="close" size={14} />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Centered Feed Column */}
          <div ref={feedColumnRef} className="mx-auto w-full max-w-[740px] space-y-5">
            {/* Inline Composer (Feed tab) */}
            {activeTab === 'feed' && (
              <NholmPostComposer
                  user={user}
                  profile={user ? profile : travellerProfile}
                  onAuthRequired={onAuthRequired}
                  onPostCreated={async ({ content, images, pollData }) => {
                    const { error } = await supabase
                      .from('social_posts')
                      .insert({
                        user_id: user!.id,
                        content,
                        images,
                        tags: []
                      });
                    if (error) throw error;
                    processMentionsAndNotify(supabase, content, user!.id, profile?.username || 'Agent', 'post');
                    fetchPosts();
                  }}
                />
            )}

            {/* View Switching */}
            {activeTab === 'clans' ? (
              <div className="pt-0"><ClanSystem onClanOpen={setIsInClan} /></div>
            ) : activeTab === 'news' ? (
              <div className="space-y-4">
                <h2 className="pb-0.5 text-[22px] font-semibold leading-[1.2] tracking-tight text-white">
                  Industry News
                </h2>
                {isAniNewsLoading ? (
                  <div className="space-y-4">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <div key={i} className="space-y-2.5 rounded-[24px] bg-white/[0.03] p-5">
                        <div className="exp-skeleton h-3.5 w-32 rounded-full" />
                        <div className="exp-skeleton h-5 w-3/4 rounded-full" />
                        <div className="exp-skeleton h-3.5 w-full rounded-full" />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {aniListNews.map(thread => (
                      <article
                        key={thread.id}
                        onClick={() => {
                          playGummyTap();
                          setActiveNewsItem(thread);
                          fetchNewsComments(thread.id);
                        }}
                        className="group cursor-pointer space-y-2.5 rounded-[24px] bg-white/[0.03] p-5 transition-colors hover:bg-white/[0.055]"
                      >
                        <div className="flex items-center gap-2.5">
                          <img
                            src={thread.user?.avatar?.large}
                            alt=""
                            className="h-7 w-7 rounded-full object-cover bg-white/[0.06]"
                          />
                          <div className="flex min-w-0 items-center gap-2 text-[12.5px]">
                            <span className="truncate font-semibold text-zinc-200">{thread.user?.name}</span>
                            <span className="text-zinc-500">
                              {new Date(thread.createdAt * 1000).toLocaleDateString()}
                            </span>
                          </div>
                        </div>
                        <h3 className="text-[16px] font-semibold leading-snug text-white transition-colors group-hover:text-[#f3e6cc]">
                          {thread.title}
                        </h3>
                        <p className="line-clamp-2 text-[13.5px] leading-relaxed text-zinc-400">
                          {thread.body?.replace(/<[^>]*>?/gm, '')}
                        </p>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            ) : isLoading ? (
              <div className="space-y-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="space-y-3 rounded-[28px] bg-white/[0.03] p-5">
                    <div className="flex items-center gap-3">
                      <div className="exp-skeleton h-10 w-10 rounded-full" />
                      <div className="space-y-1.5">
                        <div className="exp-skeleton h-3.5 w-28 rounded-full" />
                        <div className="exp-skeleton h-3 w-16 rounded-full" />
                      </div>
                    </div>
                    <div className="exp-skeleton h-4 w-5/6 rounded-full" />
                    <div className="exp-skeleton aspect-[16/10] w-full rounded-[22px]" />
                  </div>
                ))}
              </div>
            ) : filteredPosts.length === 0 ? (
              <div className="flex min-h-[30vh] flex-col items-center justify-center gap-3 rounded-[28px] bg-white/[0.025] px-6 py-12 text-center">
                <KagemiIcon
                  name={activeTab === 'following' ? 'user' : 'message'}
                  size={34}
                  className="text-white/35"
                />
                <div className="space-y-1">
                  <p className="text-[16px] font-semibold text-white/90">
                    {searchQuery
                      ? `No posts matched "${searchQuery}".`
                      : activeTab === 'following'
                        ? !user
                          ? 'Sign in to see your Following feed'
                          : 'Nothing from accounts you follow yet'
                        : 'No posts published yet.'}
                  </p>
                  {!searchQuery && activeTab === 'following' && (
                    <p className="mx-auto max-w-xs text-[13px] text-white/45">
                      {!user
                        ? 'Follow your favorite creators in OtakuVerse to build a personal feed.'
                        : 'Discover active creators in the main Feed to fill this space.'}
                    </p>
                  )}
                </div>
                {!searchQuery && activeTab === 'following' && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!user) {
                        window.dispatchEvent(new CustomEvent('shadow-open-auth', { detail: { view: 'SIGN_IN' } }));
                      } else {
                        setActiveTab('feed');
                      }
                    }}
                    className="mt-1 h-9 rounded-full bg-white px-5 text-[12.5px] font-semibold text-[#09090b] transition-transform hover:bg-white/90 active:scale-95 cursor-pointer"
                  >
                    {!user ? 'Sign In' : 'Explore Feed'}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-5 pb-[18vh]">
                {filteredPosts.map((post) => (
                  <NholmPostCard
                    key={post.id}
                    post={post}
                    highlightId={highlightId}
                    onLike={() => handleLike(post)}
                    onComment={() => { setActivePostForComments(post); fetchComments(post.id); }}
                    onQuickComment={async (text) => {
                      if (!user) {
                        onAuthRequired();
                        return;
                      }
                      const { error } = await supabase.from('social_comments').insert({
                        post_id: post.id,
                        user_id: user.id,
                        parent_id: null,
                        content: text,
                      });
                      if (error) throw error;
                      processMentionsAndNotify(supabase, text, user.id, profile?.username || 'Member', 'comment');
                      fetchPosts(false);
                    }}
                    onBookmark={() => handleBookmark(post)}
                    onDelete={() => {
                      supabase.from('social_posts').delete().eq('id', post.id).then(() => fetchPosts());
                    }}
                    onImageClick={(src: string) => setLightbox({ isOpen: true, src })}
                    currentUserId={user?.id}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Back-to-Top Bold Arrow — portaled above bottom nav & pinned to posts feed */}
          {typeof window !== 'undefined' && createPortal(
            <AnimatePresence>
              {showScrollTop && activeTab !== 'news' && !activeNewsItem && !activePostForComments && !lightbox.isOpen && (
                <motion.button
                  type="button"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
                  onClick={() => {
                    playGummyTap();
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  aria-label="Scroll to top"
                  title="Back to top"
                  className="fixed bottom-[98px] z-[90] flex h-9 w-9 items-center justify-center bg-transparent p-0 text-white/90 drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)] transition-[transform,color] duration-200 hover:-translate-y-0.5 hover:text-[#f3e6cc] active:scale-90 cursor-pointer sm:bottom-[104px]"
                  style={scrollTopLeft !== null ? { left: `${scrollTopLeft}px` } : { right: '20px' }}
                >
                  <KagemiIcon name="chevron-up" size={28} strokeWidth={3.5} />
                </motion.button>
              )}
            </AnimatePresence>,
            document.body
          )}
        </main>

        {/* RIGHT RAIL — Redesigned Editorial Industry News or Clan Portal */}
        {activeTab === 'clans' && isInClan ? (
          <aside id="clan-sidebar-portal" className="sticky top-[76px] hidden h-[calc(100vh-96px)] w-80 shrink-0 flex-col xl:w-[380px] lg:flex">
            {/* Portal Target for Clan Management */}
          </aside>
        ) : (
          <aside
            className="sticky top-[76px] hidden h-[calc(100vh-96px)] w-80 shrink-0 flex-col overflow-y-auto pr-1 lg:flex xl:w-[372px]"
            style={{
              scrollbarWidth: 'none',
              maskImage: 'linear-gradient(to bottom, black 0px, black calc(100% - 32px), transparent 100%)',
              WebkitMaskImage: 'linear-gradient(to bottom, black 0px, black calc(100% - 32px), transparent 100%)',
            }}
          >
            <div className="mb-3.5 flex shrink-0 items-center justify-between px-1">
              <h2 className="text-[19px] font-semibold leading-[1.2] tracking-tight text-white">
                Industry News
              </h2>
              <button
                type="button"
                onClick={() => {
                  playGummyTap();
                  setActiveTab('news');
                }}
                className="rounded-full bg-white/[0.06] px-3 py-1 text-[12px] font-medium text-white/70 transition-colors hover:bg-white/[0.12] hover:text-[#f3e6cc] cursor-pointer"
              >
                All
              </button>
            </div>

            <div className="space-y-2.5 pb-8">
              {isAniNewsLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="space-y-2.5 rounded-[22px] bg-white/[0.03] p-4">
                    <div className="exp-skeleton h-3 w-28 rounded-full" />
                    <div className="exp-skeleton h-4 w-5/6 rounded-full" />
                    <div className="exp-skeleton h-3 w-full rounded-full" />
                  </div>
                ))
              ) : (
                aniListNews.slice(0, 8).map((thread, idx) => {
                  const thumbMatch = thread.body?.match(/img\((https?:\/\/[^)]+)\)|<img[^>]+src="([^"]+)"/i);
                  const thumbUrl = thumbMatch?.[1] || thumbMatch?.[2] || null;
                  const cleanExcerpt = (thread.body || '')
                    .replace(/<[^>]*>?/gm, '')
                    .replace(/img\([^)]+\)/gi, '')
                    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
                    .replace(/\s+/g, ' ')
                    .trim();

                  return (
                    <article
                      key={thread.id}
                      onClick={() => {
                        playGummyTap();
                        setActiveNewsItem(thread);
                        fetchNewsComments(thread.id);
                      }}
                      className={cn(
                        'group cursor-pointer rounded-[22px] p-4 transition-all duration-200',
                        idx === 0
                          ? 'bg-white/[0.048] hover:bg-white/[0.075]'
                          : 'bg-white/[0.025] hover:bg-white/[0.055]'
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-center gap-2 text-[11.5px]">
                            <img
                              src={thread.user?.avatar?.large}
                              alt=""
                              className="h-5 w-5 shrink-0 rounded-full bg-white/[0.06] object-cover"
                            />
                            <span className="truncate font-medium text-white/65">
                              {thread.user?.name}
                            </span>
                            <span className="shrink-0 text-white/35">
                              {formatDistanceToNow(new Date(thread.createdAt * 1000), { addSuffix: false })}
                            </span>
                          </div>
                          <h3 className="line-clamp-2 text-[14px] font-semibold leading-[1.35] text-white/95 transition-colors group-hover:text-[#f3e6cc]">
                            {thread.title}
                          </h3>
                          {cleanExcerpt && (
                            <p className="line-clamp-2 text-[12px] leading-[1.5] text-white/45">
                              {cleanExcerpt}
                            </p>
                          )}
                        </div>
                        {thumbUrl && (
                          <img
                            src={thumbUrl}
                            alt=""
                            loading="lazy"
                            className="h-16 w-16 shrink-0 rounded-[14px] bg-black/40 object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        )}
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Mobile Left Drawer Navigation — Frosted Nholm Sheet */}
      {typeof window !== 'undefined' && isMobileMenuOpen && createPortal(
        <AnimatePresence>
          <div className="fixed inset-0 z-[20000] flex">
            <div
              className="absolute inset-0 bg-black/55 backdrop-blur-md"
              onClick={() => setIsMobileMenuOpen(false)}
            />

            <motion.div
              initial={{ x: '-100%', opacity: 0.9 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: '-100%', opacity: 0.9 }}
              transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
              className="relative z-10 flex h-full w-72 flex-col justify-between overflow-y-auto rounded-r-[32px] p-6"
              style={{
                backgroundColor: 'rgba(18, 18, 23, 0.9)',
                backdropFilter: 'blur(32px) saturate(1.5)',
                WebkitBackdropFilter: 'blur(32px) saturate(1.5)',
                boxShadow: '24px 0 64px rgba(0, 0, 0, 0.7)',
                fontFamily: 'var(--font-m3-display), var(--font-m3-body), ui-rounded, sans-serif',
              }}
            >
              <div className="space-y-5">
                <div className="flex items-center justify-between">
                  <span className="text-[20px] font-semibold tracking-tight text-white">OtakuVerse</span>
                  <button
                    type="button"
                    onClick={() => setIsMobileMenuOpen(false)}
                    aria-label="Close menu"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-zinc-300"
                  >
                    <KagemiIcon name="close" size={16} />
                  </button>
                </div>

                {!user && (
                  <button
                    type="button"
                    onClick={() => { setIsMobileMenuOpen(false); onAuthRequired(); }}
                    className="h-10 w-full rounded-full bg-white text-[13.5px] font-semibold text-[#09090b]"
                  >
                    Sign in
                  </button>
                )}

                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => { playGummyTap(); setActiveTab('feed'); setIsMobileMenuOpen(false); }}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-full px-4 py-2.5 text-[14px] font-medium transition-colors',
                      activeTab === 'feed' ? 'bg-white text-[#09090b] font-semibold' : 'text-zinc-300 hover:bg-white/[0.06]'
                    )}
                  >
                    <KagemiIcon name="home" size={18} active={activeTab === 'feed'} cutoutColor="#ffffff" />
                    <span>Feed</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => { playGummyTap(); setActiveTab('clans'); setIsMobileMenuOpen(false); }}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-full px-4 py-2.5 text-[14px] font-medium transition-colors',
                      activeTab === 'clans' ? 'bg-white text-[#09090b] font-semibold' : 'text-zinc-300 hover:bg-white/[0.06]'
                    )}
                  >
                    <KagemiIcon name="shield" size={18} active={activeTab === 'clans'} cutoutColor="#ffffff" />
                    <span>Clans</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => { playGummyTap(); setActiveTab('news'); setIsMobileMenuOpen(false); }}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-full px-4 py-2.5 text-[14px] font-medium transition-colors',
                      activeTab === 'news' ? 'bg-white text-[#09090b] font-semibold' : 'text-zinc-300 hover:bg-white/[0.06]'
                    )}
                  >
                    <KagemiIcon name="globe" size={18} active={activeTab === 'news'} cutoutColor="#ffffff" />
                    <span>News</span>
                  </button>

                  <Link
                    href="/messages"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="flex w-full items-center justify-between rounded-full px-4 py-2.5 text-[14px] font-medium text-zinc-300 hover:bg-white/[0.06]"
                  >
                    <span className="flex items-center gap-3">
                      <KagemiIcon name="message" size={18} />
                      <span>Messages</span>
                    </span>
                    {hasUnreadMessages && (
                      <span className="rounded-full bg-[#f3e6cc] px-2 py-0.5 text-[11px] font-semibold text-[#161412]">New</span>
                    )}
                  </Link>

                  <Link
                    href="/rooms"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="flex w-full items-center gap-3 rounded-full px-4 py-2.5 text-[14px] font-medium text-zinc-300 hover:bg-white/[0.06]"
                  >
                    <KagemiIcon name="tv" size={18} />
                    <span>Watch Rooms</span>
                  </Link>

                  <Link
                    href="/settings"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="flex w-full items-center gap-3 rounded-full px-4 py-2.5 text-[14px] font-medium text-zinc-300 hover:bg-white/[0.06]"
                  >
                    <KagemiIcon name="settings" size={18} />
                    <span>Settings</span>
                  </Link>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  if (user) {
                    setActiveTab('feed');
                    setTimeout(() => document.getElementById('composer-input')?.focus(), 60);
                  } else onAuthRequired();
                }}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#f3e6cc] text-[14px] font-semibold text-[#161412]"
              >
                <KagemiIcon name="plus" size={18} strokeWidth={2.7} />
                <span>New Post</span>
              </button>
            </motion.div>
          </div>
        </AnimatePresence>,
        document.body
      )}

      {/* Nholm Comments Modal */}
      <NholmCommentsModal
        post={activePostForComments}
        comments={comments}
        onClose={() => setActivePostForComments(null)}
        onPostComment={async (text, parentId) => {
          if (!user) {
            onAuthRequired();
            return;
          }
          const { error } = await supabase.from('social_comments').insert({
            post_id: activePostForComments!.id,
            user_id: user.id,
            parent_id: parentId || null,
            content: text
          });
          if (error) throw error;
          fetchComments(activePostForComments!.id);
          fetchPosts();
          toast.success("Comment posted");
        }}
        user={user}
      />

      {/* News View Dialog Modal */}
      <Dialog open={!!activeNewsItem} onOpenChange={() => setActiveNewsItem(null)}>
        <DialogContent className="bg-[#0d0d10] border border-white/10 text-white rounded-3xl p-0 shadow-2xl flex flex-col overflow-hidden [&>button]:right-6 [&>button]:top-6 [&>button]:text-zinc-400 hover:[&>button]:text-white" style={{ maxHeight: "calc(100dvh - var(--nav-height-top) - var(--nav-height-bottom) - 30px)" }}>
          {activeNewsItem && (
            <>
              <DialogHeader className="border-b border-white/10 p-6 pb-4 shrink-0 bg-[#0a0a0d] z-10">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 pr-4 min-w-0 flex-1">
                    <img src={activeNewsItem.user?.avatar?.large} alt="" className="w-10 h-10 rounded-full border border-white/10 object-cover shrink-0" />
                    <div className="min-w-0">
                      <DialogTitle className="text-sm font-bold text-white leading-tight line-clamp-2">{activeNewsItem.title}</DialogTitle>
                      <span className="text-[10px] text-zinc-500 block mt-1">By {activeNewsItem.user?.name} on {new Date(activeNewsItem.createdAt * 1000).toLocaleDateString()}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveNewsItem(null)}
                    className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-zinc-300 hover:text-white border border-white/15 backdrop-blur-md transition-colors cursor-pointer shrink-0"
                    title="Close news thread"
                  >
                    <X size={16} />
                  </button>
                </div>
              </DialogHeader>
              <div className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-8">
                <div 
                  className="prose prose-invert prose-sm max-w-none prose-a:text-primary-400 prose-img:rounded-xl prose-img:border prose-img:border-white/10 leading-relaxed text-zinc-300"
                  dangerouslySetInnerHTML={{ __html: activeNewsItem.body }} 
                />
                
                <div className="pt-6 border-t border-white/10 flex flex-col h-full flex-1 min-h-[300px]">
                  <div className="flex items-center justify-between mb-4 shrink-0">
                    <h4 className="text-xs font-black uppercase tracking-widest text-primary-500 flex items-center gap-2">
                      <MessageSquare size={14} /> Comments ({newsComments.length})
                    </h4>
                    <button
                      type="button"
                      onClick={() => setActiveNewsItem(null)}
                      className="px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 text-zinc-300 hover:text-white border border-white/15 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer backdrop-blur-md"
                    >
                      <X size={12} /> Close
                    </button>
                  </div>
                  
                  {/* News Comment Threads */}
                  <div className="flex-1 overflow-y-auto no-scrollbar py-2 space-y-4">
                    {newsComments.length === 0 ? (
                      <div className="text-center py-10 text-zinc-500 text-xs">Be the first to comment!</div>
                    ) : (
                      [...newsComments].reverse().map(c => (
                        <FacebookCommentBubble
                          key={c.id}
                          comment={c}
                          onReply={(id, name) => setNewsReplyTarget({ id, name })}
                        />
                      ))
                    )}
                  </div>

                  {/* Comment Input */}
                  <div className="pt-3 border-t border-white/10 space-y-2 shrink-0 bg-[#0d0d10] pb-2">
                    {newsReplyTarget && (
                      <div className="text-[10px] text-primary-400 flex items-center justify-between bg-primary-600/10 p-2 rounded-xl border border-primary-500/20">
                        <span>Replying to <strong>@{newsReplyTarget.name}</strong></span>
                        <button onClick={() => setNewsReplyTarget(null)} className="text-zinc-400 hover:text-white"><X size={12} /></button>
                      </div>
                    )}
                    <div className="flex gap-2.5">
                      <ProfileAvatar profile={user ? (user.user_metadata || user) : travellerProfile} className="w-8 h-8" />
                      <input
                        type="text"
                        value={newsCommentText}
                        onChange={e => setNewsCommentText(e.target.value)}
                        placeholder="Write a comment..."
                        className="flex-1 bg-black/50 border border-white/10 rounded-full px-4 py-2 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-primary-500"
                      />
                      <button
                        onClick={handlePostNewsComment}
                        disabled={!newsCommentText.trim()}
                        className="px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:opacity-40 text-white rounded-full text-xs font-bold uppercase transition-all shrink-0"
                      >
                        Send
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>




      <ImageLightbox isOpen={lightbox.isOpen} src={lightbox.src} onClose={() => setLightbox({ isOpen: false, src: '' })} />
    </div>
  );
}

// --- SUB COMPONENTS ---

function NavButton({
  iconName,
  label,
  active,
  collapsed,
  onClick,
  badge,
}: {
  iconName: 'home' | 'shield' | 'user' | 'globe' | 'message' | 'tv';
  label: string;
  active?: boolean;
  collapsed?: boolean;
  onClick?: () => void;
  badge?: number | boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => {
        playGummyTap();
        onClick?.();
      }}
      title={label}
      className={cn(
        'exp-press relative flex h-11 items-center justify-start rounded-full pl-[12px] overflow-hidden transition-[width,padding,background-color,color] duration-[380ms] ease-[cubic-bezier(0.32,0.72,0,1)] select-none cursor-pointer',
        collapsed ? 'w-11 pr-0' : 'w-full pr-4',
        active
          ? 'bg-white text-[#09090b] font-semibold'
          : 'text-zinc-300 hover:bg-white/[0.07] hover:text-white'
      )}
    >
      <KagemiIcon
        name={iconName}
        size={20}
        active={active}
        cutoutColor={active ? '#ffffff' : '#09090b'}
        className="shrink-0"
      />
      <span
        className={cn(
          'flex items-center justify-between overflow-hidden whitespace-nowrap text-left text-[14.5px] transition-[opacity,max-width,margin] duration-[280ms] ease-[cubic-bezier(0.32,0.72,0,1)]',
          collapsed ? 'ml-0 max-w-0 opacity-0 flex-none' : 'ml-3 max-w-[180px] opacity-100 flex-1'
        )}
      >
        <span>{label}</span>
        {!!badge && (
          <span className="rounded-full bg-[#f3e6cc] px-2 py-0.5 text-[11px] font-semibold text-[#161412]">
            New
          </span>
        )}
      </span>
    </button>
  );
}

const PostItem = React.forwardRef<HTMLDivElement, any>(({ post, highlightId, onLike, onComment, onShare, onBookmark, onDelete, onImageClick, currentUserId }, ref) => {
   return (
      <div ref={ref} className={`flex gap-3.5 p-4 border-b border-white/10 hover:bg-white/5 transition-colors cursor-pointer ${highlightId === post.id ? 'bg-white/10' : ''}`} onClick={(e) => {
          const target = e.target as HTMLElement;
          if (!target.closest('button') && !target.closest('.image-grid')) {
             onComment();
          }
      }}>
         <div className="w-10 h-10 shrink-0">
             <ProfileAvatar profile={post.user} className="w-10 h-10 cursor-pointer" />
         </div>

         <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
               <div className="flex items-center gap-1.5 truncate">
                  <span 
                      className="font-bold text-sm text-white hover:underline cursor-pointer truncate"
                      onClick={(e) => { e.stopPropagation(); window.location.href = `/profile/${post.user?.username}`; }}
                  >{post.user?.username || 'Otaku Explorer'}</span>
                  <UserTitleBadge user={post.user} className="shrink-0" />
                  <span className="text-zinc-500 text-xs truncate">@{post.user?.username?.toLowerCase().replace(/\s/g, '')}</span>
                  <span className="text-zinc-500 text-xs">·</span>
                  <span className="text-zinc-500 text-xs shrink-0">{formatDistanceToNow(new Date(post.created_at), { addSuffix: false })}</span>
               </div>
            </div>

            <p className="text-xs sm:text-sm text-white mt-1.5 whitespace-pre-wrap leading-relaxed">{post.content}</p>

            {post.images && post.images.length > 0 && (
                <div className={`mt-3 rounded-2xl overflow-hidden border border-white/10 image-grid ${post.images.length === 1 ? 'grid-cols-1' : 'grid-cols-2'} grid gap-1`}>
                    {post.images.map((img: string, i: number) => (
                        <div key={i} className="relative bg-zinc-900 cursor-pointer hover:brightness-110 transition-all" onClick={(e) => { e.stopPropagation(); onImageClick(getOptimizedImageUrl(img)); }}>
                           <img src={getOptimizedImageUrl(img)} className="w-full h-full object-cover aspect-video sm:aspect-square" alt="Post media" />
                        </div>
                    ))}
                </div>
            )}

            {/* Action Bar */}
            <div className="flex justify-between items-center mt-3 text-zinc-500 max-w-md">
                <button onClick={(e) => { e.stopPropagation(); onComment(); }} className="flex items-center gap-1.5 hover:text-blue-400 transition-colors">
                   <MessageCircle size={16} />
                   <span className="text-xs font-bold">{post.comments_count > 0 ? post.comments_count : ''}</span>
                </button>
                <button onClick={(e) => { e.stopPropagation(); onLike(); }} className={`flex items-center gap-1.5 transition-colors ${post.is_liked_by_user ? 'text-pink-500' : 'hover:text-pink-500'}`}>
                   <Heart size={16} className={post.is_liked_by_user ? 'fill-current' : ''} />
                   <span className="text-xs font-bold">{post.likes_count > 0 ? post.likes_count : ''}</span>
                </button>
                <button onClick={(e) => { e.stopPropagation(); onShare(); }} className="hover:text-white transition-colors">
                   <Share2 size={16} />
                </button>
            </div>
         </div>
      </div>
   );
});

function flattenReplies(replies: any[], parentUsername?: string): any[] {
  let flat: any[] = [];
  if (!replies || replies.length === 0) return flat;
  
  for (const r of replies) {
    const item = {
      ...r,
      replyToUser: parentUsername || r.reply_to_username || r.parent_username
    };
    flat.push(item);
    if (r.replies && r.replies.length > 0) {
      flat = flat.concat(flattenReplies(r.replies, r.user?.username || r.user?.name || 'User'));
    }
  }
  return flat;
}

// --- FACEBOOK-STYLE COMMENT BUBBLE COMPONENT ---
function FacebookCommentBubble({ comment, onReply, isReply = false }: { comment: Comment; onReply: (id: string, name: string) => void; isReply?: boolean }) {
  const [likesCount, setLikesCount] = useState(0);
  const [hasLiked, setHasLiked] = useState(false);

  const flatChildReplies = useMemo(() => {
    if (isReply) return [];
    return flattenReplies(comment.replies || [], comment.user?.username || 'User');
  }, [comment.replies, comment.user?.username, isReply]);

  return (
    <div className="flex gap-2.5 items-start group">
      <div className={`${isReply ? 'w-6 h-6' : 'w-8 h-8'} shrink-0 relative mt-1`}>
        <ProfileAvatar profile={comment.user} className={`${isReply ? 'w-6 h-6' : 'w-8 h-8'} cursor-pointer mt-0.5`} />
      </div>

      <div className="flex-1 min-w-0 space-y-1">
        {/* Gray Comment Bubble */}
        <div className="bg-[#18191c] border border-white/5 p-3 rounded-2xl rounded-tl-xs shadow-md inline-block max-w-full">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-xs text-white hover:underline cursor-pointer">
              {comment.user?.username || 'User'}
            </span>
            <UserTitleBadge user={comment.user} />
          </div>
          <p className="text-xs text-zinc-200 mt-1 whitespace-pre-wrap leading-relaxed">
            {isReply && (comment as any).replyToUser && (
              <span className="text-primary-400 font-semibold mr-1.5 hover:underline cursor-pointer">
                @{(comment as any).replyToUser}
              </span>
            )}
            {comment.content}
          </p>
        </div>

        {/* Action Buttons Below Bubble */}
        <div className="flex items-center gap-4 text-[10px] text-zinc-400 pl-2 font-bold">
          <button
            onClick={() => {
              setHasLiked(!hasLiked);
              setLikesCount(prev => hasLiked ? prev - 1 : prev + 1);
            }}
            className={`hover:underline ${hasLiked ? 'text-primary-400' : 'hover:text-white'}`}
          >
            Like {likesCount > 0 && `(${likesCount})`}
          </button>

          <button
            onClick={() => onReply(comment.id, comment.user?.username || 'User')}
            className="hover:underline hover:text-white"
          >
            Reply
          </button>

          <span className="text-zinc-600 font-normal">
            {formatDistanceToNow(new Date(comment.created_at), { addSuffix: false })}
          </span>
        </div>

        {/* Single Flat Linear Column for ALL Descendant Replies */}
        {!isReply && flatChildReplies.length > 0 && (
          <div className="pl-6 sm:pl-8 border-l border-white/10 mt-2.5 space-y-3">
            {flatChildReplies.map((reply: any) => (
              <FacebookCommentBubble key={reply.id} comment={reply} onReply={onReply} isReply={true} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
