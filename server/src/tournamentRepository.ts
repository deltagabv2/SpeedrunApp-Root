
import { rootServer } from "@rootsdk/server-app";
import { Tournament } from "@speedruncompetition/gen-shared";
import { withLock } from "./lock";

const STORAGE_KEY = "speedruncompetition:tournaments";

export async function listTournaments(): Promise<Tournament[]> {
  const tournaments =
    await rootServer.dataStore.appData.get<Tournament[]>(STORAGE_KEY);

  return tournaments ?? [];
}

export function createTournament(tournament: Tournament): Promise<void> {
  return withLock(async () => {
    const tournaments = await listTournaments();
    tournaments.unshift(tournament);
    await rootServer.dataStore.appData.set<Tournament[]>({
      key: STORAGE_KEY,
      value: tournaments,
    });
  });
}

/** Ajoute 1 au nombre de participants sans écraser les autres champs du tournoi. */
export function incrementEntrants(id: string): Promise<void> {
  return withLock(async () => {
    const tournaments = await listTournaments();
    const tournament = tournaments.find((item) => item.id === id);
    if (!tournament) return;
    tournament.entrants = (tournament.entrants ?? 0) + 1;
    await rootServer.dataStore.appData.set<Tournament[]>({
      key: STORAGE_KEY,
      value: tournaments,
    });
  });
}

export function updateTournament(
  updatedTournament: Tournament,
): Promise<Tournament | null> {
  return withLock(async () => {
    const tournaments = await listTournaments();
    const index = tournaments.findIndex(
      (tournament) => tournament.id === updatedTournament.id,
    );
    if (index === -1) return null;

    // On garde le compteur de participants actuel : il peut avoir changé depuis la lecture.
    tournaments[index] = {
      ...updatedTournament,
      entrants: tournaments[index].entrants,
    };

    await rootServer.dataStore.appData.set<Tournament[]>({
      key: STORAGE_KEY,
      value: tournaments,
    });
    return tournaments[index];
  });
}

export function deleteTournament(id: string): Promise<boolean> {
  return withLock(async () => {
    const tournaments = await listTournaments();
    const remaining = tournaments.filter((tournament) => tournament.id !== id);
    if (remaining.length === tournaments.length) return false;
    await rootServer.dataStore.appData.set<Tournament[]>({
      key: STORAGE_KEY,
      value: remaining,
    });
    return true;
  });
}
