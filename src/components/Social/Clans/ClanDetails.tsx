"use client";

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Shield, Users, Lock, Globe, MessageSquare, ChevronLeft, Settings, Image as ImageIcon, Flame, X, ArrowUp, UserCheck, Check, Bot, Loader2, Trash2, Camera, Move, Upload, Trophy, ChevronRight } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { toast } from '@/lib/toast';
import { Clan } from './ClanSystem';
import ClanEmblemModal, { ANIME_CLAN_EMBLEMS } from './ClanEmblemModal';
import ProfileAvatar from '@/components/User/ProfileAvatar';
import ClanLevelBadge, { getClanBadgeInfo, ClanShieldBadge, ClanXPProgressBar, addClanXP, CLAN_RANKS } from './ClanLevelBadge';
import { getLevelColors } from '@/components/User/FantasyFrame';
import NholmPostCard from '../NholmPostCard';
import NholmPostComposer from '../NholmPostComposer';
import NholmCommentsModal from '../NholmCommentsModal';
import MonetLineIcon from '@/components/UIx/MonetLineIcon';
import { playGummyPop } from '@/lib/audioManager';
import { extractMonetSeed, buildMonetPalette, applyMonetToElement } from '@/lib/monetTheme';
import { getDisplayName } from '@/lib/identity';

