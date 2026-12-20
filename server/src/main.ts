import { rootServer } from "@rootsdk/server-app";
import { tournamentService } from "./tournamentService";
import { catalogService } from "./catalogService";
import { configureAdminAccess, listModeratorIds } from "./adminAccess";
import { runService } from "./runService";
import { notificationService } from "./notificationService";
import { notifyStartedTournaments } from "./tournamentWatcher";
import { workspaceService } from "./workspaceService";
import { feedbackService } from "./feedbackService";
import { importPreviousSuggestions } from "./notificationRepository";

async function onStarting() {
  await configureAdminAccess();
  try {
    await importPreviousSuggestions(listModeratorIds());
  } catch (error) {
    console.error("[suggestions] Import des anciennes propositions :", error);
  }
  rootServer.lifecycle.addService(tournamentService);
  rootServer.lifecycle.addService(catalogService);
  rootServer.lifecycle.addService(runService);
  rootServer.lifecycle.addService(notificationService);
  rootServer.lifecycle.addService(workspaceService);
  rootServer.lifecycle.addService(feedbackService);

  // Vérifie régulièrement si un tournoi vient de démarrer pour prévenir ses inscrits.
  void notifyStartedTournaments();
  setInterval(() => void notifyStartedTournaments(), 30_000);
}

(async () => {
  await rootServer.lifecycle.start(onStarting);
})();
