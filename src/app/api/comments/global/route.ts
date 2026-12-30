import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function getClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !key) {
    return null;
  }
  return createClient(supabaseUrl, key);
}

export interface GlobalCommentItem {
  id: string;
  content: string;
  created_at: string;
  episode_id: string;
  source_type: 'media' | 'social';
  is_spoiler: boolean;
  user_name: string;
  user_avatar: string;
  user_role: string;
  user_frame?: string | null;
  user_level?: number;
  is_traveler: boolean;
  profile?: any;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '18', 10), 1), 50);

    const client = getClient();
    if (!client) {
      return NextResponse.json({ ok: true, comments: [] });
    }

    const [mediaRes, socialRes] = await Promise.all([
      client
        .from('comments')
        .select(`
          id,
          content,
          created_at,
          episode_id,
          is_spoiler,
          profiles (
            id,
            username,
            avatar_url,
            frame_id,
            level,
            full_name,
            role,
            admin_title
          )
        `)
        .order('created_at', { ascending: false })
        .limit(limit),
      client
        .from('social_comments')
        .select(`
          id,
          content,
          created_at,
          post_id,
          profiles!social_comments_user_id_fkey_profiles (
            id,
            username,
            avatar_url,
            frame_id,
            level,
            full_name,
            role,
            admin_title
          )
        `)
        .order('created_at', { ascending: false })
        .limit(limit),
    ]);

    if (mediaRes.error && socialRes.error) {
      console.warn('[GlobalComments API] Error fetching comments:', mediaRes.error.message);
      return NextResponse.json({ ok: false, error: mediaRes.error.message, comments: [] });
    }

    const mapRow = (c: any, sourceType: 'media' | 'social'): GlobalCommentItem => {
      let rawContent = c.content || '';
      let travelerMeta: { name?: string; avatar?: string } | null = null;

      const match = rawContent.match(/<!--traveller:(\{.*?\})-->/);
      if (match) {
        try {
          travelerMeta = JSON.parse(match[1]);
        } catch {}
        rawContent = rawContent.replace(/<!--traveller:\{.*?\}-->/, '').trim();
      }

      const profile = c.profiles;
      const isTraveler = !!travelerMeta || !profile;
      const userName = travelerMeta?.name || profile?.full_name || profile?.username || 'Shadow Operative';
      const userAvatar = travelerMeta?.avatar || profile?.avatar_url || '/images/default-avatar.png';
      const userRole = profile?.admin_title || profile?.role || (isTraveler ? 'Traveler' : 'Operative');
      const userFrame = profile?.frame_id || null;
      const userLevel = profile?.level || 1;

      return {
        id: c.id,
        content: rawContent,
        created_at: c.created_at,
        episode_id: sourceType === 'social' ? `social:${c.post_id}` : (c.episode_id || ''),
        source_type: sourceType,
        is_spoiler: !!c.is_spoiler,
        user_name: userName,
        user_avatar: userAvatar,
        user_role: userRole,
        user_frame: userFrame,
        user_level: userLevel,
        is_traveler: isTraveler,
        profile: profile ? {
          id: profile.id,
          username: userName,
          full_name: profile.full_name,
          avatar_url: userAvatar,
          frame_id: userFrame,
          level: userLevel,
          role: profile.role,
          admin_title: profile.admin_title,
        } : null,
      };
    };

    const normalized: GlobalCommentItem[] = [
      ...(mediaRes.data || []).map((c: any) => mapRow(c, 'media')),
      ...(socialRes.data || []).map((c: any) => mapRow(c, 'social')),
    ]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, limit);

    return NextResponse.json({ ok: true, comments: normalized });
  } catch (err: any) {
    console.error('[GlobalComments API] Unexpected failure:', err);
    return NextResponse.json({ ok: false, error: err.message, comments: [] }, { status: 500 });
  }
}
