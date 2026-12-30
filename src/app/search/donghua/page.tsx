import { redirect } from 'next/navigation';

/**
 * Unified into `/explore` so Kagemi maintains a single cross-realm search environment.
 */
export default async function DonghuaSearchRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const next = new URLSearchParams();
  next.set('realm', 'donghua');

  const q = sp.q ?? sp.keyword ?? sp.search;
  if (typeof q === 'string' && q.trim()) next.set('q', q.trim());

  const genre = sp.genre ?? sp.genres;
  if (typeof genre === 'string' && genre.trim()) next.set('genres', genre.trim());

  const sort = sp.sort;
  if (typeof sort === 'string' && sort.trim()) next.set('sort', sort.trim());

  redirect(`/explore?${next.toString()}`);
}
