'use client';

import React, { useState, useEffect, useMemo, memo, useRef } from 'react';
import Link from 'next/link';
import RoleGuard from '@/components/Auth/RoleGuard';
import { useSettings } from '@/hooks/useSettings';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { ImageAPI } from '@/lib/api';
import { SITE_CONFIG } from '@/lib/site-config';
import KagemiIcon, { KagemiIconName } from '@/components/UIx/KagemiIcons';
import ProfileAvatar from '@/components/User/ProfileAvatar';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import RoleTitleManager from '@/components/Admin/RoleTitleManager';
import GuildBoardsPanel from '@/components/Admin/GuildBoardsPanel';
import AnalyticsSection from '@/components/Admin/AnalyticsSection';
import { cn } from '@/lib/utils';

const notify = (
  title: string,
  message: string,
  type: 'success' | 'error' | 'system' = 'system'
) => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('shadow-whisper', {
        detail: { id: Date.now(), type, title, message },
      })
    );
  }
};

type Tab =
  | 'GUILD_DESK'
  | 'GUILD_INFO'
  | 'ADVENTURERS'
  | 'TITLES_HIERARCHY'
  | 'GUILD_BOARDS'
  | 'VOICES'
  | 'NOTICE';

const MANAGER_TABS: Array<{ id: Tab; icon: KagemiIconName; label: string }> = [
  { id: 'GUILD_DESK', icon: 'grid', label: 'Overview' },
  { id: 'GUILD_INFO', icon: 'manga', label: 'Site Info' },
  { id: 'ADVENTURERS', icon: 'user', label: 'Members' },
  { id: 'TITLES_HIERARCHY', icon: 'crown', label: 'Titles & Roles' },
  { id: 'GUILD_BOARDS', icon: 'layers', label: 'Guild Boards' },
  { id: 'VOICES', icon: 'mic', label: 'Voices' },
  { id: 'NOTICE', icon: 'compose', label: 'Notices' },
];

