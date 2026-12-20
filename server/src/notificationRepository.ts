import { rootServer } from "@rootsdk/server-app";
import { AppNotification, FeedbackEntry } from "@speedruncompetition/gen-shared";
import { withLock } from "./lock";

const STORAGE_KEY = "speedruncompetition:notifications";
const MAX_PER_USER = 50;
type NotificationMap = Record<string, AppNotification[]>;

async function readAll(): Promise<NotificationMap> {
  return (await rootServer.dataStore.appData.get<NotificationMap>(STORAGE_KEY)) ?? {};
}

export async function listNotifications(userId: string): Promise<AppNotification[]> {
  return (await readAll())[userId] ?? [];
}

/** Ajoute une notification à chaque destinataire (sans doublon), les plus récentes en premier. */
export function notifyUsers(
  userIds: string[],
  content: { kind: string; title: string; body: string; tournamentId: string },
): Promise<void> {
  const recipients = [...new Set(userIds.filter(Boolean))];
  if (!recipients.length) return Promise.resolve();
  return withLock(async () => {
    const all = await readAll();
    const createdAt = new Date().toISOString();
    for (const userId of recipients) {
      const entry: AppNotification = { id: crypto.randomUUID(), ...content, createdAt, read: false };
      const combined = [entry, ...(all[userId] ?? [])];
      const suggestions = combined.filter((item) => item.kind === "category_suggestion");
      const others = combined.filter((item) => item.kind !== "category_suggestion").slice(0, MAX_PER_USER);
      all[userId] = [...suggestions, ...others].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    await rootServer.dataStore.appData.set<NotificationMap>({ key: STORAGE_KEY, value: all });
  });
}

export function markNotificationsRead(userId: string, ids: string[], all: boolean): Promise<void> {
  return withLock(async () => {
    const map = await readAll();
    const mine = map[userId];
    if (!mine?.length) return;
    let changed = false;
    for (const item of mine) {
      if (!item.read && (all || ids.includes(item.id))) {
        item.read = true;
        changed = true;
      }
    }
    if (changed) await rootServer.dataStore.appData.set<NotificationMap>({ key: STORAGE_KEY, value: map });
  });
}

/** Place les anciennes propositions publiques dans les boîtes des administrateurs. */
export function importPreviousSuggestions(userIds: string[]): Promise<void> {
  const recipients = [...new Set(userIds.filter(Boolean))];
  if (!recipients.length) return Promise.resolve();
  return withLock(async () => {
    const marker = "speedruncompetition:suggestions-inbox-imported";
    if (await rootServer.dataStore.appData.get<{ done: boolean }>(marker)) return;
    const previous = (await rootServer.dataStore.appData.get<FeedbackEntry[]>("speedruncompetition:community-feedback")) ?? [];
    const suggestions = previous.filter((entry) => entry.kind === "category");
    if (suggestions.length) {
      const all = await readAll();
      for (const userId of recipients) {
        const inbox = all[userId] ?? [];
        for (const entry of suggestions) {
          const id = `suggestion:${entry.id}`;
          if (inbox.some((item) => item.id === id)) continue;
          inbox.push({
            id, kind: "category_suggestion", title: "Nouvelle suggestion de catégorie",
            body: `${entry.authorName || "Membre"} · ${entry.game} · ${entry.category}\n${entry.text}`,
            tournamentId: "", createdAt: entry.createdAt, read: false,
          });
        }
        all[userId] = inbox.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      }
      await rootServer.dataStore.appData.set<NotificationMap>({ key: STORAGE_KEY, value: all });
    }
    await rootServer.dataStore.appData.set<{ done: boolean }>({ key: marker, value: { done: true } });
  });
}
