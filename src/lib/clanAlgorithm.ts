/**
 * Kagemi Unified Clan Ranking, XP & Contribution Algorithm
 */

export interface ClanLike {
  id: string;
  name: string;
  level?: number | null;
  xp?: number | null;
  member_count?: number | null;
  posts_count?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
  owner_id?: string | null;
  [key: string]: any;
}

/** Smooth XP curve required to advance from `level` to `level + 1`. */
export function getRequiredClanXP(level = 1): number {
  const lvl = Math.max(1, Math.floor(level));
  return Math.floor(500 * lvl + Math.pow(lvl - 1, 1.85) * 600);
}

/** Balanced clan score combining rank level, log-dampened XP, members, posts & freshness. */
export function computeClanScore(clan: ClanLike): number {
  const level = Math.max(1, Number(clan.level || 1));
  const xp = Math.max(0, Number(clan.xp || 0));
  const members = Math.max(1, Number(clan.member_count || 1));
  const posts = Math.max(0, Number(clan.posts_count || 0));

  const updatedMs = new Date(clan.updated_at || clan.created_at || 0).getTime();
  const ageDays = Number.isNaN(updatedMs)
    ? 30
    : Math.max(0, (Date.now() - updatedMs) / (1000 * 60 * 60 * 24));
  const activityBoost = ageDays < 7 ? 1.12 : ageDays < 30 ? 1.04 : 1.0;

  return (
    (level * 1000 + Math.log10(xp + 1) * 120 + members * 45 + posts * 18) *
    activityBoost
  );
}

/** Ranks clans descending by balanced Clan Score with creation-date tiebreaker. */
export function rankClans<T extends ClanLike>(clans: T[]): T[] {
  return [...clans].sort((a, b) => {
    const diff = computeClanScore(b) - computeClanScore(a);
    if (Math.abs(diff) > 0.01) return diff;
    return (
      new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );
  });
}

/** Computes a member's contribution CP combining stored CP + post count bonus. */
export function computeMemberContribution(storedCp?: number | null, postCount = 0): number {
  return Math.max(0, Number(storedCp || 0)) + Math.max(0, postCount) * 50;
}
