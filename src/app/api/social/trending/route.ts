import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { rankTrendingPosts, stripPostMetadata } from '@/lib/socialAlgorithm';

export const dynamic = 'force-dynamic';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export async function GET(req: NextRequest) {
  try {
    const limitParam = Number(req.nextUrl.searchParams.get('limit') || '10');
    const limit = Math.min(20, Math.max(1, Number.isFinite(limitParam) ? limitParam : 10));

    if (!supabaseUrl || (!anonKey && !serviceKey)) {
      return NextResponse.json({ posts: [] });
    }

    const db = createClient(supabaseUrl, serviceKey || anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Pull recent candidate pool with safe profile columns (+ full_name fallback)
    let rawPosts: any[] | null = null;
    const firstQuery = await db
      .from('social_posts')
      .select('id, user_id, clan_id, content, images, created_at, user:profiles(id, username, full_name, avatar_url, role, level, admin_title, title, frame_id)')
      .order('created_at', { ascending: false })
      .limit(45);

    if (firstQuery.error) {
      const retry = await db
        .from('social_posts')
        .select('id, user_id, clan_id, content, images, created_at, user:profiles(id, username, avatar_url, role, level, admin_title, title, frame_id)')
        .order('created_at', { ascending: false })
        .limit(45);
      rawPosts = retry.data;
    } else {
      rawPosts = firstQuery.data;
    }

    if (!rawPosts || rawPosts.length === 0) {
      return NextResponse.json({ posts: [] });
    }

    // Batch aggregate likes and comments counts cleanly
    const postIds = rawPosts.map((p: any) => p.id);
    const [{ data: likesRows }, { data: commentsRows }] = await Promise.all([
      db.from('social_likes').select('post_id').in('post_id', postIds),
      db.from('social_comments').select('post_id').in('post_id', postIds),
    ]);

    const likeCounts = new Map<string, number>();
    const commentCounts = new Map<string, number>();
    (likesRows || []).forEach((r: any) => {
      likeCounts.set(r.post_id, (likeCounts.get(r.post_id) || 0) + 1);
    });
    (commentsRows || []).forEach((r: any) => {
      commentCounts.set(r.post_id, (commentCounts.get(r.post_id) || 0) + 1);
    });

    const enriched = rawPosts.map((p: any) => ({
      ...p,
      clean_content: stripPostMetadata(p.content),
      image_url: Array.isArray(p.images) && p.images.length > 0 ? p.images[0] : null,
      likes_count: likeCounts.get(p.id) || 0,
      comments_count: commentCounts.get(p.id) || 0,
    }));

    const trending = rankTrendingPosts(enriched, limit);

    return NextResponse.json({
      posts: trending,
      algorithm: 'kagemi-edgerank-v2',
    });
  } catch (err: any) {
    return NextResponse.json(
      { posts: [], error: err?.message || 'Failed to compute trending posts' },
      { status: 500 }
    );
  }
}
