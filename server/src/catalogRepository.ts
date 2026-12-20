
import { Game, GameCategory } from "@speedruncompetition/gen-shared";
import { rootServer } from "@rootsdk/server-app";
import { withLock } from "./lock";

const games: Game[] = [
  {
    id: "minecraft",
    name: "Minecraft",
    description: "Minecraft Java Edition",
    approved: true,
    categories: [
      {
        id: "minecraft-any-percent-glitchless",
        gameId: "minecraft",
        name: "Any% Glitchless",
        description: "Terminer le jeu sans glitches",
        approved: true,
      },
      {
        id: "minecraft-set-seed",
        gameId: "minecraft",
        name: "Set Seed",
        description: "Speedrun avec une graine prédéfinie",
        approved: true,
      },
    ],
  },
  {
    id: "celeste",
    name: "Celeste",
    description: "Plateforme et précision",
    approved: true,
    categories: [
      {
        id: "celeste-any-percent",
        gameId: "celeste",
        name: "Any%",
        description: "Terminer le jeu le plus rapidement possible",
        approved: true,
      },
      {
        id: "celeste-100-percent",
        gameId: "celeste",
        name: "100%",
        description: "Complétion à 100 %",
        approved: true,
      },
    ],
  },
  {
    id: "hollow-knight",
    name: "Hollow Knight",
    description: "Aventure et exploration",
    approved: true,
    categories: [
      {
        id: "hollow-knight-any-percent",
        gameId: "hollow-knight",
        name: "Any%",
        description: "Terminer le jeu le plus rapidement possible",
        approved: true,
      },
      {
        id: "hollow-knight-all-bosses",
        gameId: "hollow-knight",
        name: "All Bosses",
        description: "Vaincre tous les boss requis",
        approved: true,
      },
    ],
  },
];

const STORAGE_KEY = "speedruncompetition:custom-catalog";
type CustomCatalog = { games: Game[]; categories: GameCategory[] };
const normalized = (name: string) => name.trim().toLocaleLowerCase();

async function readCustom(): Promise<CustomCatalog> {
  return (await rootServer.dataStore.appData.get<CustomCatalog>(STORAGE_KEY)) ?? { games: [], categories: [] };
}

function mergedCatalog(custom: CustomCatalog): Game[] {
  return [...games, ...custom.games].filter((game) => game.approved).map((game) => ({
    ...game,
    categories: [...game.categories, ...custom.categories.filter((c) => c.gameId === game.id)]
      .filter((category) => category.approved),
  }));
}

export async function listGames(search = ""): Promise<Game[]> {
  const query = normalized(search);
  return mergedCatalog(await readCustom()).filter((game) => normalized(game.name).includes(query));
}

export async function listCategories(gameId: string, search = ""): Promise<GameCategory[]> {
  const query = normalized(search);
  return (await listGames()).find((game) => game.id === gameId)?.categories
    .filter((category) => normalized(category.name).includes(query)) ?? [];
}

export async function findApprovedCategory(gameId: string, categoryId: string): Promise<GameCategory | undefined> {
  return (await listCategories(gameId)).find((category) => category.id === categoryId);
}

function validateText(name: string, description: string) {
  if (!name || name.length > 100 || description.length > 1000) {
    throw new Error("Nom obligatoire (100 caractères maximum), description limitée à 1 000 caractères.");
  }
}

export function createGame(rawName: string, rawDescription: string): Promise<Game> {
  return withLock(async () => {
    const name = rawName.trim(), description = rawDescription.trim();
    validateText(name, description);
    const custom = await readCustom();
    if (mergedCatalog(custom).some((game) => normalized(game.name) === normalized(name))) {
      throw new Error("Ce jeu existe déjà.");
    }
    const game: Game = { id: crypto.randomUUID(), name, description, categories: [], approved: true };
    custom.games.push(game);
    await rootServer.dataStore.appData.set<CustomCatalog>({ key: STORAGE_KEY, value: custom });
    return game;
  });
}

export function createCategory(gameId: string, rawName: string, rawDescription: string): Promise<GameCategory> {
  return withLock(async () => {
    const name = rawName.trim(), description = rawDescription.trim();
    validateText(name, description);
    const custom = await readCustom();
    const game = mergedCatalog(custom).find((item) => item.id === gameId);
    if (!game) throw new Error("Jeu introuvable.");
    if (game.categories.some((category) => normalized(category.name) === normalized(name))) {
      throw new Error("Cette catégorie existe déjà pour ce jeu.");
    }
    const category: GameCategory = { id: crypto.randomUUID(), gameId, name, description, approved: true };
    custom.categories.push(category);
    await rootServer.dataStore.appData.set<CustomCatalog>({ key: STORAGE_KEY, value: custom });
    return category;
  });
}
