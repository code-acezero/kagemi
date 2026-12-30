import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { rankClans } from '@/lib/clanAlgorithm';

export const dynamic = 'force-dynamic';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export async function GET(req: NextRequest) {
  try {
    const q = (req.nextUrl.searchParams.get('q') || '').trim().toLowerCase();
    const userId = (req.nextUrl.searchParams.get('userId') || '').trim();

    if (!supabaseUrl || (!anonKey && !serviceKey)) {
      return NextResponse.json({ clans: [], memberClanIds: [] });
    }

    const db = createClient(supabaseUrl, serviceKey || anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data, error } = await db
      .from('clans')
      .select('*, owner:profiles!clans_owner_id_fkey(id, username, full_name, avatar_url, level)')
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      return NextResponse.json({ clans: [], memberClanIds: [], error: error.message }, { status: 500 });
    }

    const ranked = rankClans(data || []);
    const filtered = q
      ? ranked.filter(
          (c: any) =>
            String(c.name || '').toLowerCase().includes(q) ||
            String(c.description || '').toLowerCase().includes(q)
        )
      : ranked;

    let memberClanIds: string[] = [];
    if (userId) {
      const { data: mems } = await db
        .from('clan_members')
        .select('clan_id')
        .eq('user_id', userId);
      const ownedIds = ranked
        .filter((c: any) => c.owner_id === userId)
        .map((c: any) => c.id);
      memberClanIds = Array.from(
        new Set([...(mems || []).map((m: any) => m.clan_id), ...ownedIds])
      );
    }

    return NextResponse.json({
      clans: filtered,
      memberClanIds,
      algorithm: 'kagemi-clan-rank-v2',
    });
  } catch (err: any) {
    return NextResponse.json(
      { clans: [], memberClanIds: [], error: err?.message || 'Failed to load clans' },
      { status: 500 }
    );
  }
}
