// Local store screenshot preview. This entry is excluded from the production build.
import ReactDOM from "react-dom/client";
import { rootClient } from "@rootsdk/client-app";
import { tournamentServiceClient, catalogServiceClient, runServiceClient, notificationServiceClient, workspaceServiceClient } from "@speedruncompetition/gen-client";
import App from "./src/App";
import { setLanguageChoice } from "./src/i18n";

const games = [
  { id: "game1", name: "Celeste", categories: [{ id: "cat1", gameId: "game1", name: "Any%" }] },
  { id: "game2", name: "Hollow Knight", categories: [{ id: "cat2", gameId: "game2", name: "True Ending" }] },
  { id: "game3", name: "Super Mario 64", categories: [{ id: "cat3", gameId: "game3", name: "16 Star" }] },
];
const tournaments = [
  { id: "t1", title: "Celeste Spring Sprint", game: "Celeste", category: "Any%", startsAt: "2027-03-20T18:00:00Z", entrants: 24, status: "En cours" },
  { id: "t2", title: "Hallownest Challenge", game: "Hollow Knight", category: "True Ending", startsAt: "2027-03-24T18:00:00Z", entrants: 18, status: "À venir" },
  { id: "t3", title: "16 Star Community Cup", game: "Super Mario 64", category: "16 Star", startsAt: "2027-03-28T19:00:00Z", entrants: 32, status: "À venir" },
];
Object.assign(tournamentServiceClient, { list: async () => ({ tournaments, isAdmin: true, joinedTournamentIds: ["t1"] }), on: () => {}, off: () => {} });
Object.assign(catalogServiceClient, { listGames: async () => ({ games }) });
Object.assign(runServiceClient, { stats: async () => ({ approved: 48, pending: 3, rejected: 2, bestTime: "", runners: 39 }) });
Object.assign(notificationServiceClient, { list: async () => ({ notifications: [] }) });
Object.assign(workspaceServiceClient, { getDefaults: async () => ({ defaults: { rules: "", description: "" } }) });
Object.assign(rootClient.users, { getCurrentUserId: () => "preview", getUserProfile: async () => ({ nickname: "Demo Runner" }) });
setLanguageChoice("en");
ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(<App />);
