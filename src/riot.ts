import type { Region } from "./regions";

export type Tier =
  | "iron"
  | "bronze"
  | "silver"
  | "gold"
  | "platinum"
  | "emerald"
  | "diamond"
  | "master"
  | "grandmaster"
  | "challenger"
  | "unranked";

export type RankedQueue = "solo" | "flex";

export const QUEUE_TYPES: Record<RankedQueue, string> = {
  solo: "RANKED_SOLO_5x5",
  flex: "RANKED_FLEX_SR",
};

export function resolveRankedQueue(input: string | null): RankedQueue | null {
  if (input === null || input === "") return "solo";
  switch (input.toLowerCase().replace(/[-\s]/g, "_")) {
    case "solo":
    case "duo":
    case "soloq":
    case "solo_duo":
    case "soloduo":
    case "ranked_solo":
    case "ranked_solo_5x5":
      return "solo";
    case "flex":
    case "5s":
    case "5v5":
    case "ranked_5s":
    case "ranked_flex":
    case "ranked_flex_sr":
      return "flex";
    default:
      return null;
  }
}

export class RiotError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const PUUID_TTL = 30 * 24 * 3600;

async function riotGet<T>(url: string, apiKey: string): Promise<T> {
  const res = await fetch(url, { headers: { "X-Riot-Token": apiKey } });
  if (!res.ok) throw new RiotError(res.status, `Riot ${res.status} for ${new URL(url).pathname}`);
  return res.json() as Promise<T>;
}

async function getPuuid(name: string, tag: string, region: Region, apiKey: string): Promise<string> {
  const key = new Request(
    `https://puuid.lol-stat-badges.internal/${region.cluster}/${encodeURIComponent(name.toLowerCase())}/${encodeURIComponent(tag.toLowerCase())}`,
  );
  const cached = await caches.default.match(key);
  if (cached) return cached.text();

  const url = `https://${region.cluster}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`;
  const { puuid } = await riotGet<{ puuid?: string }>(url, apiKey);
  if (!puuid) throw new RiotError(404, "No PUUID in account response");
  await caches.default.put(key, new Response(puuid, { headers: { "Cache-Control": `max-age=${PUUID_TTL}` } }));
  return puuid;
}

const TIERS = new Set<Tier>([
  "iron",
  "bronze",
  "silver",
  "gold",
  "platinum",
  "emerald",
  "diamond",
  "master",
  "grandmaster",
  "challenger",
]);

export async function getRankedTier(
  name: string,
  tag: string,
  region: Region,
  queue: RankedQueue,
  apiKey: string,
): Promise<Tier> {
  const puuid = await getPuuid(name, tag, region, apiKey);
  const url = `https://${region.platform}.api.riotgames.com/lol/league/v4/entries/by-puuid/${encodeURIComponent(puuid)}`;
  const entries = await riotGet<{ queueType: string; tier: string }[]>(url, apiKey);
  const entry = entries.find((e) => e.queueType === QUEUE_TYPES[queue]);
  if (!entry) return "unranked";
  const tier = entry.tier.toLowerCase() as Tier;
  return TIERS.has(tier) ? tier : "unranked";
}
