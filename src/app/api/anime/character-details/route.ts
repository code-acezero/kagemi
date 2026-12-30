import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ANILIST_GRAPHQL_ENDPOINT = 'https://graphql.anilist.co';
const TMDB_API_KEY = '1cf50e6248dc270629e802686245c2c8';
const TMDB_BASE = 'https://api.themoviedb.org/3';

// Bounded SWR cache + in-flight coalescing for lightning-fast character & VA dossiers
interface DossierCacheEntry {
  data: any;
  freshUntil: number;
  staleUntil: number;
}
const MAX_DOSSIER_CACHE = 500;
const cache = new Map<string, DossierCacheEntry>();
const inFlight = new Map<string, Promise<any>>();
const FRESH_TTL_MS = 60 * 60 * 1000;
const STALE_TTL_MS = 6 * 60 * 60 * 1000;

async function fetchJikanCharacterBio(
  name: string
): Promise<{ description?: string; favorites?: number; nicknames?: string[] } | null> {
  try {
    const res = await fetch(
      `https://api.jikan.moe/v4/characters?q=${encodeURIComponent(name)}&limit=1`,
      { signal: AbortSignal.timeout(4500) }
    );
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    const ch = json?.data?.[0];
    if (!ch) return null;
    return {
      description: ch.about || undefined,
      favorites: typeof ch.favorites === 'number' ? ch.favorites : undefined,
      nicknames: Array.isArray(ch.nicknames) ? ch.nicknames : undefined,
    };
  } catch {
    return null;
  }
}

const CHARACTER_QUERY = `
query ($id: Int, $search: String) {
  Character(id: $id, search: $search) {
    id
    name {
      full
      native
      alternative
    }
    image {
      large
      medium
    }
    description(asHtml: false)
    gender
    dateOfBirth {
      year
      month
      day
    }
    age
    bloodType
    favourites
    siteUrl
    media(type: ANIME, sort: POPULARITY_DESC, perPage: 12) {
      edges {
        characterRole
        node {
          id
          title {
            english
            romaji
            native
          }
          coverImage {
            large
            medium
          }
          format
          startDate {
            year
          }
        }
      }
    }
  }
}
`;

const STAFF_QUERY = `
query ($id: Int, $search: String) {
  Staff(id: $id, search: $search) {
    id
    name {
      full
      native
      alternative
    }
    languageV2
    image {
      large
      medium
    }
    description(asHtml: false)
    gender
    dateOfBirth {
      year
      month
      day
    }
    age
    yearsActive
    homeTown
    bloodType
    favourites
    primaryOccupations
    siteUrl
    characters(sort: FAVOURITES_DESC, perPage: 12) {
      edges {
        role
        node {
          id
          name {
            full
            native
            alternative
          }
          image {
            medium
            large
          }
          description(asHtml: false)
          gender
          dateOfBirth {
            year
            month
            day
          }
          age
          bloodType
          favourites
        }
        media {
          id
          title {
            english
            romaji
            native
          }
          coverImage {
            large
            medium
          }
          format
          startDate {
            year
          }
        }
      }
    }
  }
}
`;

async function fetchAniListGql(query: string, variables: Record<string, any>) {
  try {
    const res = await fetch(ANILIST_GRAPHQL_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'User-Agent': 'Kagemi/4.0 (Anime Character Dossier)',
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(9000),
    });

    if (!res.ok) {
      return null;
    }

    const json = await res.json().catch(() => null);
    return json?.data || null;
  } catch (err) {
    return null;
  }
}

