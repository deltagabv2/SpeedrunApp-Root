import { rootServer } from "@rootsdk/server-app";
import { listTournaments } from "./tournamentRepository";
import { listTournamentParticipants } from "./participantRepository";
import { notifyUsers } from "./notificationRepository";
import { computeStatus } from "./tournamentStatus";

const STORAGE_KEY = "speedruncompetition:start-notified";
let running = false;

/**
 * Prévient les inscrits dès qu'un tournoi démarre (date atteinte ou « Démarrer maintenant »).
 * Un tournoi n'est notifié qu'une fois ; les tournois déjà terminés sont simplement marqués.
 */
export async function notifyStartedTournaments(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const notified = new Set((await rootServer.dataStore.appData.get<string[]>(STORAGE_KEY)) ?? []);
    const tournaments = await listTournaments();
    const participants = await listTournamentParticipants();
    let changed = false;

    for (const tournament of tournaments) {
      const status = computeStatus(tournament);
      if (status === "À venir" || notified.has(tournament.id)) continue;
      notified.add(tournament.id);
      changed = true;
      if (status === "En cours") {
        await notifyUsers(participants[tournament.id] ?? [], {
          kind: "tournament_started",
          title: "Tournoi démarré",
          body: `Le tournoi « ${tournament.title} » a démarré : tu peux commencer à publier tes runs.`,
          tournamentId: tournament.id,
        });
      }
    }
    if (changed) await rootServer.dataStore.appData.set<string[]>({ key: STORAGE_KEY, value: [...notified] });
  } catch (error) {
    console.error("[tournamentWatcher] Erreur :", error);
  } finally {
    running = false;
  }
}