export default function ClanDetails({ clan, onBack, onUpdate }: { clan: Clan, onBack: () => void, onUpdate: () => void }) {
  const router = useRouter();
  const { user, profile } = useAuth();
  const [localClan, setLocalClan] = useState<Clan>(clan);
  const [unreadCount, setUnreadCount] = useState(0);
  const [activePostForComments, setActivePostForComments] = useState<any | null>(null);
  const [comments, setComments] = useState<any[]>([]);
  const [members, setMembers] = useState<any[]>([]);
  const [posts, setPosts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [rankListModalOpen, setRankListModalOpen] = useState(false);
  const feedRef = useRef<HTMLDivElement>(null);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (e.currentTarget.scrollTop > 100) {
      setShowScrollTop(true);
    } else {
      setShowScrollTop(false);
    }
  };

  // Slide-Over Panel States
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<'about' | 'members' | 'manage'>('about');
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const [emblemModalOpen, setEmblemModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    description: clan.description || '',
    privacy: clan.privacy || 'public',
    alpha_settings: (clan as any)?.alpha_settings || {
      enabled: false,
      auto_approve_joins: false,
      moderation_rules: ''
    }
  });

  // Cover Photo Repositioning & Update State
  const [isRepositioning, setIsRepositioning] = useState(false);
  const [coverYPercent, setCoverYPercent] = useState<number>((clan as any).cover_position || 50);
  const [initialCoverY, setInitialCoverY] = useState<number>(50);
  const [tempCoverSrc, setTempCoverSrc] = useState<string | null>(null);
  const [isDraggingCover, setIsDraggingCover] = useState(false);
  const [coverDragStartY, setCoverDragStartY] = useState(0);
  const [coverMenuOpen, setCoverMenuOpen] = useState(false);
  const coverFileInputRef = useRef<HTMLInputElement>(null);
  const coverBannerRef = useRef<HTMLDivElement>(null);

  const handleCoverFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        setTempCoverSrc(reader.result as string);
        setInitialCoverY(coverYPercent);
        setIsRepositioning(true);
        setCoverMenuOpen(false);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleCoverMouseDown = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isRepositioning) return;
    setIsDraggingCover(true);
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    setCoverDragStartY(clientY);
  };

  const handleCoverMouseMove = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDraggingCover || !isRepositioning || !coverBannerRef.current) return;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    const deltaY = clientY - coverDragStartY;
    const bannerHeight = coverBannerRef.current.clientHeight || 300;
    
    // Calculate percentage delta
    const percentDelta = (deltaY / bannerHeight) * -100;
    let newPercent = coverYPercent + percentDelta;
    if (newPercent < 0) newPercent = 0;
    if (newPercent > 100) newPercent = 100;

    setCoverYPercent(newPercent);
    setCoverDragStartY(clientY);
  };

  const handleCoverMouseUp = () => {
    setIsDraggingCover(false);
  };

  const handleSaveCover = async () => {
    setSaving(true);
    let finalBannerUrl = tempCoverSrc || localClan.banner_url || "https://images.unsplash.com/photo-1618336753974-aae8e04506aa?q=80&w=2000";

    // If new image uploaded, convert cropped viewport to clean canvas PNG or save data URL
    if (tempCoverSrc && coverBannerRef.current) {
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 400;
      const ctx = canvas.getContext('2d');
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = async () => {
        if (ctx) {
          ctx.clearRect(0, 0, 1200, 400);
          const aspect = img.height / img.width;
          const drawWidth = 1200;
          const drawHeight = drawWidth * aspect;
          const overflowY = Math.max(0, drawHeight - 400);
          const offsetY = -1 * (overflowY * (coverYPercent / 100));
          ctx.drawImage(img, 0, offsetY, drawWidth, drawHeight);
          finalBannerUrl = canvas.toDataURL('image/jpeg', 0.85);
        }

        const { error } = await supabase.from('clans').update({ 
          banner_url: finalBannerUrl,
          cover_position: Math.round(coverYPercent)
        }).eq('id', clan.id);

        setSaving(false);
        if (error) {
          toast.error("Failed to update cover photo");
        } else {
          toast.success("Cover photo updated!");
          setLocalClan(prev => ({ ...prev, banner_url: finalBannerUrl, cover_position: Math.round(coverYPercent) } as any));
          setIsRepositioning(false);
          setTempCoverSrc(null);
          onUpdate();
        }
      };
      img.src = tempCoverSrc;
      return;
    }

    const { error } = await supabase.from('clans').update({ 
      banner_url: finalBannerUrl,
      cover_position: Math.round(coverYPercent)
    }).eq('id', clan.id);

    setSaving(false);
    if (error) {
      toast.error("Failed to update cover position");
    } else {
      toast.success("Cover position saved!");
      setLocalClan(prev => ({ ...prev, cover_position: Math.round(coverYPercent) } as any));
      setIsRepositioning(false);
      setTempCoverSrc(null);
      onUpdate();
    }
  };

  const handleCancelCoverReposition = () => {
    setIsRepositioning(false);
    setTempCoverSrc(null);
    setCoverYPercent(initialCoverY);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    
    const findPortal = () => {
      const el = document.getElementById('clan-sidebar-portal');
      if (el) setPortalTarget(el);
      return !!el;
    };

    if (!findPortal()) {
      const interval = setInterval(() => {
        if (findPortal()) clearInterval(interval);
      }, 50);
      return () => clearInterval(interval);
    }
  }, []);

  // Auto-adapt Scoped Monet Theme from Clan Avatar + Cover Image
  const clanHeroRef = useRef<HTMLDivElement>(null);
  const [monetAccent, setMonetAccent] = useState<string>('#f3e6cc');
  const [monetGlow, setMonetGlow] = useState<string>('rgba(243, 230, 204, 0.14)');

  useEffect(() => {
    const primaryImg = localClan.avatar_url || localClan.banner_url || '';
    const isRemote = /^https?:\/\//i.test(primaryImg);
    if (!primaryImg || !isRemote) {
      setMonetAccent('#f3e6cc');
      setMonetGlow('rgba(243, 230, 204, 0.14)');
      return;
    }

    let cancelled = false;
    extractMonetSeed(primaryImg, localClan.id, localClan.name)
      .then((seed) => {
        if (cancelled) return;
        const pal = buildMonetPalette(seed);
        if (clanHeroRef.current) {
          applyMonetToElement(clanHeroRef.current, pal);
        }
        const resolved = (pal as any)?.cream || (pal as any)?.accent || (pal as any)?.primary;
        if (typeof resolved === 'string' && resolved.startsWith('#')) {
          setMonetAccent(resolved);
          setMonetGlow(`${resolved}24`);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMonetAccent('#f3e6cc');
          setMonetGlow('rgba(243, 230, 204, 0.14)');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [localClan.avatar_url, localClan.banner_url, localClan.id, localClan.name]);

  const themeColor = monetAccent;

  useEffect(() => {
    setLocalClan(clan);
    setFormData({
      description: clan.description || '',
      privacy: clan.privacy || 'public',
      alpha_settings: (clan as any)?.alpha_settings || {
        enabled: false,
        auto_approve_joins: false,
        moderation_rules: ''
      }
    });
  }, [clan]);

  useEffect(() => {
    const handleLevelUp = (e: any) => {
      if (e.detail?.clanId === localClan.id) {
        toast.success(`🎉 CLAN LEVEL UP! Reached Level ${e.detail.level} (${e.detail.title})!`);
        fetchDetails();
      }
    };
    window.addEventListener('clan-level-up', handleLevelUp);
    return () => window.removeEventListener('clan-level-up', handleLevelUp);
  }, [localClan.id]);

  // Check if current user is admin/owner
  const currentUserMember = members.find(m => m.user_id === user?.id);
  const isAdmin = currentUserMember && ['owner', 'admin'].includes(currentUserMember.role);
  const isClanOwner = Boolean(user && localClan.owner_id === user.id);
  const isMember = isClanOwner || !!currentUserMember;

  useEffect(() => {
    fetchDetails();
    
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('shadow-clan-enter'));
    }

    if (supabase) {
      const channel = supabase
        .channel(`clan_details_${clan.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'social_posts', filter: `clan_id=eq.${clan.id}` }, () => fetchDetails())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'clan_members', filter: `clan_id=eq.${clan.id}` }, () => fetchDetails())
        .subscribe();
      return () => { 
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('shadow-clan-exit'));
        }
        supabase.removeChannel(channel); 
      };
    } else {
      return () => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('shadow-clan-exit'));
        }
      };
    }
  }, [clan.id]);

  const [requests, setRequests] = useState<any[]>([]);

  const handleSelectEmblem = async (url: string) => {
    setSaving(true);
    const { error } = await supabase.from('clans').update({ avatar_url: url }).eq('id', clan.id);
    setSaving(false);
    if (error) {
        toast.error("Failed to update emblem");
    } else {
        toast.success("Clan emblem updated");
        setLocalClan(prev => ({...prev, avatar_url: url}));
        onUpdate();
    }
  };

  const [alphaProfile, setAlphaProfile] = useState<any>(null);

  useEffect(() => {
    const loadAlpha = async () => {
      const { data } = await supabase.from('profiles').select('*').ilike('username', 'Alpha').single();
      if (data) setAlphaProfile(data);
    };
    loadAlpha();
  }, []);

  const handleInstallAlpha = async () => {
    setSaving(true);
    const { data: alphaUser } = await supabase.from('profiles').select('*').ilike('username', 'Alpha').single();

    const updatedAlpha = {
      enabled: true,
      auto_approve_joins: false,
      moderation_rules: 'First Shadow protocol active. Moderating discourse and preserving order.'
    };

    if (alphaUser) {
      setAlphaProfile(alphaUser);
      await supabase.from('clan_members').upsert({
        clan_id: clan.id,
        user_id: alphaUser.id,
        role: 'admin'
      });
    }

    const { error } = await supabase.from('clans')
      .update({ 
        alpha_settings: updatedAlpha,
        alpha_id: alphaUser?.id || null 
      })
      .eq('id', clan.id);
      
    setSaving(false);
    if (error) {
      toast.error("Failed to recruit Alpha AI");
    } else {
      toast.success("Alpha AI recruited to clan!");
      const newClan = { ...localClan, alpha_settings: updatedAlpha, alpha_id: alphaUser?.id };
      setLocalClan(newClan as any);
      setFormData(prev => ({ ...prev, alpha_settings: updatedAlpha }));
      fetchDetails();
      onUpdate();
    }
  };

  const handleSaveConfig = async () => {
    setSaving(true);
    const { error } = await supabase.from('clans')
      .update({
        description: formData.description,
        privacy: formData.privacy,
        alpha_settings: formData.alpha_settings,
      })
      .eq('id', clan.id);
      
    setSaving(false);
    if (error) {
        toast.error("Failed to update clan settings");
    } else {
        toast.success("Clan settings saved successfully");
        setLocalClan(prev => ({...prev, ...formData}));
        onUpdate();
    }
  };

  const updateRole = async (userId: string, newRole: string) => {
    await supabase.from('clan_members').update({ role: newRole }).eq('clan_id', clan.id).eq('user_id', userId);
    toast.success("Member role updated");
    fetchDetails();
  };

  const kickMember = async (userId: string) => {
    if(!confirm("Are you sure you want to remove this member from the clan?")) return;
    await supabase.from('clan_members').delete().eq('clan_id', clan.id).eq('user_id', userId);
    toast.success("Member removed");
    fetchDetails();
  };

  const handleRequest = async (reqId: string, userId: string, action: 'approved' | 'rejected') => {
    await supabase.from('clan_requests').update({ status: action }).eq('id', reqId);
    if (action === 'approved') {
        await supabase.from('clan_members').insert({ clan_id: clan.id, user_id: userId, role: 'member' });
        toast.success("Member accepted into clan");
        onUpdate();
    } else {
        toast.success("Request rejected");
    }
    fetchDetails();
  };

  const fetchDetails = async () => {
    setLoading(true);
    try {
      // 1. Fetch Members & Profiles robustly
      const { data: rawMemData } = await supabase
        .from('clan_members')
        .select('*')
        .eq('clan_id', clan.id);
      
      if (rawMemData && rawMemData.length > 0) {
        const uIds = rawMemData.map((m: any) => m.user_id);
        const { data: pData } = await supabase.from('profiles').select('*').in('user_id', uIds);
        const { data: pDataId } = await supabase.from('profiles').select('*').in('id', uIds);
        const allProfs = [...(pData || []), ...(pDataId || [])];

        const mappedMembers = rawMemData.map((m: any) => ({
          ...m,
          profiles: allProfs.find((p: any) => p.user_id === m.user_id || p.id === m.user_id) || { username: 'Otaku Explorer', level: 1 }
        }));
        setMembers(mappedMembers);
      } else {
        setMembers([]);
      }

      // 2. Fetch Pending Join Requests & Profiles robustly
      const { data: rawReqData } = await supabase
        .from('clan_requests')
        .select('*')
        .eq('clan_id', clan.id)
        .eq('status', 'pending');

      if (rawReqData && rawReqData.length > 0) {
        const reqUIds = rawReqData.map((r: any) => r.user_id);
        const { data: rpData } = await supabase.from('profiles').select('*').in('user_id', reqUIds);
        const { data: rpDataId } = await supabase.from('profiles').select('*').in('id', reqUIds);
        const allReqProfs = [...(rpData || []), ...(rpDataId || [])];

        const mappedRequests = rawReqData.map((r: any) => ({
          ...r,
          profiles: allReqProfs.find((p: any) => p.user_id === r.user_id || p.id === r.user_id) || { username: 'Applicant', level: 1 }
        }));
        setRequests(mappedRequests);
      } else {
        setRequests([]);
      }

      // 3. Fetch Clan Feed Posts
      const { data: postData } = await supabase
        .from('social_posts')
        .select(`*, profiles(username, avatar_url, level, role, admin_title, title, frame_id, show_level)`)
        .eq('clan_id', clan.id)
        .order('created_at', { ascending: false });

      const postsWithMetadata = await Promise.all((postData || []).map(async (post: any) => {
        const { count: lc } = await supabase.from('social_likes').select('*', { count: 'exact', head: true }).eq('post_id', post.id);
        const { count: cc } = await supabase.from('social_comments').select('*', { count: 'exact', head: true }).eq('post_id', post.id);
        let isLiked = false;
        if (user) {
          const { data: likeData } = await supabase.from('social_likes').select('user_id').eq('post_id', post.id).eq('user_id', user.id).maybeSingle();
          isLiked = !!likeData;
        }

        const { data: latestComment } = await supabase.from('social_comments')
          .select('content, user:profiles(username)')
          .eq('post_id', post.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        return {
          ...post,
          likes_count: lc || 0,
          comments_count: cc || 0,
          is_liked_by_user: isLiked,
          latest_comment: latestComment || null,
          user: post.profiles || post.user
        };
      }));

      const { data: updatedClanData } = await supabase
        .from('clans')
        .select('*')
        .eq('id', clan.id)
        .single();
      if (updatedClanData) setLocalClan(prev => ({ ...prev, ...updatedClanData }));

      setPosts(postsWithMetadata);

      if (user) {
          const { data: conv } = await supabase.from('chat_conversations').select('id').eq('clan_id', clan.id).single();
          if (conv) {
              const { data: participant } = await supabase.from('chat_participants').select('last_read_at').eq('conversation_id', conv.id).eq('user_id', user.id).single();
              if (participant) {
                  const { count } = await supabase.from('chat_messages').select('*', { count: 'exact', head: true }).eq('conversation_id', conv.id).gt('created_at', participant.last_read_at || '1970-01-01T00:00:00Z');
                  setUnreadCount(count || 0);
              }
          }
      }
    } catch(err) {
      console.error(err);
    }
    setLoading(false);
  };

  const handleLike = async (post: any) => {
    if (!user) {
      return toast.error("Please login to like posts");
    }
    if (post.is_liked_by_user) {
      await supabase.from('social_likes').delete().eq('post_id', post.id).eq('user_id', user.id);
    } else {
      await supabase.from('social_likes').insert({ post_id: post.id, user_id: user.id });
    }
    fetchDetails();
  };

  const handleJoinRequest = async () => {
    if (!user) return toast.error("Please login to join");
    if ((clan as any).is_auto_join) {
        await supabase.from('clan_members').insert({ clan_id: clan.id, user_id: user.id, role: 'member' });
        await addClanXP(supabase, localClan.id, 100);
        toast.success("Joined Clan! +100 CP");
        onUpdate();
        fetchDetails();
    } else {
        await supabase.from('clan_requests').insert({ clan_id: clan.id, user_id: user.id });
        toast.success("Request sent!");
    }
  };

  const [newPost, setNewPost] = useState('');
  const handlePost = async () => {
    if(!newPost.trim() || !user) return;
    await supabase.from('social_posts').insert({
        clan_id: clan.id,
        user_id: user.id,
        content: newPost
    });
    await addClanXP(supabase, localClan.id, 50);
    toast.success("+50 CP (Clan Points)!");
    setNewPost('');
    fetchDetails();
  };

  const headerClanLevel = (localClan as any).level || 1;
  const headerBadgeInfo = getClanBadgeInfo(headerClanLevel);
  const headerColors = headerBadgeInfo.color;

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-transparent">
        <button
          onClick={onBack}
          aria-label="Back to Clans"
          className="absolute left-4 top-4 z-50 flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-xl transition-colors hover:bg-black/75 cursor-pointer"
        >
          <ChevronLeft size={19} />
        </button>

        {/* Seamless Cover & Editorial Clan Header (Scoped Monet Theme) */}
        <div
          ref={clanHeroRef}
          className="relative w-full shrink-0 overflow-hidden rounded-[28px] bg-[#0d0d11]"
          style={{ boxShadow: `0 24px 60px -30px ${monetGlow}` }}
        >
            <div
              ref={coverBannerRef}
              onClick={() => {
                if (typeof window !== 'undefined' && window.innerWidth < 768 && isAdmin && !isRepositioning) {
                  setCoverMenuOpen(prev => !prev);
                }
              }}
              onMouseDown={handleCoverMouseDown}
              onMouseMove={handleCoverMouseMove}
              onMouseUp={handleCoverMouseUp}
              onTouchStart={handleCoverMouseDown}
              onTouchMove={handleCoverMouseMove}
              onTouchEnd={handleCoverMouseUp}
              className={`group relative flex min-h-[240px] w-full flex-col justify-end overflow-hidden select-none sm:min-h-[290px] ${
                isRepositioning ? 'z-40 cursor-grab active:cursor-grabbing ring-2 ring-[#f3e6cc]/60' : ''
              }`}
            >
                <img
                  src={tempCoverSrc || localClan.banner_url || "https://images.unsplash.com/photo-1618336753974-aae8e04506aa?q=80&w=2000"}
                  alt="Clan Cover"
                  draggable={false}
                  style={{ objectPosition: `center ${coverYPercent}%` }}
                  className="absolute inset-0 w-full h-full object-cover opacity-90 transition-all duration-75 pointer-events-none"
                />

                {/* Repositioning Instruction Overlay Bar (Facebook Style) */}
                {isRepositioning && (
                  <div className="absolute top-4 inset-x-4 z-50 bg-black/85 backdrop-blur-xl border border-white/20 p-3 rounded-2xl flex items-center justify-between shadow-2xl animate-fade-in">
                    <div className="flex items-center gap-2 text-xs font-bold text-white pl-2">
                      <Move size={16} className="text-primary-400 animate-pulse" />
                      <span>Drag cover photo up or down to adjust position</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCancelCoverReposition}
                        className="px-3.5 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-bold transition-all border border-white/10 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveCover}
                        disabled={saving}
                        className="px-4 py-1.5 bg-primary-600 hover:bg-primary-500 text-white rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer border border-white/10 flex items-center gap-1.5"
                      >
                        {saving ? <Loader2 className="animate-spin" size={14} /> : <Check size={14} strokeWidth={3} />}
                        Save Changes
                      </button>
                    </div>
                  </div>
                )}

                {/* Edit Cover Photo Dropdown Trigger (For Admins Only: Hover on Desktop, Tap on Mobile) */}
                {isAdmin && !isRepositioning && (
                  <div className="absolute top-4 right-4 z-40 transition-all duration-300 md:opacity-0 md:group-hover:opacity-100">
                    <input
                      type="file"
                      ref={coverFileInputRef}
                      onChange={handleCoverFileChange}
                      accept="image/*"
                      className="hidden"
                    />

                    <div className="relative">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCoverMenuOpen(prev => !prev);
                        }}
                        className="px-3.5 py-2 bg-black/75 hover:bg-black/90 text-white rounded-2xl text-xs font-bold backdrop-blur-md border border-white/20 shadow-2xl transition-all flex items-center gap-2 cursor-pointer active:scale-95"
                      >
                        <Camera size={15} className="text-primary-400" />
                        <span>Edit Cover Photo</span>
                      </button>

                      {coverMenuOpen && (
                        <div className="absolute right-0 top-full mt-2 w-48 bg-[#0c0c12] border border-white/15 rounded-2xl shadow-2xl p-1.5 z-50 animate-in fade-in zoom-in-95 backdrop-blur-xl">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              coverFileInputRef.current?.click();
                              setCoverMenuOpen(false);
                            }}
                            className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-bold text-white hover:bg-white/10 flex items-center gap-2.5 transition-colors cursor-pointer"
                          >
                            <Upload size={14} className="text-primary-400" />
                            Upload Photo
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setInitialCoverY(coverYPercent);
                              setIsRepositioning(true);
                              setCoverMenuOpen(false);
                            }}
                            className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-bold text-white hover:bg-white/10 flex items-center gap-2.5 transition-colors cursor-pointer"
                          >
                            <Move size={14} className="text-primary-400" />
                            Reposition Cover
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Smooth Gradient Fade into Carbon Canvas */}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[85%] bg-gradient-to-t from-[#0d0d11] via-[#0d0d11]/80 to-transparent" />

                {/* Clan Identity Row */}
                <div className="relative z-20 flex flex-row items-end gap-4 px-5 pb-5 sm:gap-5 sm:px-7 sm:pb-6">
                    {/* Slim Monet Rank Frame Emblem */}
                    <div
                      className="relative z-30 h-20 w-20 shrink-0 overflow-hidden rounded-[22px] p-[2px] sm:h-24 sm:w-24"
                      style={{
                        background: `linear-gradient(145deg, ${headerColors.from}cc, ${headerColors.primary}aa, ${headerColors.secondary}66)`,
                      }}
                    >
                        <img
                          src={localClan.avatar_url || 'https://cdn.myanimelist.net/images/characters/8/422170.jpg'}
                          alt={localClan.name}
                          className="h-full w-full rounded-[20px] bg-[#0e0e12] object-cover"
                        />
                    </div>

                    {/* Title, Rank & Actions */}
                    <div className="flex min-w-0 flex-1 flex-col justify-end gap-2 pb-0.5 text-left">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 flex-wrap items-end gap-2.5">
                              <h1 className="truncate text-[22px] font-semibold leading-none tracking-tight text-white sm:text-[28px]">
                                  {localClan.name}
                              </h1>
                              <span
                                className="mb-[2px] inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium leading-none whitespace-nowrap"
                                style={{
                                  backgroundColor: `${headerColors.primary}1a`,
                                  color: headerColors.primary,
                                }}
                              >
                                <ClanShieldBadge level={headerClanLevel} size={13} showLevel={false} />
                                <span>{headerBadgeInfo.title}</span>
                              </span>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <p className="flex items-center gap-2 text-[12.5px] font-medium text-white/55">
                                <span className="inline-flex items-center gap-1">
                                  {localClan.privacy === 'private' ? <Lock size={12} /> : <Globe size={12} />}
                                  {localClan.privacy === 'private' ? 'Private' : 'Public'}
                                </span>
                                <span className="text-white/25">·</span>
                                <span>{Math.max(members.length, isClanOwner ? 1 : 0)} {Math.max(members.length, isClanOwner ? 1 : 0) === 1 ? 'member' : 'members'}</span>
                                <span className="text-white/25">·</span>
                                <span>Lv. {headerClanLevel}</span>
                            </p>

                            <div className="ml-auto flex shrink-0 items-center gap-2">
                                {isMember && (
                                  <button
                                    onClick={async () => {
                                        const { data: conv } = await supabase.from('chat_conversations').select('id').eq('clan_id', localClan.id).maybeSingle();
                                        if (conv) router.push(`/messages?chatId=${conv.id}`);
                                    }}
                                    className="relative flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.08] text-white/80 transition-colors hover:bg-white/[0.15] hover:text-white cursor-pointer"
                                    title="Clan Chat"
                                  >
                                    <MessageSquare size={15} />
                                    {unreadCount > 0 && (
                                      <span className="absolute -right-1 -top-1 rounded-full bg-[#f3e6cc] px-1.5 text-[9.5px] font-semibold text-[#161412]">
                                          {unreadCount > 99 ? '99+' : unreadCount}
                                      </span>
                                    )}
                                  </button>
                                )}
                                {isAdmin && (
                                  <button
                                    onClick={() => { setPanelTab('manage'); setIsPanelOpen(true); }}
                                    className="flex h-9 items-center justify-center rounded-full bg-white/[0.08] px-4 text-[12.5px] font-semibold text-white transition-colors hover:bg-white/[0.15] md:hidden cursor-pointer"
                                  >
                                    Manage
                                  </button>
                                )}

                                {!isMember ? (
                                  <button
                                    onClick={handleJoinRequest}
                                    className="flex h-9 items-center justify-center rounded-full bg-[#f3e6cc] px-5 text-[13px] font-semibold text-[#161412] transition-transform hover:scale-[1.02] active:scale-95 cursor-pointer"
                                  >
                                    Join
                                  </button>
                                ) : (
                                  <span className="flex h-9 items-center justify-center rounded-full bg-[#2dd4bf]/14 px-4 text-[12.5px] font-semibold text-[#5eead4]">
                                    {isClanOwner ? 'Owner' : 'Joined'}
                                  </span>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        {/* Main Feed Container */}
        <div ref={feedRef} onScroll={handleScroll} className="relative flex-1 overflow-y-auto pt-4 custom-scrollbar">
            <div className="w-full space-y-4">
                {isMember && (
                  <NholmPostComposer
                    user={user}
                    profile={profile}
                    onAuthRequired={() => toast.error("Login required")}
                    clanThemeColor={themeColor}
                    onPostCreated={async ({ content, images }) => {
                      await supabase.from('social_posts').insert({
                        clan_id: clan.id,
                        user_id: user!.id,
                        content,
                        images
                      });
                      await addClanXP(supabase, localClan.id, 50);
                      toast.success("+50 CP (Clan Points)!");
                      fetchDetails();
                    }}
                  />
                )}
                
                <div className="space-y-4">
                    {posts.length === 0 ? (
                        <div className="flex flex-col items-center justify-center gap-2 rounded-[26px] bg-white/[0.025] px-6 py-12 text-center">
                            <MessageSquare size={26} className="text-white/25" />
                            <p className="text-[14.5px] font-semibold text-white/75">No posts yet</p>
                            <p className="text-[12.5px] text-white/42">Start the first conversation in {localClan.name}.</p>
                        </div>
                    ) : (
                        posts.map(post => {
                          const normalizedPost = {
                            ...post,
                            user: post.profiles || post.user
                          };
                          return (
                            <NholmPostCard
                              key={post.id}
                              post={normalizedPost}
                              onLike={() => handleLike(post)}
                              onComment={async () => {
                                setActivePostForComments(normalizedPost);
                                const { data } = await supabase.from('social_comments').select('*, user:profiles!social_comments_user_id_fkey_profiles(*)').eq('post_id', post.id);
                                setComments(data || []);
                              }}
                              onShare={() => {
                                if (typeof window !== 'undefined') {
                                  navigator.clipboard.writeText(window.location.href);
                                  toast.success("Link copied");
                                }
                              }}
                              onDelete={() => {
                                supabase.from('social_posts').delete().eq('id', post.id).then(() => fetchDetails());
                              }}
                              currentUserId={user?.id}
                            />
                          );
                        })
                    )}
                </div>
            </div>
        </div>

        {/* SLIDE-OVER RIGHT SIDE PANEL (Desktop Sidebar Portal or Mobile Drawer) */}
        {typeof window !== 'undefined' && (() => {
          const hasAlpha = (localClan as any)?.alpha_settings?.enabled || (localClan as any)?.alpha_id;

          const renderPanelTabs = () => (
            <div className="shrink-0 pb-3.5">
              <div className="relative flex rounded-full bg-white/[0.045] p-1">
                <button
                  onClick={() => setPanelTab('about')}
                  className={`relative z-10 flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 text-[13px] font-semibold transition-colors cursor-pointer ${
                    panelTab === 'about' ? 'text-[#09090b]' : 'text-white/55 hover:text-white'
                  }`}
                >
                  {panelTab === 'about' && (
                    <motion.div
                      layoutId="ios-panel-tab"
                      className="absolute inset-0 -z-10 rounded-full bg-white"
                      transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                    />
                  )}
                  <Flame size={14} /> About
                </button>

                <button
                  onClick={() => setPanelTab('members')}
                  className={`relative z-10 flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 text-[13px] font-semibold transition-colors cursor-pointer ${
                    panelTab === 'members' ? 'text-[#09090b]' : 'text-white/55 hover:text-white'
                  }`}
                >
                  {panelTab === 'members' && (
                    <motion.div
                      layoutId="ios-panel-tab"
                      className="absolute inset-0 -z-10 rounded-full bg-white"
                      transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                    />
                  )}
                  <Users size={14} /> Members
                </button>

                {isAdmin && (
                  <button
                    onClick={() => setPanelTab('manage')}
                    className={`relative z-10 flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 text-[13px] font-semibold transition-colors cursor-pointer ${
                      panelTab === 'manage' ? 'text-[#09090b]' : 'text-white/55 hover:text-white'
                    }`}
                  >
                    {panelTab === 'manage' && (
                      <motion.div
                        layoutId="ios-panel-tab"
                        className="absolute inset-0 -z-10 rounded-full bg-white"
                        transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                      />
                    )}
                    <Settings size={14} /> Manage
                  </button>
                )}
              </div>
            </div>
          );

          const renderPanelContent = () => (
            <div className="flex-1 overflow-y-auto pt-1 custom-scrollbar">
              <AnimatePresence mode="wait">
                {/* ABOUT TAB — Clean Borderless Nholm UI */}
                {panelTab === 'about' && (
                  <motion.div key="about" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="space-y-3.5 pb-12 font-sans">
                    <ClanXPProgressBar level={(localClan as any).level || 1} xp={(localClan as any).xp || 0} themeColor={themeColor} />

                    {/* Clean Rank Progression Card (zero overlap) */}
                    {(() => {
                      const currLevel = (localClan as any).level || 1;
                      const currInfo = getClanBadgeInfo(currLevel);
                      const currentRankIndex = CLAN_RANKS.findIndex(r => r.title === currInfo.title);
                      const nextRankObj = CLAN_RANKS[currentRankIndex + 1] || null;

                      return (
                        <div className="space-y-3 rounded-[24px] bg-white/[0.035] p-4">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="text-[13.5px] font-semibold text-white">
                              Rank progression
                            </h4>
                            <button
                              type="button"
                              onClick={() => setRankListModalOpen(true)}
                              className="text-[12px] font-medium text-[#f3e6cc]/85 transition-colors hover:text-[#f3e6cc] cursor-pointer"
                            >
                              All ranks
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5">
                            <div className="flex items-center gap-2.5 rounded-[18px] bg-white/[0.04] p-3 min-w-0">
                              <ClanShieldBadge level={currLevel} size={26} showLevel={false} />
                              <div className="min-w-0">
                                <span className="block text-[10.5px] text-white/40">Current</span>
                                <span className="block truncate text-[12.5px] font-semibold text-white">
                                  {currInfo.title}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => setRankListModalOpen(true)}
                              className="flex items-center gap-2.5 rounded-[18px] bg-white/[0.04] p-3 text-left transition-colors hover:bg-white/[0.075] min-w-0 cursor-pointer"
                            >
                              {nextRankObj ? (
                                <>
                                  <ClanShieldBadge level={nextRankObj.level} size={26} showLevel={false} />
                                  <div className="min-w-0">
                                    <span className="block text-[10.5px] text-[#f3e6cc]/80">Next</span>
                                    <span className="block truncate text-[12.5px] font-semibold text-white">
                                      {nextRankObj.title}
                                    </span>
                                  </div>
                                </>
                              ) : (
                                <span className="text-[12.5px] font-semibold text-[#5eead4]">Max Rank</span>
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    {/* About & Stats */}
                    <div className="space-y-3 rounded-[24px] bg-white/[0.035] p-4">
                      <h4 className="text-[13.5px] font-semibold text-white">About</h4>
                      <p className="text-[13px] leading-relaxed text-white/60">
                        {localClan.description || 'No description provided yet.'}
                      </p>
                      <div className="grid grid-cols-2 gap-2.5 pt-1">
                        <div className="rounded-[18px] bg-white/[0.04] px-3.5 py-3">
                          <span className="block text-[11px] text-white/42">Members</span>
                          <span className="text-[17px] font-semibold text-white">
                            {Math.max(members.length, isClanOwner ? 1 : 0)}
                          </span>
                        </div>
                        <div className="rounded-[18px] bg-white/[0.04] px-3.5 py-3">
                          <span className="block text-[11px] text-white/42">Posts</span>
                          <span className="text-[17px] font-semibold text-white">{posts.length}</span>
                        </div>
                      </div>
                    </div>

                    {/* Top Contributors */}
                    <div className="space-y-3 rounded-[24px] bg-white/[0.035] p-4">
                      <div className="flex items-center justify-between">
                        <h4 className="text-[13.5px] font-semibold text-white">Top contributors</h4>
                        <span className="text-[11.5px] text-white/40">{members.length}</span>
                      </div>

                      <div className="max-h-56 space-y-2 overflow-y-auto pr-1 custom-scrollbar">
                        {members.length === 0 ? (
                          <p className="py-1 text-[12.5px] text-white/40">No activity recorded yet.</p>
                        ) : (
                          members
                            .map((m) => {
                              const mUserId = m.user_id || m.profiles?.user_id || m.profiles?.id;
                              const memberPostCount = posts.filter(p => {
                                const pUserId = p.user_id || p.profiles?.user_id || p.profiles?.id;
                                return pUserId && mUserId && pUserId === mUserId;
                              }).length;
                              const actualContribution = Number((m as any).contribution_cp || (m as any).cp || (m as any).xp || 0) + (memberPostCount * 50);
                              return { ...m, contribution: actualContribution };
                            })
                            .sort((a, b) => b.contribution - a.contribution)
                            .map((m, rankIdx) => {
                              const isOwner = localClan.owner_id === m.user_id || m.role === 'owner' || m.role === 'admin';
                              return (
                                <div
                                  key={m.user_id}
                                  className="flex items-center justify-between rounded-[16px] bg-white/[0.035] px-3 py-2"
                                >
                                  <div className="flex min-w-0 items-center gap-2.5">
                                    <span className="w-4 shrink-0 text-center text-[11.5px] font-semibold text-white/45">
                                      {rankIdx + 1}
                                    </span>
                                    <ProfileAvatar profile={m.profiles} className="h-8 w-8 shrink-0" />
                                    <div className="min-w-0">
                                      <h5 className="truncate text-[13px] font-semibold text-white">
                                        {m.profiles?.full_name || m.profiles?.username || 'Member'}
                                      </h5>
                                      <span className={`text-[11px] ${isOwner ? 'text-[#f3e6cc]' : 'text-white/40'}`}>
                                        {isOwner ? 'Owner' : m.role || 'Member'}
                                      </span>
                                    </div>
                                  </div>
                                  <span className="shrink-0 text-[12px] font-semibold text-[#5eead4]">
                                    +{m.contribution} CP
                                  </span>
                                </div>
                              );
                            })
                        )}
                      </div>
                    </div>
                    
                    <ClanEmblemModal
                      isOpen={emblemModalOpen}
                      onClose={() => setEmblemModalOpen(false)}
                      onSelectEmblem={handleSelectEmblem}
                      currentUrl={localClan.avatar_url || ''}
                    />
                  </motion.div>
                )}

                {/* MEMBERS TAB — Clean Borderless Nholm UI */}
                {panelTab === 'members' && (
                  <motion.div key="members" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="space-y-3.5 pb-12 font-sans">

                    {/* Alpha AI Co-Leader Card */}
                    {!hasAlpha ? (
                      <div className="space-y-3 rounded-[24px] bg-white/[0.035] p-4">
                        <div className="flex items-start gap-3">
                          <ProfileAvatar
                            profile={alphaProfile || {
                              username: 'Alpha',
                              avatar_url: '/images/alpha/alpha-av.png',
                              admin_title: 'First Shadow',
                              role: 'moderator'
                            }}
                            className="h-11 w-11 shrink-0"
                            showLevel={false}
                          />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h4 className="text-[14.5px] font-semibold text-white">Alpha</h4>
                              <span className="text-[11.5px] font-medium text-[#5eead4]">
                                (AI Mod)
                              </span>
                            </div>
                            <p className="text-[12.5px] leading-relaxed text-white/52">
                              Auto-moderate threads and handle join requests smoothly.
                            </p>
                          </div>
                        </div>
                        {isAdmin ? (
                          <button
                            onClick={handleInstallAlpha}
                            disabled={saving}
                            className="flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[#f3e6cc] text-[13px] font-semibold text-[#161412] transition-all hover:bg-[#faf2e1] active:scale-[0.99] disabled:opacity-45 cursor-pointer"
                            style={{ backgroundColor: themeColor, color: '#111113' }}
                          >
                            {saving ? <Loader2 className="animate-spin" size={14} /> : 'Add Alpha to clan'}
                          </button>
                        ) : (
                          <p className="text-[11.5px] text-white/38">
                            Admins can enable Alpha for this clan.
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2.5 rounded-[24px] bg-white/[0.035] p-4">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-3">
                            <ProfileAvatar
                              profile={alphaProfile || {
                                username: 'Alpha',
                                avatar_url: '/images/alpha/alpha-av.png',
                                admin_title: 'First Shadow',
                                role: 'moderator'
                              }}
                              className="h-10 w-10 shrink-0"
                              showLevel={false}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <h5 className="text-[14px] font-semibold text-white">Alpha</h5>
                                <span className="text-[11.5px] font-medium text-[#5eead4]">(AI Mod)</span>
                              </div>
                              <span className="text-[11.5px] text-white/45">Active moderator</span>
                            </div>
                          </div>
                          {isAdmin && (
                            <button
                              onClick={() => setPanelTab('manage')}
                              className="rounded-full bg-white/[0.07] px-3.5 py-1.5 text-[12px] font-medium text-white/85 transition-colors hover:bg-white/[0.14] cursor-pointer"
                            >
                              Rules
                            </button>
                          )}
                        </div>
                        {formData.alpha_settings?.moderation_rules && (
                          <p className="rounded-[16px] bg-white/[0.035] p-3 text-[12px] italic text-white/55">
                            “{formData.alpha_settings.moderation_rules}”
                          </p>
                        )}
                      </div>
                    )}

                    {/* Pending Join Requests (Admin / Owner) */}
                    {isAdmin && requests.length > 0 && (
                      <div className="space-y-2.5 rounded-[24px] bg-white/[0.035] p-4">
                        <div className="flex items-center justify-between">
                          <h4 className="text-[13.5px] font-semibold text-white">Join requests</h4>
                          <span className="text-[11.5px] font-medium text-[#f3e6cc]">{requests.length}</span>
                        </div>
                        <div className="max-h-52 space-y-2 overflow-y-auto pr-1 custom-scrollbar">
                          {requests.map(r => (
                            <div key={r.id} className="flex items-center justify-between gap-2 rounded-[16px] bg-white/[0.04] p-2.5">
                              <div className="flex min-w-0 items-center gap-2.5">
                                <ProfileAvatar profile={r.profiles} className="h-8 w-8 shrink-0" showLevel={false} />
                                <div className="min-w-0">
                                  <span className="block truncate text-[13px] font-semibold text-white">
                                    {getDisplayName(r.profiles, 'Member')}
                                  </span>
                                  <span className="text-[11px] text-white/40">Lv. {r.profiles?.level || 1}</span>
                                </div>
                              </div>
                              <div className="flex shrink-0 gap-1.5">
                                <button
                                  onClick={() => handleRequest(r.id, r.user_id, 'approved')}
                                  className="flex h-8 w-8 items-center justify-center rounded-full bg-[#2dd4bf]/16 text-[#5eead4] transition-colors hover:bg-[#2dd4bf] hover:text-[#09090b] cursor-pointer"
                                  title="Approve"
                                >
                                  <Check size={14} />
                                </button>
                                <button
                                  onClick={() => handleRequest(r.id, r.user_id, 'rejected')}
                                  className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-500/16 text-rose-400 transition-colors hover:bg-rose-500 hover:text-white cursor-pointer"
                                  title="Decline"
                                >
                                  <X size={14} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Clean Members Roster */}
                    <div className="space-y-2.5 rounded-[24px] bg-white/[0.035] p-4">
                      <div className="flex items-center justify-between">
                        <h4 className="text-[13.5px] font-semibold text-white">Members</h4>
                        <span className="text-[12px] text-white/42">{members.length}</span>
                      </div>

                      {members.length === 0 ? (
                        <p className="py-2 text-[12.5px] text-white/40">No members listed yet.</p>
                      ) : (
                        <div className="space-y-2">
                          {members.map(m => {
                            const isOwnerRow = m.role === 'owner' || localClan.owner_id === m.user_id;
                            return (
                              <div
                                key={m.user_id}
                                className="flex items-center justify-between gap-2 rounded-[16px] bg-white/[0.035] px-3 py-2.5"
                              >
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <ProfileAvatar profile={m.profiles} className="h-9 w-9 shrink-0" showLevel={false} />
                                  <div className="min-w-0">
                                    <h5 className="truncate text-[13.5px] font-semibold text-white">
                                      {getDisplayName(m.profiles, 'Member')}
                                    </h5>
                                    <span className="text-[11px] text-white/42">
                                      Lv. {m.profiles?.level || 1}
                                    </span>
                                  </div>
                                </div>

                                {isAdmin && !isOwnerRow ? (
                                  <div className="flex shrink-0 items-center gap-1.5">
                                    <select
                                      value={m.role}
                                      onChange={e => updateRole(m.user_id, e.target.value)}
                                      className="h-8 cursor-pointer rounded-full bg-white/[0.07] px-3 text-[11.5px] font-medium text-white outline-none transition-colors hover:bg-white/[0.12]"
                                    >
                                      <option value="member" className="bg-zinc-900">Member</option>
                                      <option value="admin" className="bg-zinc-900">Admin</option>
                                    </select>
                                    <button
                                      onClick={() => kickMember(m.user_id)}
                                      className="flex h-8 w-8 items-center justify-center rounded-full text-white/45 transition-colors hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                                      title="Remove member"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  </div>
                                ) : (
                                  <span
                                    className={
                                      isOwnerRow
                                        ? 'text-[11.5px] font-medium text-[#f3e6cc]'
                                        : m.role === 'admin'
                                          ? 'text-[11.5px] font-medium text-[#5eead4]'
                                          : 'text-[11.5px] font-medium text-white/42'
                                    }
                                  >
                                    {isOwnerRow ? 'Owner' : m.role === 'admin' ? 'Admin' : 'Member'}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}

                {/* MANAGE TAB — Clean Borderless Nholm UI */}
                {panelTab === 'manage' && isAdmin && (
                  <motion.div key="manage" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="space-y-3.5 pb-12 font-sans">

                    {/* Clan Emblem Card */}
                    <div className="space-y-4 rounded-[24px] bg-white/[0.035] p-4">
                      <h4 className="text-[13.5px] font-semibold text-white">Clan settings</h4>

                      <div className="flex items-center gap-4 rounded-[20px] bg-white/[0.04] p-3.5">
                        <div
                          className="h-16 w-16 shrink-0 overflow-hidden rounded-[18px] p-[1.75px]"
                          style={{
                            background: `linear-gradient(145deg, ${headerColors.from}cc, ${headerColors.primary}99, ${headerColors.secondary}66)`,
                          }}
                        >
                          <img
                            src={localClan.avatar_url || '/emblems/sg_emblem.png'}
                            alt="Clan Emblem"
                            className="h-full w-full rounded-[16px] bg-[#0e0e12] object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-2">
                          <div>
                            <p className="text-[13.5px] font-semibold text-white leading-tight">
                              Clan emblem
                            </p>
                            <p className="text-[11.5px] text-white/45 mt-0.5">
                              Presets or custom crop
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setEmblemModalOpen(true)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/[0.1] px-3.5 text-[12px] font-semibold text-white transition-colors hover:bg-white/[0.18] cursor-pointer"
                          >
                            <ImageIcon size={13} />
                            <span>Change emblem</span>
                          </button>
                        </div>
                      </div>

                      {/* Description */}
                      <div className="space-y-1.5">
                        <label className="block pl-1 text-[12.5px] font-medium text-white/60">
                          Description
                        </label>
                        <textarea
                          value={formData.description}
                          onChange={e => setFormData({ ...formData, description: e.target.value })}
                          placeholder="What is your clan about?"
                          className="h-20 w-full resize-none rounded-[18px] bg-white/[0.045] p-3.5 text-[13.5px] text-white placeholder-white/32 outline-none transition-colors focus:bg-white/[0.08] custom-scrollbar"
                        />
                      </div>

                      {/* Privacy Segmented Toggle */}
                      <div className="space-y-1.5">
                        <label className="block pl-1 text-[12.5px] font-medium text-white/60">
                          Privacy
                        </label>
                        <div className="flex rounded-full bg-white/[0.045] p-1">
                          <button
                            type="button"
                            onClick={() => setFormData({ ...formData, privacy: 'public' })}
                            className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 text-[12.5px] font-medium transition-colors cursor-pointer ${
                              formData.privacy !== 'private'
                                ? 'bg-white text-[#09090b] font-semibold'
                                : 'text-white/55 hover:text-white'
                            }`}
                          >
                            <Globe size={13} /> Public
                          </button>
                          <button
                            type="button"
                            onClick={() => setFormData({ ...formData, privacy: 'private' })}
                            className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 text-[12.5px] font-medium transition-colors cursor-pointer ${
                              formData.privacy === 'private'
                                ? 'bg-white text-[#09090b] font-semibold'
                                : 'text-white/55 hover:text-white'
                            }`}
                          >
                            <Lock size={13} /> Private
                          </button>
                        </div>
                      </div>

                      <button
                        onClick={handleSaveConfig}
                        disabled={saving}
                        className="flex h-10 w-full items-center justify-center rounded-full text-[13.5px] font-semibold transition-all hover:brightness-105 active:scale-[0.99] disabled:opacity-45 cursor-pointer"
                        style={(() => {
                          const hex = (themeColor || '#f3e6cc').replace('#', '');
                          const isLight =
                            hex.length === 6 &&
                            (parseInt(hex.slice(0, 2), 16) * 299 +
                              parseInt(hex.slice(2, 4), 16) * 587 +
                              parseInt(hex.slice(4, 6), 16) * 114) /
                              1000 >
                              150;
                          return {
                            backgroundColor: themeColor || '#f3e6cc',
                            color: isLight ? '#141311' : '#ffffff',
                          };
                        })()}
                      >
                        {saving ? <Loader2 className="animate-spin" size={16} /> : 'Save changes'}
                      </button>
                    </div>

                    {/* Alpha AI Rules (only when active) */}
                    {hasAlpha && (
                      <div className="space-y-3.5 rounded-[24px] bg-white/[0.035] p-4">
                        <div className="flex items-center gap-2">
                          <Bot size={15} className="text-[#5eead4]" />
                          <h4 className="text-[13.5px] font-semibold text-white">Alpha rules</h4>
                        </div>

                        <div className="flex items-center justify-between gap-3 rounded-[18px] bg-white/[0.04] px-3.5 py-3">
                          <div>
                            <h5 className="text-[13px] font-semibold text-white">Auto-approve joins</h5>
                            <p className="text-[11.5px] text-white/45">Review requests automatically</p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setFormData({
                                ...formData,
                                alpha_settings: {
                                  ...formData.alpha_settings,
                                  auto_approve_joins: !formData.alpha_settings?.auto_approve_joins,
                                },
                              })
                            }
                            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                              formData.alpha_settings?.auto_approve_joins ? 'bg-[#2dd4bf]' : 'bg-white/[0.12]'
                            }`}
                          >
                            <span
                              className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                                formData.alpha_settings?.auto_approve_joins ? 'translate-x-5' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>

                        <div className="space-y-1.5">
                          <label className="block pl-1 text-[12.5px] font-medium text-white/60">
                            Moderation rules
                          </label>
                          <textarea
                            value={formData.alpha_settings?.moderation_rules || ''}
                            onChange={e =>
                              setFormData({
                                ...formData,
                                alpha_settings: {
                                  ...formData.alpha_settings,
                                  moderation_rules: e.target.value,
                                },
                              })
                            }
                            placeholder="e.g. Keep discussions respectful, mark spoilers..."
                            className="h-24 w-full resize-none rounded-[18px] bg-white/[0.045] p-3.5 text-[13.5px] text-white placeholder-white/32 outline-none transition-colors focus:bg-white/[0.08] custom-scrollbar"
                          />
                        </div>

                        <button
                          onClick={handleSaveConfig}
                          disabled={saving}
                          className="flex h-10 w-full items-center justify-center rounded-full bg-white text-[13.5px] font-semibold text-[#09090b] transition-all hover:bg-zinc-200 active:scale-[0.99] disabled:opacity-45 cursor-pointer"
                        >
                          {saving ? <Loader2 className="animate-spin" size={16} /> : 'Save rules'}
                        </button>
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );

          return (
            <>
              {/* Desktop Portal View */}
              {portalTarget && createPortal(
                <div className="relative z-10 flex h-full w-full flex-col overflow-y-auto bg-transparent p-0 font-sans custom-scrollbar">
                  {renderPanelTabs()}
                  {renderPanelContent()}
                </div>,
                portalTarget
              )}

              {/* Mobile Slide-Over Drawer View */}
              {isPanelOpen && createPortal(
                <AnimatePresence>
                  <div className="fixed inset-0 z-[20000] flex justify-end bg-black/80 backdrop-blur-xl font-sans">
                    <div className="absolute inset-0" onClick={() => setIsPanelOpen(false)} />

                    <motion.div
                      initial={{ x: "100%", opacity: 0 }}
                      animate={{ x: 0, opacity: 1 }}
                      exit={{ x: "100%", opacity: 0 }}
                      transition={{ type: "spring", damping: 25, stiffness: 280 }}
                      className="w-full max-w-md sm:max-w-lg md:max-w-2xl h-full bg-[#0c0c10] border-l border-white/15 shadow-2xl p-4 sm:p-6 flex flex-col relative z-10 overflow-y-auto custom-scrollbar"
                    >
                      <div className="flex items-center justify-between pb-2 shrink-0 border-b border-white/10 mb-2">
                        <span className="text-xs font-bold text-white uppercase tracking-wider">Clan Operations</span>
                        <button
                          onClick={() => setIsPanelOpen(false)}
                          className="p-2 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer border border-white/5"
                        >
                          <X size={18} />
                        </button>
                      </div>

                      {renderPanelTabs()}
                      {renderPanelContent()}
                    </motion.div>
                  </div>
                </AnimatePresence>,
                document.body
              )}
            </>
          );
        })()}
        {/* Nholm Comments Modal for Clan Posts */}
        <NholmCommentsModal
          post={activePostForComments}
          comments={comments}
          onClose={() => setActivePostForComments(null)}
          onPostComment={async (text, parentId) => {
            if (!user) return;
            await supabase.from('social_comments').insert({
              post_id: activePostForComments!.id,
              user_id: user.id,
              parent_id: parentId || null,
              content: text
            });
            const { data } = await supabase.from('social_comments').select('*, user:profiles!social_comments_user_id_fkey_profiles(*)').eq('post_id', activePostForComments!.id);
            setComments(data || []);
            fetchDetails();
            toast.success("Comment posted");
          }}
          user={user}
        />

        {/* Clean White Scroll To Top Arrow Button for Clan Posts Feed */}
        <AnimatePresence>
          {showScrollTop && (
            <motion.button
              initial={{ opacity: 0, scale: 0.5, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.5, y: 15 }}
              whileHover={{ 
                scale: 1.25, 
                rotate: [-3, 3, 0],
                transition: { type: "spring", stiffness: 450, damping: 12 } 
              }}
              whileTap={{ 
                scale: 0.78, 
                scaleX: 1.25, 
                scaleY: 0.75,
                transition: { type: "spring", stiffness: 600, damping: 15 } 
              }}
              onClick={() => {
                playGummyPop();
                feedRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="fixed bottom-20 right-6 lg:right-[340px] xl:right-[420px] z-[9999] cursor-pointer flex items-center justify-center p-1.5 select-none focus:outline-none"
              title="Scroll to top of feed"
            >
              <MonetLineIcon icon={ArrowUp} variant="violet" sizeClassName="w-7 h-7 md:w-8 md:h-8" strokeWidth={2.8} />
            </motion.button>
          )}
        </AnimatePresence>

        {/* Global Emblem Library & Studio Modal */}
        <ClanEmblemModal
          isOpen={emblemModalOpen}
          onClose={() => setEmblemModalOpen(false)}
          onSelectEmblem={handleSelectEmblem}
          currentUrl={localClan.avatar_url || ''}
        />

        {/* RANK PROGRESSION LIST VIEW MODAL */}
        {rankListModalOpen && typeof window !== 'undefined' && createPortal(
          <div className="fixed inset-0 z-[10000] bg-black/80 backdrop-blur-xl flex items-center justify-center p-4 animate-fade-in">
            <div className="bg-[#0d0d14] border border-white/15 rounded-3xl max-w-md w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
              {/* Modal Header */}
              <div className="p-4 sm:p-5 border-b border-white/10 flex items-center justify-between bg-black/40">
                <div className="flex items-center gap-2.5">
                  <Shield className="text-amber-400" size={22} />
                  <div>
                    <h3 className="text-sm font-black text-white uppercase tracking-wider">Clan Rank Progression</h3>
                    <p className="text-[10px] text-zinc-400 font-mono">10 Total Clan Ranks</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRankListModalOpen(false)}
                  className="p-2 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Ranks List */}
              <div className="p-4 overflow-y-auto space-y-2.5 custom-scrollbar flex-1">
                {CLAN_RANKS.map((rk) => {
                  const rkInfo = getClanBadgeInfo(rk.level);
                  const isCurrent = rkInfo.title === getClanBadgeInfo((localClan as any).level || 1).title;

                  return (
                    <div
                      key={rk.level}
                      className={`p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                        isCurrent
                          ? 'bg-primary-950/50 border-primary-500/80 shadow-[0_0_20px_rgba(99,102,241,0.3)] ring-1 ring-primary-500'
                          : 'bg-black/40 border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <ClanShieldBadge level={rk.level} size={38} showLevel={false} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h4 className="text-xs font-black text-white uppercase tracking-wider truncate">{rk.title}</h4>
                            {isCurrent && (
                              <span className="text-[9px] font-mono font-extrabold uppercase px-2 py-0.5 bg-emerald-500/20 text-emerald-300 rounded-full border border-emerald-500/40 flex items-center gap-1">
                                <Check size={10} /> Active
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-zinc-400 mt-0.5 font-medium leading-snug">{rk.description}</p>
                        </div>
                      </div>

                      <div className="text-right shrink-0 font-mono font-black text-xs text-amber-400">
                        {rk.cpRequired.toLocaleString()} <span className="text-[9px] text-zinc-400 font-normal">CP</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Modal Footer */}
              <div className="p-4 border-t border-white/10 bg-black/40 text-center">
                <button
                  type="button"
                  onClick={() => setRankListModalOpen(false)}
                  className="w-full py-2.5 bg-white/10 hover:bg-white/20 text-white font-bold rounded-2xl text-xs uppercase tracking-wider border border-white/15 transition-all cursor-pointer"
                >
                  Close Rank Intelligence
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
