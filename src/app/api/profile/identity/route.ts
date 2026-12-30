import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  getUsernameCooldownStatus,
  normalizeUsername,
  validateDisplayName,
  validateUsername,
} from '@/lib/identity';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

function getClients(token?: string) {
  const admin = serviceKey
    ? createClient(supabaseUrl, serviceKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      })
    : null;

  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
  });

  return { admin, userClient };
}

function getBearerToken(req: NextRequest): string | null {
  const auth = req.headers.get('authorization') || req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return null;
  return auth.slice(7).trim() || null;
}

function pickAuthoritativeChangedAt(profileRow: any, authUser: any): string | null {
  const candidates = [
    profileRow?.username_changed_at,
    authUser?.app_metadata?.username_changed_at,
    authUser?.user_metadata?.username_changed_at,
  ].filter(Boolean) as string[];

  if (candidates.length === 0) return null;

  // Always pick the MOST RECENT timestamp so no client can roll it back.
  let latest = candidates[0];
  let latestTime = new Date(latest).getTime();
  for (const c of candidates.slice(1)) {
    const t = new Date(c).getTime();
    if (!Number.isNaN(t) && (Number.isNaN(latestTime) || t > latestTime)) {
      latest = c;
      latestTime = t;
    }
  }
  return Number.isNaN(latestTime) ? null : latest;
}

export async function GET(req: NextRequest) {
  try {
    const token = getBearerToken(req);
    if (!token || !supabaseUrl || !anonKey) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { admin, userClient } = getClients(token);
    const { data: userData, error: userErr } = await userClient.auth.getUser(token);
    if (userErr || !userData?.user) {
      return NextResponse.json({ error: 'Invalid session' }, { status: 401 });
    }

    const db = admin || userClient;
    const { data: profileRow } = await db
      .from('profiles')
      .select('id, username, full_name, username_changed_at')
      .eq('id', userData.user.id)
      .maybeSingle();

    const changedAt = pickAuthoritativeChangedAt(profileRow, userData.user);
    const cooldown = getUsernameCooldownStatus(changedAt);

    return NextResponse.json({
      username: profileRow?.username || '',
      full_name: profileRow?.full_name || '',
      username_changed_at: changedAt,
      cooldown,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load identity status' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = getBearerToken(req);
    if (!token || !supabaseUrl || !anonKey) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const { admin, userClient } = getClients(token);

    const { data: userData, error: userErr } = await userClient.auth.getUser(token);
    if (userErr || !userData?.user) {
      return NextResponse.json({ error: 'Invalid session' }, { status: 401 });
    }

    const userId = userData.user.id;
    const db = admin || userClient;

    // Fetch current profile (gracefully handle if migration columns aren't added yet)
    let profileRow: any = null;
    const withCol = await db
      .from('profiles')
      .select('id, username, full_name, username_changed_at')
      .eq('id', userId)
      .maybeSingle();

    if (withCol.error) {
      const basic = await db
        .from('profiles')
        .select('id, username, full_name')
        .eq('id', userId)
        .maybeSingle();
      profileRow = basic.data;
    } else {
      profileRow = withCol.data;
    }

    const currentUsername = normalizeUsername(profileRow?.username);
    const updates: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    // 1. Validate Display Name (`full_name`) — ALWAYS editable anytime
    if (typeof body.full_name === 'string') {
      const nameCheck = validateDisplayName(body.full_name);
      if (!nameCheck.ok) {
        return NextResponse.json({ error: nameCheck.error }, { status: 400 });
      }
      updates.full_name = nameCheck.value;
    }

    // 2. Validate optional profile fields passed along with Save
    if (typeof body.bio === 'string') updates.bio = body.bio.slice(0, 500);
    if (typeof body.gender === 'string') updates.gender = body.gender;
    if (typeof body.website === 'string') updates.website = body.website;
    if (typeof body.avatar_url === 'string') updates.avatar_url = body.avatar_url;

    // 3. Validate Username — strictly ONCE every 6 calendar months
    let usernameChanged = false;
    let newChangedAt: string | null = pickAuthoritativeChangedAt(profileRow, userData.user);

    if (typeof body.username === 'string') {
      const incomingNorm = normalizeUsername(body.username);
      if (incomingNorm !== currentUsername) {
        const uCheck = validateUsername(incomingNorm, currentUsername);
        if (!uCheck.ok) {
          return NextResponse.json({ error: uCheck.error }, { status: 400 });
        }

        // Enforce 6-month lock only when user already has a username
        if (currentUsername) {
          const cooldown = getUsernameCooldownStatus(newChangedAt);
          if (!cooldown.canChange) {
            return NextResponse.json(
              {
                error: `Username can only be changed once every 6 months. ${cooldown.label}.`,
                cooldown,
              },
              { status: 429 }
            );
          }
        }

        // Case-insensitive uniqueness check
        const { data: existing } = await db
          .from('profiles')
          .select('id')
          .ilike('username', uCheck.value)
          .neq('id', userId)
          .limit(1);

        if (existing && existing.length > 0) {
          return NextResponse.json(
            { error: `@${uCheck.value} is already taken.` },
            { status: 409 }
          );
        }

        const nowIso = new Date().toISOString();
        updates.username = uCheck.value;
        updates.username_changed_at = nowIso;
        newChangedAt = nowIso;
        usernameChanged = true;
      }
    }

    // Attempt update (if `username_changed_at` column isn't migrated yet, retry without it
    // while still persisting the lock in auth metadata via admin client).
    let { data: updated, error: updateErr } = await db
      .from('profiles')
      .update(updates)
      .eq('id', userId)
      .select('*')
      .maybeSingle();

    if (updateErr && /username_changed_at|display_name_updated_at/i.test(updateErr.message || '')) {
      const fallbackUpdates = { ...updates };
      delete fallbackUpdates.username_changed_at;
      delete fallbackUpdates.display_name_updated_at;
      const retry = await db
        .from('profiles')
        .update(fallbackUpdates)
        .eq('id', userId)
        .select('*')
        .maybeSingle();
      updated = retry.data;
      updateErr = retry.error;
    }

    if (updateErr) {
      const isCooldownErr = /6 months/i.test(updateErr.message || '');
      return NextResponse.json(
        { error: updateErr.message || 'Failed to update profile' },
        { status: isCooldownErr ? 429 : 400 }
      );
    }

    // Persist tamper-proof cooldown timestamp in auth metadata when username changes
    if (usernameChanged && newChangedAt) {
      if (admin) {
        await admin.auth.admin.updateUserById(userId, {
          app_metadata: {
            ...(userData.user.app_metadata || {}),
            username_changed_at: newChangedAt,
          },
          user_metadata: {
            ...(userData.user.user_metadata || {}),
            username_changed_at: newChangedAt,
            username: updates.username,
            full_name: updates.full_name ?? profileRow?.full_name,
          },
        });
      }
    } else if (typeof updates.full_name === 'string' && admin) {
      await admin.auth.admin.updateUserById(userId, {
        user_metadata: {
          ...(userData.user.user_metadata || {}),
          full_name: updates.full_name,
        },
      });
    }

    const cooldown = getUsernameCooldownStatus(newChangedAt);

    return NextResponse.json({
      ok: true,
      profile: {
        ...(updated || profileRow),
        username_changed_at: newChangedAt,
      },
      usernameChanged,
      cooldown,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Unexpected error updating identity' },
      { status: 500 }
    );
  }
}
