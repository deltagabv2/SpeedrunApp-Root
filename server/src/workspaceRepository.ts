import { rootServer } from "@rootsdk/server-app";
import { CommunityDefaults, UserPreferences } from "@speedruncompetition/gen-shared";
import { withLock } from "./lock";

const PREFS = "speedruncompetition:preferences";
const DEFAULTS = "speedruncompetition:community-defaults";
type PreferenceMap = Record<string, UserPreferences>;

async function allPreferences(): Promise<PreferenceMap> {
  return (await rootServer.dataStore.appData.get<PreferenceMap>(PREFS)) ?? {};
}

export async function getPreferences(userId: string): Promise<UserPreferences> {
  return (await allPreferences())[userId] ?? { categoryIds: [], categoryNotifications: false };
}

export function savePreferences(userId: string, preferences: UserPreferences): Promise<void> {
  return withLock(async () => {
    const all = await allPreferences();
    all[userId] = preferences;
    await rootServer.dataStore.appData.set<PreferenceMap>({ key: PREFS, value: all });
  });
}

export async function categorySubscribers(categoryId: string): Promise<string[]> {
  if (!categoryId) return [];
  return Object.entries(await allPreferences())
    .filter(([, p]) => p.categoryNotifications && p.categoryIds.includes(categoryId))
    .map(([id]) => id);
}

export async function getDefaults(): Promise<CommunityDefaults> {
  return (await rootServer.dataStore.appData.get<CommunityDefaults>(DEFAULTS)) ?? { rules: "", description: "" };
}

export function saveDefaults(defaults: CommunityDefaults): Promise<void> {
  return withLock(() => rootServer.dataStore.appData.set<CommunityDefaults>({ key: DEFAULTS, value: defaults }).then(() => undefined));
}
