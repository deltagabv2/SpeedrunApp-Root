
import { Client, rootServer } from "@rootsdk/server-app";
import {
  Tournament,
  TournamentCreateRequest,
  TournamentCreateResponse,
  TournamentCreatedEvent,
  TournamentListRequest,
  TournamentListResponse,
  TournamentUpdateRequest,
  TournamentUpdateResponse,
  TournamentDeleteRequest,
  TournamentDeleteResponse,
  MemberListRequest,
  MemberListResponse,
} from "@speedruncompetition/gen-shared";
import { TournamentServiceBase } from "@speedruncompetition/gen-server";
import { isCommunityAdmin, requireAdmin } from "./adminAccess";
import { computeStatus } from "./tournamentStatus";
import { deleteRunsOfTournament } from "./runRepository";
import { notifyStartedTournaments } from "./tournamentWatcher";
import { removeTournamentParticipants } from "./participantRepository";
import { listTournamentParticipants } from "./participantRepository";
import { findApprovedCategory, listGames } from "./catalogRepository";
import { categorySubscribers, getDefaults } from "./workspaceRepository";
import { notifyUsers } from "./notificationRepository";
import {
  createTournament,
  listTournaments,
  updateTournament,
  deleteTournament,
} from "./tournamentRepository";

export class TournamentService extends TournamentServiceBase {
  /** Membres de la communauté pour le sélecteur de modérateurs (administrateurs uniquement). */
  async listMembers(_request: MemberListRequest, client: Client): Promise<MemberListResponse> {
    await requireAdmin(client);
    const members = await rootServer.community.communityMembers.listAll();
    return {
      members: members
        .map((member) => ({ userId: member.userId, username: member.username || member.nickname || member.userId }))
        .sort((a, b) => a.username.localeCompare(b.username, "fr")),
    };
  }

  async list(
    _request: TournamentListRequest,
    _client: Client,
  ): Promise<TournamentListResponse> {
    const tournaments = await listTournaments();
  
    // Compléter les champs manquants des anciens tournois
    const normalizedTournaments = tournaments.map((tournament) => ({
      ...tournament,
      id: tournament.id ?? "",
      title: tournament.title ?? "",
      game: tournament.game ?? "",
      category: tournament.category ?? "",
      startsAt: tournament.startsAt ?? "",
      entrants:
        Number.isInteger(tournament.entrants) &&
        tournament.entrants >= 0 &&
        tournament.entrants <= 4294967295
          ? tournament.entrants
          : 0,
      status: computeStatus(tournament),
      gameId: tournament.gameId ?? "",
      categoryId: tournament.categoryId ?? "",
      endsAt: tournament.endsAt ?? "",
      description: tournament.description ?? "",
      rules: tournament.rules ?? "",
      authorizedAdminIds: tournament.authorizedAdminIds ?? [],
    }));
  
    const participantMap = await listTournamentParticipants();
    const joinedTournamentIds = Object.entries(participantMap).filter((entry: [string, string[]]) => entry[1].includes(_client.userId)).map(([id]) => id);
    return {
      tournaments: normalizedTournaments,
      isAdmin: await isCommunityAdmin(_client),
      joinedTournamentIds,
    };
  }

