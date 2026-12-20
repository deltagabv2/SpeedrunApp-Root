import { rootServer } from "@rootsdk/server-app";
import { withLock } from "./lock";

const STORAGE_KEY = "speedruncompetition:participants";
const DATES_KEY = "speedruncompetition:participant-dates";
type ParticipantMap = Record<string, string[]>;
type DateMap = Record<string, Record<string, string>>;

/** Dates d'inscription connues d'un tournoi (les inscriptions anciennes n'ont pas de date). */
export async function listJoinDates(tournamentId: string): Promise<string[]> {
  const all = (await rootServer.dataStore.appData.get<DateMap>(DATES_KEY)) ?? {};
  return Object.values(all[tournamentId] ?? {});
}

export async function listTournamentParticipants(): Promise<ParticipantMap> {
  return (await rootServer.dataStore.appData.get<ParticipantMap>(STORAGE_KEY)) ?? {};
}

export function removeTournamentParticipants(tournamentId: string): Promise<void> {
  return withLock(async () => {
    const map = await listTournamentParticipants();
    if (!(tournamentId in map)) return;
    delete map[tournamentId];
    await rootServer.dataStore.appData.set<ParticipantMap>({ key: STORAGE_KEY, value: map });
    const dates = (await rootServer.dataStore.appData.get<DateMap>(DATES_KEY)) ?? {};
    delete dates[tournamentId];
    await rootServer.dataStore.appData.set<DateMap>({ key: DATES_KEY, value: dates });
  });
}

/** Renvoie true si l'utilisateur vient d'être ajouté, false s'il participait déjà. */
export function addTournamentParticipant(tournamentId: string, userId: string): Promise<boolean> {
  return withLock(async () => {
    const map = await listTournamentParticipants();
    const ids = map[tournamentId] ?? [];
    if (ids.includes(userId)) return false;
    map[tournamentId] = [...ids, userId];
    await rootServer.dataStore.appData.set<ParticipantMap>({ key: STORAGE_KEY, value: map });
    const dates = (await rootServer.dataStore.appData.get<DateMap>(DATES_KEY)) ?? {};
    dates[tournamentId] = { ...(dates[tournamentId] ?? {}), [userId]: new Date().toISOString() };
    await rootServer.dataStore.appData.set<DateMap>({ key: DATES_KEY, value: dates });
    return true;
  });
}
