import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  const cookieStore = await cookies();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Ignored in read-only route contexts
          }
        },
      },
    }
  );

  // Authoritative server-side auth check (supports Bearer token + cookies)
  const authHeader = request.headers.get('authorization') || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const {
    data: { user },
  } = bearerToken
    ? await supabase.auth.getUser(bearerToken)
    : await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const targetId = String(body?.targetId || '').trim();
    const reason = String(body?.reason || '').trim().slice(0, 500);

    if (!targetId || reason.length < 4) {
      return NextResponse.json({ error: 'Please provide a target user and valid reason.' }, { status: 400 });
    }
    if (targetId === user.id) {
      return NextResponse.json({ error: 'You cannot report your own profile.' }, { status: 400 });
    }

    const { error } = await supabase.from('reports').insert({
      reporter_id: user.id,
      target_id: targetId,
      reason,
    });

    if (error) throw error;

    return NextResponse.json({ success: true, message: 'Report submitted' });
  } catch (error: any) {
    console.error('Report Error:', error);
    return NextResponse.json({ error: error.message || 'Failed to submit report' }, { status: 500 });
  }
}