  async create(
    request: TournamentCreateRequest,
    client: Client,
  ): Promise<TournamentCreateResponse> {
    await requireAdmin(client);
    const defaults = await getDefaults();
    if (request.title.trim().length > 80 || request.description.length > 1000 || request.rules.length > 4000) {
      throw new Error("Titre (80 car.), description (1000) ou règlement (4000) trop long.");
    }
    const tournament: Tournament = {
      id: crypto.randomUUID(),
      title: request.title.trim(),
      game: request.game.trim(),
      category: request.category.trim(),
      startsAt: request.startsAt,
      entrants: 0,
      status: computeStatus({ startsAt: request.startsAt, endsAt: request.endsAt }),
      gameId: request.gameId,
      categoryId: request.categoryId,
      endsAt: request.endsAt,
      description: request.description.trim() || defaults.description,
      rules: request.rules.trim() || defaults.rules,
      authorizedAdminIds: [],
    };

    if (
      !tournament.title ||
      !tournament.game ||
      !tournament.category ||
      !tournament.gameId ||
      !tournament.categoryId ||
      Number.isNaN(Date.parse(tournament.startsAt)) ||
      (tournament.endsAt && (Number.isNaN(Date.parse(tournament.endsAt)) || Date.parse(tournament.endsAt) <= Date.parse(tournament.startsAt)))
    ) {
      throw new Error(
        "Titre, jeu, catégorie et date de début valide sont obligatoires ; la fin doit suivre le début.",
      );
    }

    const approvedCategory = await findApprovedCategory(tournament.gameId, tournament.categoryId);
    const approvedGame = (await listGames()).find((item) => item.id === tournament.gameId);
    if (!approvedGame || !approvedCategory || approvedCategory.name !== tournament.category || approvedGame.name !== tournament.game) {
      throw new Error("Le jeu ou la catégorie n’appartient pas au catalogue approuvé.");
    }

    await createTournament(tournament);

    try {
      await notifyUsers((await categorySubscribers(tournament.categoryId)).filter((id) => id !== client.userId), {
        kind: "tournament_created",
        title: "Nouveau tournoi dans une catégorie suivie",
        body: `« ${tournament.title} » : ${tournament.game} · ${tournament.category}.`,
        tournamentId: tournament.id,
      });
    } catch (error) {
      console.error("[tournamentService] Notification de catégorie :", error);
    }

    const event: TournamentCreatedEvent = { tournament };
    this.broadcastCreated(event, "all", client);

    return { tournament };
  }

  async update(
    request: TournamentUpdateRequest,
    _client: Client,
  ): Promise<TournamentUpdateResponse> {
    await requireAdmin(_client);
    const title = request.title.trim();
    const game = request.game.trim();
    const category = request.category.trim();

    if (
      !request.id ||
      !title ||
      !game ||
      !category ||
      !request.gameId ||
      !request.categoryId ||
      !request.startsAt ||
      Number.isNaN(Date.parse(request.startsAt)) ||
      (request.endsAt && (Number.isNaN(Date.parse(request.endsAt)) || Date.parse(request.endsAt) <= Date.parse(request.startsAt)))
    ) {
      throw new Error("Les informations du tournoi sont invalides.");
    }

    const existing = (await listTournaments()).find(
      (tournament) => tournament.id === request.id,
    );

    if (!existing) {
      throw new Error("Tournoi introuvable.");
    }

    const tournament: Tournament = {
      ...existing,
      title,
      game,
      category,
      startsAt: request.startsAt,
      gameId: request.gameId,
      categoryId: request.categoryId,
      endsAt: request.endsAt,
      description: request.description,
      rules: request.rules,
      authorizedAdminIds: request.authorizedAdminIds.filter((id) => id.trim()).map((id) => id.trim()),
    };

    const approvedCategory = await findApprovedCategory(tournament.gameId, tournament.categoryId);
    const approvedGame = (await listGames()).find((item) => item.id === tournament.gameId);
    if (!approvedGame || !approvedCategory || approvedCategory.name !== tournament.category || approvedGame.name !== tournament.game) {
      throw new Error("Le jeu ou la catégorie n’appartient pas au catalogue approuvé.");
    }

    tournament.status = computeStatus(tournament);
    const saved = await updateTournament(tournament);
    void notifyStartedTournaments();

    if (!saved) {
      throw new Error("Impossible de modifier ce tournoi.");
    }

    return { tournament: saved };
  }

  async delete(
    request: TournamentDeleteRequest,
    _client: Client,
  ): Promise<TournamentDeleteResponse> {
    await requireAdmin(_client);
    if (!request.id) {
      throw new Error("Identifiant du tournoi manquant.");
    }

    const deleted = await deleteTournament(request.id);

    if (!deleted) {
      throw new Error("Tournoi introuvable.");
    }

    // Nettoyage : on ne laisse ni runs ni inscriptions orphelines.
    await deleteRunsOfTournament(request.id);
    await removeTournamentParticipants(request.id);

    return { deleted };
  }
}

export const tournamentService = new TournamentService();