async function fetchTmdbPerson(staffId?: string | number, staffName?: string | null) {
  try {
    let personId = staffId && !isNaN(Number(staffId)) ? Number(staffId) : null;

    if (!personId && staffName) {
      const searchRes = await fetch(
        `${TMDB_BASE}/search/person?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(staffName)}`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (searchRes.ok) {
        const searchJson = await searchRes.json().catch(() => null);
        personId = searchJson?.results?.[0]?.id || null;
      }
    }

    if (!personId) return null;

    const detailRes = await fetch(
      `${TMDB_BASE}/person/${personId}?api_key=${TMDB_API_KEY}&append_to_response=combined_credits`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!detailRes.ok) return null;
    const detail = await detailRes.json().catch(() => null);
    if (!detail) return null;

    const rawCredits: any[] = detail.combined_credits?.cast || [];
    const sortedCredits = rawCredits
      .filter((c: any) => c.poster_path && (c.title || c.name))
      .sort((a: any, b: any) => (b.popularity || 0) - (a.popularity || 0))
      .slice(0, 16);

    const bday = detail.birthday;
    const bdayParts = bday ? bday.split('-').map(Number) : [];

    const staffObj = {
      id: detail.id,
      name: {
        full: detail.name || 'Cast Member',
        native: null
      },
      languageV2: detail.known_for_department || 'Acting',
      image: {
        large: detail.profile_path ? `https://image.tmdb.org/t/p/w500${detail.profile_path}` : null,
        medium: detail.profile_path ? `https://image.tmdb.org/t/p/w185${detail.profile_path}` : null
      },
      description: detail.biography || null,
      gender: detail.gender === 1 ? 'Female' : (detail.gender === 2 ? 'Male' : null),
      dateOfBirth: bdayParts.length === 3 ? {
        year: bdayParts[0],
        month: bdayParts[1],
        day: bdayParts[2]
      } : null,
      age: bdayParts[0] ? new Date().getFullYear() - bdayParts[0] : null,
      homeTown: detail.place_of_birth || null,
      favourites: detail.popularity ? Math.round(detail.popularity * 100) : null,
      primaryOccupations: [detail.known_for_department || 'Acting'],
      siteUrl: detail.imdb_id ? `https://www.imdb.com/name/${detail.imdb_id}` : null,
      isLiveAction: true,
      characters: {
        edges: sortedCredits.map((c: any) => {
          const charName = c.character || 'Cast Member';
          const titleStr = c.title || c.name || 'Title';
          const isMovie = c.media_type === 'movie';
          const posterLarge = c.poster_path ? `https://image.tmdb.org/t/p/w500${c.poster_path}` : null;
          const posterMed = c.poster_path ? `https://image.tmdb.org/t/p/w185${c.poster_path}` : null;
          const yr = (c.release_date || c.first_air_date || '').split('-')[0];

          return {
            role: charName,
            mediaType: isMovie ? 'movie' : 'drama',
            node: {
              id: c.id,
              name: { full: charName },
              image: { large: posterLarge, medium: posterMed }
            },
            media: [
              {
                id: c.id,
                title: { english: titleStr, romaji: titleStr },
                coverImage: { large: posterLarge, medium: posterMed },
                format: isMovie ? 'MOVIE' : 'TV',
                mediaType: isMovie ? 'movie' : 'drama',
                startDate: { year: yr ? parseInt(yr) : null }
              }
            ]
          };
        })
      }
    };

    return staffObj;
  } catch (err) {
    return null;
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const characterId = searchParams.get('characterId');
    const characterName = searchParams.get('characterName');
    const staffId = searchParams.get('staffId');
    const staffName = searchParams.get('staffName');
    const mediaType = searchParams.get('mediaType'); // 'anime' | 'movie' | 'drama'

    const cacheKey = `${characterId || ''}_${characterName || ''}_${staffId || ''}_${staffName || ''}_${mediaType || ''}`;
    const cached = cache.get(cacheKey);
    const now = Date.now();
    const ccHeader = 'public, s-maxage=3600, stale-while-revalidate=21600';

    if (cached && now <= cached.freshUntil) {
      return NextResponse.json(cached.data, {
        headers: { 'X-Kagemi-Cache': 'HIT', 'Cache-Control': ccHeader },
      });
    }

    const resolveDossier = async () => {
      const isLiveAction = mediaType === 'movie' || mediaType === 'drama';
      let charData: any = null;
      let staffData: any = null;

      if (!isLiveAction) {
        const charIdNum =
          characterId && !isNaN(Number(characterId)) ? Number(characterId) : undefined;
        const charVars = charIdNum
          ? { id: charIdNum }
          : characterName
            ? { search: characterName }
            : null;

        const staffIdNum = staffId && !isNaN(Number(staffId)) ? Number(staffId) : undefined;
        const staffVars = staffIdNum
          ? { id: staffIdNum }
          : staffName
            ? { search: staffName }
            : null;

        const [anilistChar, anilistStaff] = await Promise.all([
          charVars ? fetchAniListGql(CHARACTER_QUERY, charVars) : Promise.resolve(null),
          staffVars ? fetchAniListGql(STAFF_QUERY, staffVars) : Promise.resolve(null),
        ]);

        charData = anilistChar?.Character || null;
        staffData = anilistStaff?.Staff || null;

        // If AniList bio is missing/empty, enrich from Jikan/MAL
        const targetCharName = charData?.name?.full || characterName;
        if (targetCharName && (!charData?.description || !String(charData.description).trim())) {
          const jikan = await fetchJikanCharacterBio(targetCharName);
          if (jikan) {
            if (!charData) {
              charData = {
                id: characterId || targetCharName,
                name: { full: targetCharName, alternative: jikan.nicknames || [] },
                image: {},
                description: jikan.description || null,
                favourites: jikan.favorites || 0,
              };
            } else {
              if (jikan.description) charData.description = jikan.description;
              if ((!charData.favourites || charData.favourites === 0) && jikan.favorites) {
                charData.favourites = jikan.favorites;
              }
            }
          }
        }
      }

      // Fallback to TMDB for movie/drama actors or if AniList returned nothing for staff
      if (!staffData && (isLiveAction || !charData) && (staffId || staffName)) {
        const tmdbPerson = await fetchTmdbPerson(staffId || undefined, staffName || undefined);
        if (tmdbPerson) staffData = tmdbPerson;
      }

      // If character is still null but we have characterName and TMDB staff with credits
      if (!charData && characterName && staffData?.characters?.edges?.length > 0) {
        const matchingCredit =
          staffData.characters.edges.find(
            (e: any) => e.node?.name?.full?.toLowerCase() === characterName.toLowerCase()
          ) || staffData.characters.edges[0];

        if (matchingCredit) {
          const mediaNodes = matchingCredit.media || [];
          charData = {
            id: matchingCredit.node.id,
            name: { full: characterName },
            image: matchingCredit.node.image,
            description: `Character portrayed by ${staffData.name.full}.`,
            media: {
              edges: mediaNodes.map((m: any) => ({
                characterRole: matchingCredit.role,
                node: m,
              })),
            },
          };
        }
      }

      const result = { character: charData, voiceArtist: staffData };
      if (result.character || result.voiceArtist) {
        if (cache.size >= MAX_DOSSIER_CACHE) {
          const oldest = cache.keys().next().value;
          if (oldest) cache.delete(oldest);
        }
        const ts = Date.now();
        cache.set(cacheKey, {
          data: result,
          freshUntil: ts + FRESH_TTL_MS,
          staleUntil: ts + STALE_TTL_MS,
        });
      }
      return result;
    };

    if (cached && now <= cached.staleUntil) {
      if (!inFlight.has(cacheKey)) {
        const bg = resolveDossier().finally(() => inFlight.delete(cacheKey));
        inFlight.set(cacheKey, bg);
      }
      return NextResponse.json(cached.data, {
        headers: { 'X-Kagemi-Cache': 'STALE', 'Cache-Control': ccHeader },
      });
    }

    let pending = inFlight.get(cacheKey);
    if (!pending) {
      pending = resolveDossier().finally(() => inFlight.delete(cacheKey));
      inFlight.set(cacheKey, pending);
    }
    const result = await pending;

    return NextResponse.json(result, {
      headers: { 'X-Kagemi-Cache': 'MISS', 'Cache-Control': ccHeader },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Failed to retrieve character & voice artist dossier' },
      { status: 500 }
    );
  }
}

