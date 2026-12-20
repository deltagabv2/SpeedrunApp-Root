import { Client } from "@rootsdk/server-app";
import {
  DefaultsRequest, DefaultsResponse, PersonalStatsRequest, PersonalStatsResponse,
  PreferencesRequest, PreferencesResponse, SaveDefaultsRequest, SavePreferencesRequest,
} from "@speedruncompetition/gen-shared";
import { WorkspaceServiceBase } from "@speedruncompetition/gen-server";
import { requireAdmin } from "./adminAccess";
import { listGames } from "./catalogRepository";
import { listTournamentParticipants } from "./participantRepository";
import { listRuns } from "./runRepository";
import { listTournaments } from "./tournamentRepository";
import { computeStatus } from "./tournamentStatus";
import * as workspace from "./workspaceRepository";

function milliseconds(time: string): number {
  const parts = time.split(":").map(Number);
  return Math.round(parts.reduce((total, part) => total * 60 + part, 0) * 1000);
}

export class WorkspaceService extends WorkspaceServiceBase {
  async getPreferences(_request: PreferencesRequest, client: Client): Promise<PreferencesResponse> {
    return { preferences: await workspace.getPreferences(client.userId) };
  }

  async savePreferences(request: SavePreferencesRequest, client: Client): Promise<PreferencesResponse> {
    if (!request.preferences) throw new Error("Préférences manquantes.");
    const valid = new Set((await listGames()).flatMap((game) => game.categories.map((category) => category.id)));
    const preferences = {
      categoryIds: [...new Set(request.preferences.categoryIds)].filter((id) => valid.has(id)),
      categoryNotifications: request.preferences.categoryNotifications,
    };
    await workspace.savePreferences(client.userId, preferences);
    return { preferences };
  }

  async personalStats(_request: PersonalStatsRequest, client: Client): Promise<PersonalStatsResponse> {
    const [tournaments, runs, participants] = await Promise.all([
      listTournaments(), listRuns(), listTournamentParticipants(),
    ]);
    return {
      tournaments: tournaments.filter((t) =>
        (participants[t.id] ?? []).includes(client.userId) ||
        runs.some((r) => r.tournamentId === t.id && r.userId === client.userId)
      ).map((t) => {
        const tournamentRuns = runs.filter((r) => r.tournamentId === t.id);
        const best = new Map<string, number>();
        for (const run of tournamentRuns.filter((r) => r.status === "approved")) {
          best.set(run.userId, Math.min(best.get(run.userId) ?? Infinity, milliseconds(run.time)));
        }
        const mine = tournamentRuns.filter((r) => r.userId === client.userId)
          .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
        const myBest = best.get(client.userId);
        const ranked = [...best.values()].sort((a, b) => a - b);
        return {
          tournament: { ...t, status: computeStatus(t) },
          runs: mine.map((r) => ({
            id: r.id, time: r.time, timeMs: Math.max(0, milliseconds(r.time) || 0),
            status: r.status, submittedAt: r.submittedAt, moderatorComment: r.moderatorComment ?? "",
          })),
          rank: myBest === undefined ? 0 : ranked.filter((v) => v < myBest).length + 1,
          rankedRunners: ranked.length,
          bestTime: mine.filter((r) => r.status === "approved")
            .sort((a, b) => milliseconds(a.time) - milliseconds(b.time))[0]?.time ?? "",
        };
      }),
    };
  }

  async getDefaults(_request: DefaultsRequest, _client: Client): Promise<DefaultsResponse> {
    return { defaults: await workspace.getDefaults() };
  }

  async saveDefaults(request: SaveDefaultsRequest, client: Client): Promise<DefaultsResponse> {
    await requireAdmin(client);
    if (!request.defaults) throw new Error("Réglages manquants.");
    const defaults = { rules: request.defaults.rules.trim(), description: request.defaults.description.trim() };
    if (defaults.rules.length > 4000 || defaults.description.length > 1000) {
      throw new Error("Règlement limité à 4 000 caractères et description à 1 000.");
    }
    await workspace.saveDefaults(defaults);
    return { defaults };
  }
}

export const workspaceService = new WorkspaceService();
