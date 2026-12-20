import { rootServer } from "@rootsdk/server-app";
import { RunSubmission } from "@speedruncompetition/gen-shared";
import { withLock } from "./lock";

const STORAGE_KEY = "speedruncompetition:runs";

export async function listRuns(): Promise<RunSubmission[]> {
  return (await rootServer.dataStore.appData.get<RunSubmission[]>(STORAGE_KEY)) ?? [];
}

export function saveRun(submission: RunSubmission): Promise<void> {
  return withLock(async () => {
    const submissions = await listRuns();
    submissions.unshift(submission);
    await rootServer.dataStore.appData.set<RunSubmission[]>({
      key: STORAGE_KEY,
      value: submissions,
    });
  });
}

/** Supprime toutes les runs d'un tournoi (appelé à la suppression du tournoi). */
export function deleteRunsOfTournament(tournamentId: string): Promise<void> {
  return withLock(async () => {
    const submissions = await listRuns();
    const remaining = submissions.filter((item) => item.tournamentId !== tournamentId);
    if (remaining.length === submissions.length) return;
    await rootServer.dataStore.appData.set<RunSubmission[]>({
      key: STORAGE_KEY,
      value: remaining,
    });
  });
}

export function updateRun(updated: RunSubmission): Promise<RunSubmission | null> {
  return withLock(async () => {
    const submissions = await listRuns();
    const index = submissions.findIndex((item) => item.id === updated.id);
    if (index < 0) return null;
    submissions[index] = updated;
    await rootServer.dataStore.appData.set<RunSubmission[]>({
      key: STORAGE_KEY,
      value: submissions,
    });
    return updated;
  });
}
