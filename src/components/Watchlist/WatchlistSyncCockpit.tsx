"use client";

import React, { useState, useEffect } from 'react';
import { 
  ArrowDownToLine, Settings, Loader2, Link2, AtSign, AlertCircle, 
  ChevronDown, Check, LogOut, RefreshCw
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useTravellerProfile } from '@/hooks/useTravellerProfile';
import { pullFromAniList, twoWaySync } from '@/lib/anilistSync';
import { PuffedAnilist, PuffedRefresh } from './PuffedIcons';
import { useRouter } from 'next/navigation';
import { cn } from '@/lib/utils';

interface WatchlistSyncCockpitProps {
  onSyncComplete: () => void;
  mediaType?: 'anime' | 'manga';
}

export default function WatchlistSyncCockpit({ onSyncComplete, mediaType = 'anime' }: WatchlistSyncCockpitProps) {
  const { user, profile } = useAuth();
  const traveller = useTravellerProfile();
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [hasToken, setHasToken] = useState(false);
  const [isSyncing, setIsSyncing] = useState<'pull' | 'push' | 'two-way' | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [tempUsername, setTempUsername] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const shadowGardenName = user 
    ? (profile?.username || user?.user_metadata?.username || user?.email?.split('@')[0] || 'Adventurer')
    : (traveller?.name || 'Local Traveller');

  useEffect(() => {
    // Resolve saved username: check profile settings first, then localStorage
    const savedUser = profile?.settings?.anilist_username 
      || (typeof window !== 'undefined' ? (localStorage.getItem('shadow_anilist_username') || localStorage.getItem('anilist_username') || '') : '');
    
    // Resolve saved OAuth token
    const savedToken = profile?.settings?.anilist_token 
      || (typeof window !== 'undefined' ? (localStorage.getItem('shadow_anilist_token') || localStorage.getItem('anilist_token') || '') : '');

    setUsername(savedUser);
    setTempUsername(savedUser);
    setHasToken(!!savedToken);
  }, [profile, user]);

  const notifyWhisper = (title: string, message: string, type: 'success' | 'error' | 'system' = 'system') => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('shadow-whisper', {
        detail: { id: Date.now(), type, title, message }
      }));
    }
  };

  const persistUsername = (newUsername: string) => {
    const clean = newUsername.trim().replace(/^@+/, '');
    setUsername(clean);
    setTempUsername(clean);
    if (typeof window !== 'undefined') {
      localStorage.setItem('shadow_anilist_username', clean);
      localStorage.setItem('anilist_username', clean);
    }
    if (user && supabase) {
      supabase.from('profiles').update({
        settings: {
          ...(profile?.settings || {}),
          anilist_username: clean
        }
      }).eq('id', user.id).then(null, (err: any) => console.warn('Failed to sync username to profile:', err));
    }
    return clean;
  };

  const handleOAuthConnect = () => {
    const clientId = '46235';
    try {
      localStorage.setItem('anilist_auth_redirect', '/library');
      if (username.trim()) {
        localStorage.setItem('shadow_anilist_username', username.trim());
      }
    } catch {}
    window.location.href = `https://anilist.co/api/v2/oauth/authorize?client_id=${clientId}&response_type=code`;
  };

  const handleUnbind = async () => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('shadow_anilist_token');
        localStorage.removeItem('anilist_token');
        localStorage.removeItem('shadow_anilist_username');
        localStorage.removeItem('anilist_username');
      }
      if (user && supabase) {
        const { data: curr } = await supabase.from('profiles').select('settings').eq('id', user.id).single();
        const updated = { ...(curr?.settings || {}) };
        delete updated.anilist_token;
        delete updated.anilist_username;
        delete updated.anilist_connected_at;
        await supabase.from('profiles').update({ settings: updated }).eq('id', user.id);
      }
      setHasToken(false);
      setUsername('');
      setTempUsername('');
      notifyWhisper('AniList Disconnected', 'Unlinked AniList account from your library.', 'system');
      onSyncComplete();
    } catch (err: any) {
      notifyWhisper('Unlink Notice', err.message || 'Failed to disconnect', 'error');
    }
  };

  const runPull = async (targetOverride?: string) => {
    const targetUser = (targetOverride || username || '').trim().replace(/^@+/, '');
    if (!targetUser) {
      setIsModalOpen(true);
      return;
    }

    persistUsername(targetUser);
    setIsSyncing('pull');
    setStatusMessage(`Importing @${targetUser}...`);
    try {
      const result = await pullFromAniList(targetUser, user?.id);
      notifyWhisper('AniList Sync Complete', `Imported ${result.totalAnime} anime & ${result.totalManga} manga titles from @${targetUser}!`, 'success');
      onSyncComplete();
    } catch (err: any) {
      notifyWhisper('AniList Sync Notice', err.message || 'Sync failed', 'error');
    } finally {
      setIsSyncing(null);
      setStatusMessage(null);
      setIsModalOpen(false);
    }
  };

  const runTwoWaySync = async () => {
    if (!user) {
      notifyWhisper('Sign In Required', 'Sign in to Kagemi to run 2-way cloud synchronization with AniList.', 'system');
      return;
    }
    const token = profile?.settings?.anilist_token 
      || (typeof window !== 'undefined' ? (localStorage.getItem('shadow_anilist_token') || localStorage.getItem('anilist_token')) : undefined);
    
    if (!token) {
      handleOAuthConnect();
      return;
    }

    setIsSyncing('two-way');
    setStatusMessage('Synchronizing 2-way updates with AniList...');
    try {
      const res = await twoWaySync(user.id, username, token, { targetMediaType: mediaType });
      notifyWhisper('2-Way Sync Complete', `Synced ${res.pulledCount || 0} incoming updates · ${res.pushedCount || 0} pushed to AniList!`, 'success');
      onSyncComplete();
    } catch (err: any) {
      notifyWhisper('2-Way Sync Error', err.message || 'Synchronization failed', 'error');
    } finally {
      setIsSyncing(null);
      setStatusMessage(null);
    }
  };

  return (
    <>
      {/* COMPACT BORDERLESS PILL TRIGGER */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className={cn(
              "h-9 px-2.5 sm:px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] transition-colors text-[12.5px] flex items-center gap-1.5 sm:gap-2 select-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 active:scale-95 shrink-0 cursor-pointer",
              isSyncing && "bg-white/[0.14]"
            )}
            title={username ? `AniList: @${username} • ${user ? `User: ${shadowGardenName}` : `Traveller: ${shadowGardenName}`}` : 'Connect AniList'}
          >
            <span className="w-5 h-5 rounded-full bg-white/[0.1] flex items-center justify-center shrink-0">
              <PuffedAnilist size={12} className="text-white" />
            </span>

            <span className="flex items-center gap-1.5 text-[12px] font-sans">
              <span className="text-white font-semibold tracking-tight whitespace-nowrap max-w-[96px] truncate sm:max-w-none">
                {username ? `@${username}` : 'AniList Sync'}
              </span>
              
              <span className="hidden sm:inline text-white/25">·</span>
              
              <span className="hidden sm:inline text-white/50 font-medium text-[11.5px] truncate max-w-[140px] lg:max-w-none">
                {user ? shadowGardenName : traveller?.name || 'Guest'}
              </span>

              {isSyncing && (
                <Loader2 size={11} className="animate-spin text-white ml-0.5 shrink-0" />
              )}
            </span>

            <ChevronDown size={12} className="text-white/45 shrink-0" />
          </button>
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align="end"
          sideOffset={8}
          className="w-[300px] border-0 bg-[#141419]/95 backdrop-blur-2xl text-white rounded-[28px] p-2.5 shadow-[0_28px_72px_rgba(0,0,0,0.78)] z-[100] outline-none font-sans"
        >
          {/* Header Status Card (Borderless Tonal Well) */}
          <div className="px-4 py-3.5 rounded-[20px] bg-white/[0.045] mb-2">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.08]">
                  <PuffedAnilist size={15} className="text-white" />
                </span>
                <span className="font-semibold text-[15px] leading-tight text-white truncate">
                  AniList Sync
                </span>
              </div>

              <span
                className={cn(
                  "shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold leading-none",
                  hasToken || username
                    ? "bg-[#f3e6cc]/15 text-[#f3e6cc]"
                    : "bg-white/[0.07] text-white/50"
                )}
              >
                {hasToken ? '2-Way' : username ? 'Linked' : 'Not linked'}
              </span>
            </div>

            <div className="space-y-1.5 text-[12.5px]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-white/42">AniList</span>
                <span className="text-white/90 font-medium truncate">
                  {username ? `@${username}` : 'Not connected'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-white/42">{user ? 'Account' : 'Profile'}</span>
                <span className="text-white/80 font-medium truncate">
                  {shadowGardenName}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-white/42">Mode</span>
                <span className="text-white/70 font-medium">
                  {hasToken ? '2-way cloud' : username ? (user ? 'Cloud mirror' : 'Local mirror') : 'Off'}
                </span>
              </div>
            </div>

            {statusMessage && (
              <div className="mt-3 pt-2.5 border-t border-white/[0.06] flex items-center gap-2 text-[12px] text-white/70">
                <Loader2 size={12} className="animate-spin text-white shrink-0" />
                <span className="truncate">{statusMessage}</span>
              </div>
            )}
          </div>

          {/* ─── ACTION OPTIONS ─── */}
          <div className="space-y-1">
            {username ? (
              <>
                <DropdownMenuItem
                  onSelect={() => runPull()}
                  onClick={() => runPull()}
                  disabled={isSyncing !== null}
                  className="rounded-[18px] px-3.5 py-2.5 cursor-pointer bg-white text-[#09090b] hover:bg-white/90 focus:bg-white/90 focus:text-[#09090b] data-[highlighted]:bg-white/90 data-[highlighted]:text-[#09090b] flex items-center gap-3 outline-none transition-colors"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#09090b]/[0.08]">
                    <ArrowDownToLine size={15} className="text-[#09090b]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-semibold leading-tight text-[#09090b] truncate">
                      Sync @{username}
                    </div>
                    <div className="text-[11.5px] leading-snug text-[#09090b]/60 mt-0.5 truncate">
                      {user ? 'Refresh your cloud library' : 'Refresh titles on this device'}
                    </div>
                  </div>
                </DropdownMenuItem>

                {hasToken ? (
                  <DropdownMenuItem
                    onSelect={() => runTwoWaySync()}
                    onClick={() => runTwoWaySync()}
                    disabled={isSyncing !== null}
                    className="rounded-[18px] px-3.5 py-2.5 cursor-pointer text-white hover:bg-white/[0.08] focus:bg-white/[0.08] focus:text-white data-[highlighted]:bg-white/[0.08] data-[highlighted]:text-white flex items-center gap-3 outline-none transition-colors"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.07]">
                      <PuffedRefresh size={14} className={cn("text-white/85", isSyncing === 'two-way' && "animate-spin")} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-semibold leading-tight">2-way sync now</div>
                      <div className="text-[11.5px] leading-snug text-white/45 mt-0.5">
                        Push &amp; pull progress
                      </div>
                    </div>
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    onSelect={handleOAuthConnect}
                    onClick={handleOAuthConnect}
                    className="rounded-[18px] px-3.5 py-2.5 cursor-pointer text-white hover:bg-white/[0.08] focus:bg-white/[0.08] focus:text-white data-[highlighted]:bg-white/[0.08] data-[highlighted]:text-white flex items-center gap-3 outline-none transition-colors"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.07]">
                      <Link2 size={14} className="text-white/75" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-semibold leading-tight">Enable 2-way sync</div>
                      <div className="text-[11.5px] leading-snug text-white/45 mt-0.5">
                        Sign in with AniList OAuth
                      </div>
                    </div>
                  </DropdownMenuItem>
                )}

                <DropdownMenuItem
                  onSelect={() => setIsModalOpen(true)}
                  onClick={() => setIsModalOpen(true)}
                  className="rounded-[18px] px-3.5 py-2.5 cursor-pointer text-white hover:bg-white/[0.08] focus:bg-white/[0.08] focus:text-white data-[highlighted]:bg-white/[0.08] data-[highlighted]:text-white flex items-center gap-3 outline-none transition-colors"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.07]">
                    <AtSign size={14} className="text-white/75" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-semibold leading-tight">Change username</div>
                    <div className="text-[11.5px] leading-snug text-white/45 mt-0.5">
                      Switch linked profile
                    </div>
                  </div>
                </DropdownMenuItem>

                <DropdownMenuSeparator className="bg-white/[0.06] my-1.5 mx-2" />

                <DropdownMenuItem
                  onSelect={() => router.push('/settings?tab=integrations')}
                  onClick={() => router.push('/settings?tab=integrations')}
                  className="rounded-[16px] px-3.5 py-2 text-[13px] font-medium cursor-pointer text-white/80 hover:bg-white/[0.08] focus:bg-white/[0.08] focus:text-white data-[highlighted]:bg-white/[0.08] data-[highlighted]:text-white flex items-center gap-2.5 outline-none transition-colors"
                >
                  <Settings size={14} className="text-white/50 shrink-0" />
                  <span>Integration settings</span>
                </DropdownMenuItem>

                <DropdownMenuItem
                  onSelect={handleUnbind}
                  onClick={handleUnbind}
                  className="rounded-[16px] px-3.5 py-2 text-[13px] font-medium cursor-pointer text-[#f87171] hover:bg-[#b91c1c]/15 focus:bg-[#b91c1c]/15 focus:text-[#fca5a5] data-[highlighted]:bg-[#b91c1c]/15 data-[highlighted]:text-[#fca5a5] flex items-center gap-2.5 outline-none transition-colors"
                >
                  <LogOut size={14} className="shrink-0" />
                  <span>Disconnect AniList</span>
                </DropdownMenuItem>
              </>
            ) : (
              <>
                <DropdownMenuItem
                  onSelect={() => setIsModalOpen(true)}
                  onClick={() => setIsModalOpen(true)}
                  className="rounded-[18px] px-3.5 py-2.5 cursor-pointer bg-white text-[#09090b] hover:bg-white/90 focus:bg-white/90 focus:text-[#09090b] data-[highlighted]:bg-white/90 data-[highlighted]:text-[#09090b] flex items-center gap-3 outline-none transition-colors"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#09090b]/[0.08]">
                    <AtSign size={15} className="text-[#09090b]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-semibold leading-tight text-[#09090b]">
                      Connect username
                    </div>
                    <div className="text-[11.5px] leading-snug text-[#09090b]/60 mt-0.5">
                      Mirror your AniList library
                    </div>
                  </div>
                </DropdownMenuItem>

                <DropdownMenuItem
                  onSelect={handleOAuthConnect}
                  onClick={handleOAuthConnect}
                  className="rounded-[18px] px-3.5 py-2.5 cursor-pointer text-white hover:bg-white/[0.08] focus:bg-white/[0.08] focus:text-white data-[highlighted]:bg-white/[0.08] data-[highlighted]:text-white flex items-center gap-3 outline-none transition-colors"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.07]">
                    <Link2 size={14} className="text-white/75" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-semibold leading-tight">
                      Authorize AniList
                    </div>
                    <div className="text-[11.5px] leading-snug text-white/45 mt-0.5">
                      Enable 2-way cloud sync
                    </div>
                  </div>
                </DropdownMenuItem>
              </>
            )}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* SYNC / BIND CONFIG MODAL */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="sm:max-w-md border-0 bg-[#111116]/98 backdrop-blur-2xl text-white rounded-[32px] p-7 shadow-[0_32px_90px_rgba(0,0,0,0.8)] outline-none font-sans">
          <DialogTitle className="text-[20px] font-semibold flex items-center gap-2.5 leading-tight">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.08]">
              <PuffedAnilist size={17} />
            </span>
            <span>AniList Sync</span>
          </DialogTitle>

          <div className="space-y-4 mt-2">
            {/* 1. STATUS SUMMARY */}
            <div className="p-4 rounded-[22px] bg-white/[0.045] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-white/50 text-[12.5px] font-medium">Connection</span>
                <span
                  className={cn(
                    "text-[11.5px] font-semibold px-2.5 py-1 rounded-full leading-none",
                    hasToken || username
                      ? "bg-[#f3e6cc]/15 text-[#f3e6cc]"
                      : "bg-white/[0.08] text-white/60"
                  )}
                >
                  {hasToken ? '2-Way Synced' : username ? 'Linked' : 'Not linked'}
                </span>
              </div>
              <p className="text-[13px] text-white/55 leading-relaxed">
                {user
                  ? 'Your library stays stored in your Kagemi account and mirrors cleanly with AniList.'
                  : 'Browsing as guest. AniList titles will be saved locally on this device.'}
              </p>
            </div>

            {/* 2. USERNAME INPUT & SYNC */}
            <div className="space-y-2">
              <label className="text-[12.5px] font-medium text-white/60 block pl-1">
                AniList username
              </label>
              <div className="flex gap-2">
                <Input
                  value={tempUsername}
                  onChange={(e) => setTempUsername(e.target.value)}
                  placeholder="e.g. codeacezero"
                  className="h-11 bg-white/[0.06] border-0 text-[14px] text-white placeholder:text-white/35 rounded-full px-4 outline-none focus:bg-white/[0.1] focus-visible:ring-0"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      runPull(tempUsername);
                    }
                  }}
                />
                <Button
                  type="button"
                  onClick={() => runPull(tempUsername)}
                  disabled={isSyncing !== null || !tempUsername.trim()}
                  className="h-11 px-5 rounded-full bg-white text-[#09090b] hover:bg-white/90 text-[13.5px] font-semibold shrink-0 outline-none focus:outline-none focus:ring-0 cursor-pointer"
                >
                  {isSyncing ? <Loader2 size={14} className="animate-spin" /> : 'Sync'}
                </Button>
              </div>
            </div>

            {/* 3. OAUTH UPGRADE CALLOUT */}
            {!hasToken && (
              <div className="p-4 rounded-[22px] bg-white/[0.035] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[13.5px] text-white font-semibold">2-way cloud sync</span>
                  <p className="text-[12px] text-white/45 mt-0.5 leading-snug">
                    Authorize OAuth to push progress automatically.
                  </p>
                </div>
                <Button
                  type="button"
                  onClick={handleOAuthConnect}
                  className="h-9 px-4 rounded-full bg-white/[0.09] hover:bg-white/[0.15] text-white font-semibold text-[12.5px] shrink-0 outline-none focus:outline-none focus:ring-0 cursor-pointer"
                >
                  <Link2 size={12} className="mr-1.5" />
                  Authorize
                </Button>
              </div>
            )}

            {/* 4. SETTINGS REDIRECT & CLOSE */}
            <div className="pt-2 flex items-center justify-between text-[13px]">
              <button
                type="button"
                onClick={() => {
                  setIsModalOpen(false);
                  router.push('/settings?tab=integrations');
                }}
                className="text-white/50 hover:text-white transition-colors flex items-center gap-1 font-medium outline-none cursor-pointer"
              >
                <span>Integration settings</span>
                <span>↗</span>
              </button>

              <Button
                type="button"
                variant="ghost"
                onClick={() => setIsModalOpen(false)}
                className="h-9 px-4 rounded-full text-white/55 hover:text-white hover:bg-white/[0.07] text-[13px] font-medium outline-none focus:outline-none focus:ring-0 cursor-pointer"
              >
                Close
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
