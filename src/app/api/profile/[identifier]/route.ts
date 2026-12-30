import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import {
  isUuid,
  sanitizePublicProfile,
  computeLibraryStats,
  computeLevelProgress,
  computeProfileReputation,
} from '@/lib/profileAlgorithm';

export const runtime = 'nodejs';

/**
 * Single fast parallel BFF endpoint for both Own & Public Profiles.
 * Eliminates client-side query waterfalls and enforces privacy_mode server-side.
 */
export async function GET(
  _req: Request,
  context: { params: Promise<{ identifier: string }> }
) {
  try {
    const { identifier } = await context.params;
    const raw = decodeURIComponent(identifier || '').trim().replace(/^@+/, '');
    if (!raw) {
      return NextResponse.json({ error: 'Profile identifier is required' }, { status: 400 });
    }

    const cookieStore = await cookies();
    const authClient = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll() {},
        },
      }
    );

    const authHeader = _req.headers.get('authorization') || '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    const { data: { user: viewer } } = bearerToken
      ? await authClient.auth.getUser(bearerToken)
      : await authClient.auth.getUser();

    const db = process.env.SUPABASE_SERVICE_ROLE_KEY
      ? createClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL!,
          process.env.SUPABASE_SERVICE_ROLE_KEY,
          { auth: { persistSession: false, autoRefreshToken: false } }
        )
      : authClient;

    // Resolve profile by UUID or case-insensitive username
    const baseQuery = db.from('v_public_profiles').select('*');
    const { data: found, error: profileErr } = isUuid(raw)
      ? await baseQuery.eq('id', raw).maybeSingle()
      : await baseQuery.ilike('username', raw).maybeSingle();

    if (profileErr || !found) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
    }

    const isOwner = Boolean(viewer && viewer.id === found.id);
    const isPrivateForViewer = Boolean(found.privacy_mode && !isOwner);

    // Include purchased_frames for everyone (safe public gallery showcase); keep coins/history strictly owner-only
    let profilePayload: any = found;
    if (isOwner) {
      const { data: ownerFull } = await db
        .from('profiles')
        .select('coins, purchased_frames, pfp_history, banner_history')
        .eq('id', found.id)
        .maybeSingle();
      if (ownerFull) {
        profilePayload = { ...found, ...ownerFull };
      }
    } else if (!isPrivateForViewer) {
      const { data: publicVault } = await db
        .from('profiles')
        .select('purchased_frames')
        .eq('id', found.id)
        .maybeSingle();
      if (publicVault) {
        profilePayload = { ...found, purchased_frames: publicVault.purchased_frames || [] };
      }
    }

    // Parallel fan-out (zero waterfall!)
    const [postsRes, clansRes, libraryRes, followRes, socialLinksRes, ecosystemStatsRes, activityRes] = await Promise.all([
      isPrivateForViewer
        ? Promise.resolve({ data: [] })
        : db
            .from('social_posts')
            .select(
              'id, user_id, content, images, tags, anime_id, created_at, clan_id, updated_at, is_pinned, likes_count, comments_count'
            )
            .eq('user_id', found.id)
            .order('is_pinned', { ascending: false })
            .order('created_at', { ascending: false })
            .limit(24),

      db
        .from('clan_members')
        .select('role, contribution_cp, clan:clans(id, name, description, avatar_url, banner_url, level, member_count, privacy)')
        .eq('user_id', found.id)
        .limit(12),

      isPrivateForViewer
        ? Promise.resolve({ data: [] })
        : db
            .from('watchlist')
            .select('id, anime_id, anime_title, anime_image, media_type, status, last_episode_number, chapters_read, score, updated_at')
            .eq('user_id', found.id)
            .order('updated_at', { ascending: false })
            .limit(48),

      viewer && !isOwner
        ? db
            .from('follows')
            .select('follower_id')
            .eq('follower_id', viewer.id)
            .eq('following_id', found.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),

      db
        .from('user_social_links')
        .select('id, platform, value, sort_order')
        .eq('user_id', found.id)
        .order('sort_order', { ascending: true }),

      db
        .from('v_user_ecosystem_stats')
        .select('*')
        .eq('user_id', found.id)
        .maybeSingle(),

      isPrivateForViewer
        ? Promise.resolve({ data: [] })
        : db
            .from('v_user_activity_feed')
            .select('activity_id, activity_type, title, thumbnail, activity_at')
            .eq('user_id', found.id)
            .order('activity_at', { ascending: false })
            .limit(10),
    ]);

    const posts = postsRes.data || [];
    const clans = (clansRes.data || [])
      .map((row: any) =>
        row?.clan ? { ...row.clan, member_role: row.role, contribution_cp: row.contribution_cp || 0 } : null
      )
      .filter(Boolean);
    const library = libraryRes.data || [];

    return NextResponse.json(
      {
        profile: sanitizePublicProfile(profilePayload, isOwner),
        isOwner,
        isPrivate: isPrivateForViewer,
        isFollowing: Boolean(followRes.data),
        posts,
        clans,
        library,
        socialLinks: socialLinksRes.data || [],
        ecosystemStats: ecosystemStatsRes.data || null,
        activity: activityRes.data || [],
        libraryStats: computeLibraryStats(library),
        progress: computeLevelProgress(found.level, found.xp),
        reputation: computeProfileReputation(found),
      },
      {
        headers: {
          'Cache-Control': isOwner ? 'no-store' : 'public, s-maxage=15, stale-while-revalidate=45',
        },
      }
    );
  } catch (err: any) {
    console.error('[GET /api/profile/[identifier]]', err?.message || err);
    return NextResponse.json({ error: 'Failed to load profile' }, { status: 500 });
  }
}
