/**
 * Minigame auto-discovery. NO SHARED REGISTRY TO EDIT: adding src/minigames/<id>/ with meta.ts,
 * index.ts (default export from defineMinigame) and bots.ts is enough.
 *  - meta.ts files are loaded eagerly (tiny; door signs need them at boot);
 *  - index.ts is lazy-loaded (its own chunk) when the minigame is entered;
 *  - bots.ts is lazy-loaded only for the `&autoplay=` harness flag and tests.
 */
import type { MinigameId } from '../sim/ids';
import { isMinigameId } from '../sim/ids';
import type { Bot, MinigameMeta } from '../sim/minigame';
import type { MinigameDef } from '../view/minigame-view';

const metaMods = import.meta.glob<{ meta: MinigameMeta }>('./*/meta.ts', { eager: true });
const indexMods = import.meta.glob<{ default: MinigameDef }>('./*/index.ts');
const botMods = import.meta.glob<{ bots: Record<string, Bot<unknown, unknown>> }>('./*/bots.ts');

const folderOf = (path: string): string => path.split('/')[1] ?? '';

/** Metadata of every built minigame, by id. */
export const METAS: ReadonlyMap<MinigameId, MinigameMeta> = new Map(
  Object.entries(metaMods)
    .filter(([p, m]) => isMinigameId(folderOf(p)) && m.meta?.id === folderOf(p))
    .map(([, m]) => [m.meta.id, m.meta] as const),
);

/** True when the folder exists with meta.ts and index.ts (otherwise the door says "Opening soon"). */
export function isBuilt(id: MinigameId): boolean {
  return METAS.has(id) && `./${id}/index.ts` in indexMods;
}

export async function loadMinigame(id: MinigameId): Promise<MinigameDef> {
  const load = indexMods[`./${id}/index.ts`];
  if (!load) throw new Error(`minigame ${id} is not built`);
  return (await load()).default;
}

export async function loadBots(id: MinigameId): Promise<Record<string, Bot<unknown, unknown>> | null> {
  const load = botMods[`./${id}/bots.ts`];
  return load ? (await load()).bots : null;
}