export default function GuildManagerDashboard() {
  const [activeTab, setActiveTab] = useState<Tab>('GUILD_DESK');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const { user } = useAuth();

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('guild_manager_tab');
      if (saved) setActiveTab(saved === 'ANALYTICS' ? 'GUILD_DESK' : (saved as Tab));
    }
  }, []);

  const switchTab = (tab: Tab) => {
    setActiveTab(tab);
    localStorage.setItem('guild_manager_tab', tab);
  };

  return (
    <RoleGuard allowedRoles={['admin', 'moderator']}>
      <div className="relative flex h-screen w-full flex-col overflow-hidden bg-[#09090b] text-white font-sans md:flex-row">
        {/* Desktop Collapsible Sidebar */}
        <aside
          className={cn(
            'sticky top-0 z-40 hidden h-screen shrink-0 flex-col justify-between bg-[#0e0e13]/95 backdrop-blur-2xl transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] md:flex',
            isCollapsed ? 'w-[76px] p-3' : 'w-64 p-5'
          )}
        >
          <div className="flex flex-1 flex-col gap-6 overflow-hidden">
            <div
              className={cn(
                'flex shrink-0 items-center justify-between pb-2',
                isCollapsed && 'justify-center'
              )}
            >
              {!isCollapsed && (
                <div className="flex items-center gap-2.5">
                  <KagemiIcon name="shield" size={28} active className="text-[#f3e6cc]" />
                  <div className="flex flex-col leading-none">
                    <span className="text-[16px] font-semibold text-white">Kagemi</span>
                    <span className="mt-0.5 text-[11px] font-medium text-white/45">
                      Manager Console
                    </span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setIsCollapsed((v) => !v)}
                aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-white/70 transition-colors hover:bg-white/[0.12] hover:text-white cursor-pointer"
              >
                <KagemiIcon
                  name={isCollapsed ? 'sidebar-open' : 'sidebar-close'}
                  size={17}
                />
              </button>
            </div>

            <nav className="flex flex-1 flex-col gap-1 overflow-y-auto custom-scrollbar">
              {MANAGER_TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => switchTab(tab.id)}
                    title={isCollapsed ? tab.label : undefined}
                    className={cn(
                      'flex items-center gap-3 rounded-full text-[14px] font-semibold transition-colors cursor-pointer',
                      isCollapsed ? 'h-11 w-11 justify-center mx-auto' : 'h-11 w-full px-4',
                      isActive
                        ? 'bg-white text-[#09090b]'
                        : 'text-white/62 hover:bg-white/[0.07] hover:text-white'
                    )}
                  >
                    <KagemiIcon name={tab.icon} size={18} active={isActive} />
                    {!isCollapsed && <span className="truncate">{tab.label}</span>}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="shrink-0 pt-3">
            <Link
              href="/home"
              className={cn(
                'flex h-11 items-center gap-2.5 rounded-full bg-white/[0.06] text-[13.5px] font-semibold text-white/80 transition-colors hover:bg-white/[0.12] hover:text-white',
                isCollapsed ? 'w-11 justify-center mx-auto' : 'w-full px-4'
              )}
            >
              <KagemiIcon name="chevron-left" size={16} />
              {!isCollapsed && <span>Back to app</span>}
            </Link>
          </div>
        </aside>

        {/* Mobile Header */}
        <header className="sticky top-0 z-40 flex w-full items-center justify-between bg-[#0e0e13]/92 px-4 py-3 backdrop-blur-2xl md:hidden">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.06] text-white cursor-pointer"
            >
              <KagemiIcon name="menu" size={19} />
            </button>
            <span className="text-[16px] font-semibold text-white">Manager</span>
          </div>

          <Link
            href="/home"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/[0.06] px-3.5 text-[13px] font-semibold text-white/85"
          >
            <KagemiIcon name="chevron-left" size={14} />
            <span>Back</span>
          </Link>
        </header>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-[100] flex md:hidden">
            <div
              className="fixed inset-0 bg-black/75 backdrop-blur-md"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col justify-between bg-[#0e0e13] p-5 shadow-2xl">
              <div>
                <div className="mb-6 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <KagemiIcon name="shield" size={26} active className="text-[#f3e6cc]" />
                    <span className="text-[16px] font-semibold text-white">Manager</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Close menu"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-white/75"
                  >
                    <KagemiIcon name="close" size={16} />
                  </button>
                </div>

                <div className="flex flex-col gap-1">
                  {MANAGER_TABS.map((tab) => {
                    const isActive = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          switchTab(tab.id);
                          setMobileMenuOpen(false);
                        }}
                        className={cn(
                          'flex h-11 w-full items-center gap-3 rounded-full px-4 text-[14px] font-semibold transition-colors',
                          isActive
                            ? 'bg-white text-[#09090b]'
                            : 'text-white/65 hover:bg-white/[0.07] hover:text-white'
                        )}
                      >
                        <KagemiIcon name={tab.icon} size={17} active={isActive} />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <Link
                href="/home"
                onClick={() => setMobileMenuOpen(false)}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-white/[0.07] text-[13.5px] font-semibold text-white/85"
              >
                <KagemiIcon name="chevron-left" size={15} />
                <span>Back to app</span>
              </Link>
            </div>
          </div>
        )}

        {/* Main Scroll Area */}
        <main className="relative z-10 h-full min-w-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6 md:px-8 md:py-7">
          {/* Header Lockup */}
          <header className="mb-7 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <KagemiIcon
                name={MANAGER_TABS.find((t) => t.id === activeTab)?.icon || 'shield'}
                size={40}
                active
                className="shrink-0 text-white"
              />
              <div className="flex flex-col justify-center">
                <h1 className="pb-0.5 text-[24px] sm:text-[30px] font-semibold leading-[1.08] tracking-tight text-white">
                  {MANAGER_TABS.find((t) => t.id === activeTab)?.label || 'Manager'}
                </h1>
                <p className="mt-0.5 text-[12.5px] leading-none text-white/46">
                  Moderation &amp; operations console
                </p>
              </div>
            </div>

            <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/[0.06] px-4 text-[12.5px] font-semibold text-[#f3e6cc]">
              <KagemiIcon name="shield" size={14} active />
              <span>Manager access</span>
            </span>
          </header>

          {/* Active Tab Content */}
          <div className="min-h-[480px]">
            {activeTab === 'GUILD_DESK' && <OverviewTab changeTab={switchTab} />}
            {activeTab === 'GUILD_INFO' && <IdentityTab />}
            {activeTab === 'ADVENTURERS' && <RosterTab />}
            {activeTab === 'TITLES_HIERARCHY' && <RoleTitleManager />}
            {activeTab === 'GUILD_BOARDS' && <GuildBoardsPanel />}
            {activeTab === 'VOICES' && <VoiceTab />}
            {activeTab === 'NOTICE' && <BroadcastTab />}
          </div>

          <footer className="mt-12 py-6 text-center text-[12px] text-white/35">
            Kagemi Manager Console · {user?.email || 'Authenticated'}
          </footer>
        </main>
      </div>
    </RoleGuard>
  );
}

const OverviewTab = memo(({ changeTab }: { changeTab: (t: Tab) => void }) => {
  const { settings, isLoaded } = useSettings();
  const isLocked = isLoaded && String((settings as any)?.maintenanceMode) === 'true';

  return (
    <div className="space-y-6">
      <AnalyticsSection accentColor="red" />

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        <div className="flex flex-col justify-between rounded-[30px] bg-white/[0.035] p-6 sm:p-7">
          <div>
            <div className="mb-5 flex items-center justify-between">
              <KagemiIcon
                name="shield"
                size={34}
                active
                className={isLocked ? 'text-[#f87171]' : 'text-[#f3e6cc]'}
              />
              <span
                className={cn(
                  'rounded-full px-3 py-1 text-[12px] font-semibold',
                  isLocked
                    ? 'bg-[#b91c1c]/20 text-[#fca5a5]'
                    : 'bg-[#f3e6cc]/15 text-[#f3e6cc]'
                )}
              >
                {isLocked ? 'Maintenance' : 'Open'}
              </span>
            </div>
            <h3 className="text-[22px] font-semibold text-white">Site status</h3>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-white/48">
              {isLocked
                ? 'Lockdown mode is active. Contact admin for access changes.'
                : 'Kagemi is live and accessible to all members.'}
            </p>
          </div>

          <div className="mt-6 flex h-11 items-center justify-center rounded-full bg-white/[0.05] text-[13px] font-medium text-white/40">
            Admin-only toggle
          </div>
        </div>

        <div className="rounded-[30px] bg-white/[0.035] p-6 sm:p-7 md:col-span-1 lg:col-span-2">
          <div className="mb-5 flex items-center gap-2.5">
            <KagemiIcon name="layers" size={22} active className="text-white/80" />
            <h3 className="text-[19px] font-semibold text-white">Quick actions</h3>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <CmdTile label="Members" icon="user" onClick={() => changeTab('ADVENTURERS')} />
            <CmdTile label="Voices" icon="mic" onClick={() => changeTab('VOICES')} />
            <CmdTile label="Notices" icon="compose" onClick={() => changeTab('NOTICE')} />
            <div className="flex flex-col items-center justify-center gap-2.5 rounded-[24px] bg-white/[0.025] p-5 text-white/35">
              <KagemiIcon name="lock" size={24} />
              <span className="text-[13px] font-semibold">Locked</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
OverviewTab.displayName = 'OverviewTab';

const IdentityTab = memo(() => {
  const { settings, isLoaded } = useSettings();
  const [formData, setFormData] = useState<any>({});

  useEffect(() => {
    if (isLoaded) setFormData({ ...settings });
  }, [settings, isLoaded]);

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
      <div className="rounded-[30px] bg-white/[0.035] p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <KagemiIcon name="manga" size={20} active className="text-white/75" />
          <h3 className="text-[17px] font-semibold text-white">Active metadata</h3>
        </div>

        <div className="space-y-4 text-[13px] text-white/60">
          <div>
            <p className="text-[12px] font-semibold text-white/40">Title</p>
            <p className="mt-0.5 text-white/85">{formData.seoTitle || SITE_CONFIG.title}</p>
          </div>
          <div>
            <p className="text-[12px] font-semibold text-white/40">Description</p>
            <p className="mt-0.5 leading-relaxed">
              {formData.seoDesc || SITE_CONFIG.description.slice(0, 110) + '...'}
            </p>
          </div>
          <div>
            <p className="mb-1.5 text-[12px] font-semibold text-white/40">Locales</p>
            <p className="leading-relaxed text-white/65">{SITE_CONFIG.locales.join(', ')}</p>
          </div>
          <div>
            <p className="mb-2 text-[12px] font-semibold text-white/40">Social card</p>
            <div className="aspect-video overflow-hidden rounded-[18px] bg-black">
              <img
                src={formData.seoImage || SITE_CONFIG.ogImage}
                className="h-full w-full object-cover opacity-85"
                alt="OG Preview"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-5 xl:col-span-2">
        <div className="rounded-[30px] bg-white/[0.035] p-6 sm:p-7">
          <div className="mb-5 flex items-center gap-2.5">
            <KagemiIcon name="shield" size={20} active className="text-white/75" />
            <h3 className="text-[18px] font-semibold text-white">Site identity (read-only)</h3>
          </div>
          <div className="grid grid-cols-1 gap-4 opacity-65 md:grid-cols-2">
            <InputGroup label="Site name" value={formData.siteName} disabled />
            <InputGroup label="Logo text" value={formData.logoText} disabled />
            <InputGroup
              label="Emblem URL"
              value={formData.logoUrl}
              disabled
              className="md:col-span-2"
            />
          </div>
        </div>

        <div className="rounded-[30px] bg-white/[0.035] p-6 sm:p-7">
          <div className="mb-5 flex items-center gap-2.5">
            <KagemiIcon name="search" size={20} className="text-white/75" />
            <h3 className="text-[18px] font-semibold text-white">SEO config (read-only)</h3>
          </div>
          <div className="space-y-4 opacity-65">
            <InputGroup label="Page title override" value={formData.seoTitle} disabled />
            <div className="space-y-1.5">
              <label className="pl-1 text-[12.5px] font-medium text-white/55">
                Meta description
              </label>
              <textarea
                value={formData.seoDesc || ''}
                disabled
                className="min-h-[110px] w-full resize-none rounded-[20px] bg-white/[0.05] p-4 text-[14px] text-white outline-none cursor-not-allowed"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
IdentityTab.displayName = 'IdentityTab';

const RosterTab = memo(() => {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'BANNED'>('ALL');
  const [page, setPage] = useState(1);
  const ITEMS_PER_PAGE = 24;

  const [warnOpen, setWarnOpen] = useState(false);
  const [warnTarget, setWarnTarget] = useState<string | null>(null);
  const [warnMsg, setWarnMsg] = useState('');

  const fetchUsers = async () => {
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500);
    if (data) {
      const sorted = data.sort((a: any, b: any) => {
        if (a.id === currentUser?.id) return -1;
        if (b.id === currentUser?.id) return 1;
        const w = (r: string) => (r === 'admin' ? 3 : r === 'moderator' ? 2 : 1);
        return w(b.role) - w(a.role);
      });
      setUsers(sorted);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, [currentUser]);

  const handleBan = async (uid: string, banned: boolean) => {
    const { error } = await supabase
      .from('profiles')
      .update({ is_banned: !banned })
      .eq('id', uid);
    if (error) notify('Error', 'Action failed', 'error');
    else {
      notify('Status updated', banned ? 'Member reinstated' : 'Member banned', 'success');
      fetchUsers();
    }
  };

  const sendWarning = async () => {
    if (!warnTarget || !warnMsg.trim()) return;
    await supabase
      .from('notifications')
      .insert({ user_id: warnTarget, type: 'GUILD_WARNING', content: warnMsg.trim() });
    notify('Sent', 'Warning dispatched', 'success');
    setWarnOpen(false);
    setWarnMsg('');
  };

  const filteredUsers = useMemo(
    () =>
      users.filter((u) => {
        const matchesSearch = u.username?.toLowerCase().includes(search.toLowerCase());
        return filter === 'BANNED' ? matchesSearch && u.is_banned : matchesSearch;
      }),
    [users, search, filter]
  );

  const displayedUsers = filteredUsers.slice(
    (page - 1) * ITEMS_PER_PAGE,
    page * ITEMS_PER_PAGE
  );
  const totalPages = Math.ceil(filteredUsers.length / ITEMS_PER_PAGE);

  return (
    <div className="space-y-5">
      <div className="flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1 sm:max-w-sm">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/40">
            <KagemiIcon name="search" size={16} />
          </span>
          <input
            placeholder="Find member..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="h-11 w-full rounded-full bg-white/[0.06] pl-11 pr-4 text-[14px] text-white placeholder-white/40 outline-none focus:bg-white/[0.11]"
          />
        </div>

        <div className="flex shrink-0 items-center gap-1 rounded-full bg-white/[0.05] p-1">
          {(['ALL', 'BANNED'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => {
                setFilter(f);
                setPage(1);
              }}
              className={cn(
                'h-9 rounded-full px-4 text-[13px] font-semibold transition-colors cursor-pointer',
                filter === f
                  ? 'bg-white text-[#09090b]'
                  : 'text-white/60 hover:text-white'
              )}
            >
              {f === 'ALL' ? 'All' : 'Banned'}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {displayedUsers.map((u) => {
          const isMe = u.id === currentUser?.id;
          const isStaff = u.role === 'admin' || u.role === 'moderator';
          const canInteract = !isMe && !isStaff;

          return (
            <div
              key={u.id}
              className="flex flex-col gap-3.5 rounded-[26px] bg-white/[0.035] p-4 transition-colors hover:bg-white/[0.06]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <ProfileAvatar profile={u} className="h-12 w-12 shrink-0" />
                  <div className="min-w-0">
                    <h4 className="truncate text-[15px] font-semibold text-white">
                      {u.username}
                      {isMe && (
                        <span className="ml-2 text-[11.5px] font-semibold text-[#f3e6cc]">
                          You
                        </span>
                      )}
                    </h4>
                    <p className="mt-0.5 text-[12px] capitalize text-white/45">
                      {u.role}
                      {u.is_banned ? ' · Banned' : ''}
                    </p>
                  </div>
                </div>

                {canInteract ? (
                  <button
                    type="button"
                    onClick={() => handleBan(u.id, u.is_banned)}
                    aria-label={u.is_banned ? 'Unban member' : 'Ban member'}
                    className={cn(
                      'flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer',
                      u.is_banned
                        ? 'bg-[#f3e6cc]/15 text-[#f3e6cc] hover:bg-[#f3e6cc]/25'
                        : 'bg-white/[0.06] text-white/65 hover:bg-[#b91c1c]/20 hover:text-[#fca5a5]'
                    )}
                  >
                    <KagemiIcon name={u.is_banned ? 'check' : 'lock'} size={15} />
                  </button>
                ) : (
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center text-white/25">
                    <KagemiIcon name="shield" size={16} />
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {canInteract ? (
                  <button
                    type="button"
                    onClick={() => {
                      setWarnTarget(u.id);
                      setWarnOpen(true);
                    }}
                    className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-white/[0.06] text-[12.5px] font-semibold text-white/80 transition-colors hover:bg-white/[0.12] hover:text-white cursor-pointer"
                  >
                    <KagemiIcon name="alert" size={14} className="text-[#f3e6cc]" />
                    <span>Warn</span>
                  </button>
                ) : (
                  <span className="flex h-9 flex-1 items-center justify-center rounded-full bg-white/[0.03] text-[12px] text-white/35">
                    Protected
                  </span>
                )}

                <Dialog>
                  <DialogTrigger asChild>
                    <button
                      type="button"
                      className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-white/[0.06] text-[12.5px] font-semibold text-white/80 transition-colors hover:bg-white/[0.12] hover:text-white cursor-pointer"
                    >
                      <KagemiIcon name="message" size={14} />
                      <span>Reports</span>
                    </button>
                  </DialogTrigger>
                  <DialogContent className="rounded-[28px] border-0 bg-[#141419] p-6 text-white font-sans">
                    <DialogHeader>
                      <DialogTitle className="text-[18px] font-semibold">Reports</DialogTitle>
                    </DialogHeader>
                    <p className="text-[14px] text-white/50">No active reports.</p>
                  </DialogContent>
                </Dialog>
              </div>
            </div>
          );
        })}
      </div>

      {totalPages > 1 && (
        <div className="flex flex-wrap justify-center gap-1.5 pt-2">
          {Array.from({ length: totalPages }, (_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setPage(i + 1)}
              className={cn(
                'h-9 w-9 rounded-full text-[13px] font-semibold transition-colors cursor-pointer',
                page === i + 1
                  ? 'bg-white text-[#09090b]'
                  : 'bg-white/[0.06] text-white/65 hover:bg-white/[0.12]'
              )}
            >
              {i + 1}
            </button>
          ))}
        </div>
      )}

      <Dialog open={warnOpen} onOpenChange={setWarnOpen}>
        <DialogContent className="rounded-[28px] border-0 bg-[#141419] p-6 text-white font-sans">
          <DialogHeader>
            <DialogTitle className="text-[18px] font-semibold">Issue warning</DialogTitle>
          </DialogHeader>
          <input
            placeholder="Reason for warning..."
            value={warnMsg}
            onChange={(e) => setWarnMsg(e.target.value)}
            className="h-11 w-full rounded-full bg-white/[0.07] px-4 text-[14px] text-white placeholder-white/40 outline-none focus:bg-white/[0.12]"
          />
          <DialogFooter>
            <button
              type="button"
              onClick={sendWarning}
              className="h-10 rounded-full bg-white px-6 text-[13.5px] font-semibold text-[#09090b] hover:bg-white/90 cursor-pointer"
            >
              Send warning
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
});
RosterTab.displayName = 'RosterTab';

const VoiceTab = memo(() => {
  const [voices, setVoices] = useState<any[]>([]);
  const [playing, setPlaying] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [newVoice, setNewVoice] = useState({ name: '', lang: 'en', type: 'welcome' });
  const [customLang, setCustomLang] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const targets = [
    'welcome',
    'register',
    'greet-master',
    'greet-adventurer',
    'greet-traveler',
    'bye-master',
    'bye-adventurer',
  ];

  const fetchVoices = async () => {
    try {
      const { data } = await supabase
        .from('voice_packs')
        .select('*')
        .order('created_at', { ascending: false });
      let staticData = [];
      try {
        const res = await fetch('/api/system/voices');
        if (res.ok) {
          const json = await res.json();
          staticData = json.staticVoices || [];
        }
      } catch {}
      setVoices([...(data || []), ...staticData]);
    } catch {}
  };

  useEffect(() => {
    fetchVoices();
  }, []);

  const toggleAudio = (url: string, id: string) => {
    if (playing === id) {
      audioRef.current?.pause();
      setPlaying(null);
    } else {
      if (audioRef.current) audioRef.current.pause();
      audioRef.current = new Audio(url);
      audioRef.current.onended = () => setPlaying(null);
      audioRef.current.play();
      setPlaying(id);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !newVoice.name) {
      notify('Error', 'Name required', 'error');
      return;
    }
    setUploading(true);
    const finalLang = customLang || newVoice.lang;

    try {
      const path = `voices/${finalLang}/${newVoice.name}-${newVoice.type}.${file.name.split('.').pop()}`;
      const { error } = await supabase.storage.from('voice-foundry').upload(path, file);
      if (error) throw error;

      const {
        data: { publicUrl },
      } = supabase.storage.from('voice-foundry').getPublicUrl(path);
      await supabase.from('voice_packs').insert({
        name: newVoice.name,
        character: newVoice.name,
        language: finalLang,
        event_trigger: newVoice.type.toUpperCase(),
        file_url: publicUrl,
        source: 'DB',
      });

      notify('Uploaded', 'Voice clip saved', 'success');
      fetchVoices();
    } catch (err: any) {
      notify('Error', err.message, 'error');
    }
    setUploading(false);
  };

  const handleDelete = async (id: string) => {
    await supabase.from('voice_packs').delete().eq('id', id);
    notify('Removed', 'Voice clip deleted', 'success');
    fetchVoices();
  };

  const grouped = useMemo(
    () =>
      voices.reduce((acc: any, v: any) => {
        const lang = v.language || 'en';
        if (!acc[lang]) acc[lang] = {};
        const char = v.character || v.name;
        if (!acc[lang][char]) acc[lang][char] = [];
        acc[lang][char].push(v);
        return acc;
      }, {}),
    [voices]
  );

  const langs = Object.keys(grouped)
    .concat(['en'])
    .filter((v, i, a) => a.indexOf(v) === i);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <Tabs defaultValue="en" className="w-full">
          <TabsList className="mb-4 flex h-auto flex-wrap gap-1 rounded-full bg-white/[0.05] p-1">
            {langs.map((lang) => (
              <TabsTrigger
                key={lang}
                value={lang}
                className="rounded-full px-4 py-1.5 text-[12.5px] font-semibold uppercase data-[state=active]:bg-white data-[state=active]:text-[#09090b]"
              >
                {lang}
              </TabsTrigger>
            ))}
          </TabsList>

          {Object.entries(grouped).map(([lang, chars]: any) => (
            <TabsContent key={lang} value={lang} className="space-y-2.5">
              <Accordion type="single" collapsible>
                {Object.entries(chars).map(([charName, list]: any) => (
                  <AccordionItem
                    key={charName}
                    value={charName}
                    className="mb-2.5 rounded-[24px] border-0 bg-white/[0.035] px-5"
                  >
                    <AccordionTrigger className="py-4 hover:no-underline">
                      <div className="flex items-center gap-3">
                        <KagemiIcon name="mic" size={18} active className="text-white/80" />
                        <span className="text-[15px] font-semibold capitalize text-white">
                          {charName}
                        </span>
                        <span className="text-[12.5px] text-white/40 tabular-nums">
                          {list.length} clips
                        </span>
                      </div>
                    </AccordionTrigger>
                    <AccordionContent className="space-y-2 pb-4">
                      {(list as any[]).map((v) => (
                        <div
                          key={v.id}
                          className="flex items-center justify-between rounded-[16px] bg-white/[0.04] px-4 py-2.5"
                        >
                          <span className="text-[13px] font-medium capitalize text-white/75">
                            {String(v.event_trigger || v.type || '').toLowerCase()}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleAudio(v.file_url || v.path, v.id)}
                              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08] text-white hover:bg-white hover:text-[#09090b] cursor-pointer"
                            >
                              <KagemiIcon
                                name={playing === v.id ? 'pause' : 'play'}
                                size={13}
                                active
                              />
                            </button>
                            {v.source !== 'FILE' && (
                              <button
                                type="button"
                                onClick={() => handleDelete(v.id)}
                                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-[#f87171] hover:bg-[#b91c1c]/20 cursor-pointer"
                              >
                                <KagemiIcon name="trash" size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </TabsContent>
          ))}
        </Tabs>
      </div>

      {/* Upload Voice Panel */}
      <div className="h-fit space-y-4 rounded-[30px] bg-white/[0.035] p-6">
        <div className="flex items-center gap-2.5">
          <KagemiIcon name="plus" size={18} active className="text-white" />
          <h3 className="text-[17px] font-semibold text-white">Add voice clip</h3>
        </div>

        <InputGroup
          label="Voice name"
          value={newVoice.name}
          onChange={(v: string) => setNewVoice({ ...newVoice, name: v })}
          placeholder="e.g. Hana"
        />

        <div className="space-y-1.5">
          <label className="pl-1 text-[12.5px] font-medium text-white/55">Language</label>
          <div className="flex gap-2">
            {(['en', 'jp'] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => {
                  setNewVoice({ ...newVoice, lang: l });
                  setCustomLang('');
                }}
                className={cn(
                  'h-10 flex-1 rounded-full text-[13px] font-semibold uppercase transition-colors cursor-pointer',
                  newVoice.lang === l && !customLang
                    ? 'bg-white text-[#09090b]'
                    : 'bg-white/[0.06] text-white/65 hover:text-white'
                )}
              >
                {l}
              </button>
            ))}
          </div>
          <input
            placeholder="Custom folder (optional)"
            value={customLang}
            onChange={(e) => setCustomLang(e.target.value)}
            className="mt-2 h-10 w-full rounded-full bg-white/[0.06] px-4 text-[13.5px] text-white placeholder-white/40 outline-none focus:bg-white/[0.11]"
          />
        </div>

        <div className="space-y-1.5">
          <label className="pl-1 text-[12.5px] font-medium text-white/55">Trigger event</label>
          <div className="flex flex-wrap gap-1.5">
            {targets.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setNewVoice({ ...newVoice, type: t })}
                className={cn(
                  'rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors cursor-pointer',
                  newVoice.type === t
                    ? 'bg-white text-[#09090b]'
                    : 'bg-white/[0.06] text-white/65 hover:text-white'
                )}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          className="flex h-24 w-full flex-col items-center justify-center gap-2 rounded-[22px] bg-white/[0.05] text-white/70 transition-colors hover:bg-white/[0.1] hover:text-white cursor-pointer"
        >
          <KagemiIcon name="upload" size={24} />
          <span className="text-[13px] font-semibold">
            {uploading ? 'Uploading...' : 'Choose audio file'}
          </span>
        </button>
        <input
          type="file"
          ref={fileInput}
          className="hidden"
          accept="audio/*"
          onChange={handleUpload}
        />
      </div>
    </div>
  );
});
VoiceTab.displayName = 'VoiceTab';

const BroadcastTab = memo(() => {
  const [msg, setMsg] = useState('');
  const [header, setHeader] = useState('');
  const [notices, setNotices] = useState<any[]>([]);
  const [imageUrl, setImageUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const imgInput = useRef<HTMLInputElement>(null);

  const fetchNotices = async () => {
    const { data } = await supabase
      .from('guild_notices')
      .select('*')
      .order('created_at', { ascending: false });
    if (data) setNotices(data);
  };

  useEffect(() => {
    fetchNotices();
  }, []);

  const handleImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await ImageAPI.uploadImage(file);
      setImageUrl(url);
      notify('Uploaded', 'Image attached', 'success');
    } catch {
      notify('Error', 'Upload failed', 'error');
    }
    setUploading(false);
  };

  const handlePost = async () => {
    if (!msg.trim()) return;
    const { error } = await supabase
      .from('guild_notices')
      .insert({ header, content: msg, image_url: imageUrl });
    if (error) notify('Error', error.message, 'error');
    else {
      notify('Posted', 'Notice published', 'success');
      setMsg('');
      setHeader('');
      setImageUrl('');
      fetchNotices();
    }
  };

  const deleteNotice = async (id: string) => {
    await supabase.from('guild_notices').delete().eq('id', id);
    notify('Removed', 'Notice deleted', 'success');
    fetchNotices();
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <div className="h-fit space-y-4 rounded-[30px] bg-white/[0.035] p-6">
        <div className="flex items-center gap-2.5">
          <KagemiIcon name="compose" size={20} active className="text-white" />
          <h3 className="text-[17px] font-semibold text-white">Post notice</h3>
        </div>

        <InputGroup
          label="Title"
          value={header}
          onChange={setHeader}
          placeholder="Notice headline..."
        />

        <div className="space-y-1.5">
          <label className="pl-1 text-[12.5px] font-medium text-white/55">Message</label>
          <textarea
            value={msg}
            onChange={(e) => setMsg(e.target.value)}
            placeholder="Write an announcement..."
            className="min-h-[140px] w-full resize-none rounded-[22px] bg-white/[0.06] p-4 text-[14.5px] text-white placeholder-white/40 outline-none focus:bg-white/[0.1]"
          />
        </div>

        <button
          type="button"
          onClick={() => imgInput.current?.click()}
          className="flex h-20 w-full items-center justify-center gap-2 rounded-[20px] bg-white/[0.05] text-[13px] font-medium text-white/65 hover:bg-white/[0.1] hover:text-white cursor-pointer"
        >
          {imageUrl ? (
            <img src={imageUrl} alt="Attached" className="h-14 w-auto rounded-lg object-cover" />
          ) : (
            <>
              <KagemiIcon name="camera" size={18} />
              <span>{uploading ? 'Uploading...' : 'Attach image (optional)'}</span>
            </>
          )}
        </button>
        <input
          type="file"
          ref={imgInput}
          className="hidden"
          accept="image/*"
          onChange={handleImage}
        />

        <button
          type="button"
          onClick={handlePost}
          disabled={uploading || !msg.trim()}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white text-[14.5px] font-semibold text-[#09090b] transition-transform hover:bg-white/90 active:scale-[0.985] disabled:opacity-40 cursor-pointer"
        >
          <KagemiIcon name="send" size={16} active />
          <span>Publish notice</span>
        </button>
      </div>

      <div className="space-y-3 lg:col-span-2">
        {notices.map((n) => (
          <div
            key={n.id}
            className="flex items-start gap-4 rounded-[26px] bg-white/[0.035] p-5"
          >
            {n.image_url && (
              <img
                src={n.image_url}
                alt=""
                className="h-20 w-20 shrink-0 rounded-[16px] object-cover"
              />
            )}
            <div className="min-w-0 flex-1">
              {n.header && (
                <h4 className="text-[16px] font-semibold text-white">{n.header}</h4>
              )}
              <p className="mt-1 text-[14px] leading-relaxed text-white/70">{n.content}</p>
              <span className="mt-2 block text-[12px] text-white/38">
                {new Date(n.created_at).toLocaleDateString()}
              </span>
            </div>
            <button
              type="button"
              onClick={() => deleteNotice(n.id)}
              aria-label="Delete notice"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-[#f87171] hover:bg-[#b91c1c]/20 cursor-pointer"
            >
              <KagemiIcon name="trash" size={15} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
});
BroadcastTab.displayName = 'BroadcastTab';

const InputGroup = ({
  label,
  value,
  onChange,
  placeholder,
  className,
  disabled,
}: any) => (
  <div className={cn('space-y-1.5', className)}>
    <label className="pl-1 text-[12.5px] font-medium text-white/55">{label}</label>
    <input
      value={value || ''}
      onChange={(e) => onChange && onChange(e.target.value)}
      placeholder={placeholder}
      disabled={disabled}
      className={cn(
        'h-11 w-full rounded-full bg-white/[0.06] px-4 text-[14px] text-white placeholder-white/40 outline-none focus:bg-white/[0.11]',
        disabled && 'cursor-not-allowed'
      )}
    />
  </div>
);

const CmdTile = ({
  label,
  icon,
  onClick,
}: {
  label: string;
  icon: KagemiIconName;
  onClick: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    className="flex flex-col items-center justify-center gap-2.5 rounded-[24px] bg-white/[0.05] p-5 text-white/85 transition-colors hover:bg-white/[0.1] hover:text-white active:scale-95 cursor-pointer"
  >
    <KagemiIcon name={icon} size={24} active />
    <span className="text-[13px] font-semibold">{label}</span>
  </button>
);
