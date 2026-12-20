import { Client, rootServer, UserGuid } from "@rootsdk/server-app";
import {
  RunSubmission,
  RunSubmitRequest,
  RunSubmitResponse,
  RunListRequest,
  RunListResponse,
  RunReviewRequest,
  RunReviewResponse,
  RunStatsRequest,
  RunStatsResponse,
  VideoPlaybackRequest,
  VideoPlaybackResponse,
  MediaChunkRequest,
  MediaChunkResponse,
  TournamentTimelineRequest,
  TournamentTimelineResponse,
} from "@speedruncompetition/gen-shared";
import { RunServiceBase } from "@speedruncompetition/gen-server";
import { listRuns, saveRun, updateRun } from "./runRepository";
import { listJoinDates, addTournamentParticipant, listTournamentParticipants } from "./participantRepository";
import { incrementEntrants, listTournaments } from "./tournamentRepository";
import { listModeratorIds, requireAdmin, requireTournamentModerator } from "./adminAccess";
import { notifyUsers } from "./notificationRepository";

function normalizeYouTubeUrl(value: string): string | undefined {
  try {
    const url = new URL(value.trim());
    const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
    if (url.protocol !== "https:") return undefined;

    let videoId = "";
    if (hostname === "youtu.be") {
      const firstPathSegment = url.pathname.split("/").filter(Boolean)[0] ?? "";
      videoId = firstPathSegment === "watch"
        ? url.searchParams.get("v") ?? ""
        : firstPathSegment;
    } else if (["youtube.com", "www.youtube.com", "m.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"].includes(hostname)) {
      if (url.pathname === "/watch") {
        videoId = url.searchParams.get("v") ?? "";
      } else {
        videoId = url.pathname.match(/^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})/)?.[1] ?? "";
      }
    } else {
      return undefined;
    }

    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return undefined;
    return `https://www.youtube.com/watch?v=${videoId}`;
  } catch {
    return undefined;
  }
}

function isValidRunTime(value: string): boolean {
  return /^(?:\d{1,3}:)?[0-5]?\d:[0-5]\d(?:\.\d{1,3})?$/.test(value);
}

function runTimeMilliseconds(value: string): number {
  const parts = value.split(":").map(Number);
  const seconds = parts.pop() ?? 0;
  const minutes = parts.pop() ?? 0;
  const hours = parts.pop() ?? 0;
  return ((hours * 60 + minutes) * 60 + seconds) * 1000;
}

async function displayName(userId: string): Promise<string> {
  try {
    const member = await rootServer.community.communityMembers.get({ userId: userId as UserGuid });
    return member.username || member.nickname || "Un joueur";
  } catch {
    return "Un joueur";
  }
}

const MEDIA_CHUNK_BYTES = 768 * 1024;
const hlsCache = new Map<string, { hlsUrl: string; at: number }>();

// Les runs validées sont visibles par tous ; les autres seulement par leur auteur et les modérateurs.
async function authorizeVideoAccess(submissionId: string, client: Client): Promise<RunSubmission> {
  const run = (await listRuns()).find((item) => item.id === submissionId);
  if (!run) throw new Error("Soumission introuvable.");
  if (run.status !== "approved" && run.userId !== client.userId) {
    const tournament = (await listTournaments()).find((item) => item.id === run.tournamentId);
    if (!tournament) throw new Error("Tournoi introuvable.");
    await requireTournamentModerator(client, tournament.authorizedAdminIds ?? []);
  }
  return run;
}

async function hlsSourceFor(run: RunSubmission): Promise<string> {
  const cached = hlsCache.get(run.id);
  if (cached && Date.now() - cached.at < 5 * 60 * 1000) return cached.hlsUrl;
  const result = await rootServer.dataStore.assets.get({ uris: [run.videoUrl] });
  const link = result.assets[run.videoUrl]?.link;
  const hlsUrl = link?.oneofKind === "video" ? link.video.hlsUrl : "";
  if (!hlsUrl) throw new Error("Cette vidéo n'est pas prête (traitement en cours ?) ou ce fichier n'est pas une vidéo.");
  hlsCache.set(run.id, { hlsUrl, at: Date.now() });
  return hlsUrl;
}

// Seules les adresses du même hébergeur et du même dossier signé que la vidéo sont relayées.
function allowedMediaPrefix(hlsUrl: string): string {
  const url = new URL(hlsUrl);
  if (url.protocol !== "https:") throw new Error("Adresse média invalide.");
  const cut = hlsUrl.indexOf("/manifest/");
  return cut > 0 ? hlsUrl.slice(0, cut + 1) : `${url.origin}/`;
}

export class RunService extends RunServiceBase {
  /** Renvoie le lien HLS (streaming) d'une vidéo hébergée par Root, après contrôle des droits. */
  async getVideoPlayback(request: VideoPlaybackRequest, client: Client): Promise<VideoPlaybackResponse> {
    const run = await authorizeVideoAccess(request.submissionId, client);
    if (/^https:\/\/www\.youtube\.com\//.test(run.videoUrl)) return { url: run.videoUrl, kind: "youtube" };
    return { url: await hlsSourceFor(run), kind: "hls" };
  }

  /** Relais : Root interdit à la page de l'app de joindre l'hébergeur vidéo, le serveur lit à sa place. */
  async getMediaChunk(request: MediaChunkRequest, client: Client): Promise<MediaChunkResponse> {
    const run = await authorizeVideoAccess(request.submissionId, client);
    const prefix = allowedMediaPrefix(await hlsSourceFor(run));
    const target = new URL(request.url).href;
    if (!target.startsWith(prefix)) throw new Error("Adresse média non autorisée.");

    const length = Math.min(Math.max(request.length || MEDIA_CHUNK_BYTES, 1), MEDIA_CHUNK_BYTES);
    const offset = request.offset;
    const response = await fetch(target, { headers: { Range: `bytes=${offset}-${offset + length - 1}` } });
    if (!response.ok) throw new Error(`Média indisponible (${response.status}).`);
    const body = new Uint8Array(await response.arrayBuffer());
    let total = body.length;
    let data = body;
    if (response.status === 206) {
      total = Number(response.headers.get("content-range")?.split("/")[1]) || offset + body.length;
    } else {
      data = body.slice(offset, offset + length); // le serveur a ignoré Range : on découpe nous-mêmes
    }
    return { data, total, contentType: response.headers.get("content-type") ?? "" };
  }

  /** Données brutes des graphiques : le client les regroupe par jour dans son fuseau horaire. */
  async timeline(request: TournamentTimelineRequest, _client: Client): Promise<TournamentTimelineResponse> {
    const runs = (await listRuns())
      .filter((item) => item.tournamentId === request.tournamentId)
      .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
    const players = new Map<string, number>();
    const tournament = (await listTournaments()).find((item) => item.id === request.tournamentId);
    return {
      runs: runs.map((item) => {
        if (!players.has(item.userId)) players.set(item.userId, players.size + 1);
        return {
          submittedAt: item.submittedAt,
          timeMs: Math.round(runTimeMilliseconds(item.time)),
          status: item.status,
          player: players.get(item.userId) ?? 0,
        };
      }),
      joinDates: await listJoinDates(request.tournamentId),
      participants: tournament?.entrants ?? 0,
    };
  }

  async stats(request: RunStatsRequest, _client: Client): Promise<RunStatsResponse> {
    const runs = (await listRuns()).filter(
      (item) => !request.tournamentId || item.tournamentId === request.tournamentId,
    );
    const approved = runs.filter((item) => item.status === "approved");
    let bestTime = "";
    for (const run of approved) {
      if (!bestTime || runTimeMilliseconds(run.time) < runTimeMilliseconds(bestTime)) bestTime = run.time;
    }
    return {
      approved: approved.length,
      pending: runs.filter((item) => item.status === "pending").length,
      rejected: runs.filter((item) => item.status === "rejected").length,
      bestTime,
      runners: new Set(approved.map((item) => item.userId)).size,
    };
  }

  async submit(request: RunSubmitRequest, client: Client): Promise<RunSubmitResponse> {
    const tournament = (await listTournaments()).find((item) => item.id === request.tournamentId);
    if (!tournament) throw new Error("Tournoi introuvable.");
    const participantMap = await listTournamentParticipants();
    const alreadyJoined = (participantMap[tournament.id] ?? []).includes(client.userId);
    if (request.joinOnly) {
      if (!alreadyJoined) {
        const added = await addTournamentParticipant(tournament.id, client.userId);
        if (added) await incrementEntrants(tournament.id);
      }
      return { joined: true };
    }
    if (!alreadyJoined) throw new Error("Rejoins ce tournoi avant de soumettre une run.");
    if (Date.now() < Date.parse(tournament.startsAt)) throw new Error("Les soumissions ouvriront à la date de début du tournoi.");
    if (tournament.endsAt && Date.now() > Date.parse(tournament.endsAt)) throw new Error("La période de soumission de ce tournoi est terminée.");
    const time = request.time.trim();
    if (!isValidRunTime(time)) throw new Error("Format du temps invalide (ex. 12:34.567 ou 1:02:03).");
    let normalizedVideoUrl = normalizeYouTubeUrl(request.videoUrl);
    if (request.videoUploadToken) {
      const uploadedAssets = await rootServer.dataStore.assets.create({ tokens: [request.videoUploadToken] });
      normalizedVideoUrl = Object.values(uploadedAssets.assets)[0] ?? undefined;
    }
    if (!normalizedVideoUrl) throw new Error("Ajoute un lien YouTube valide ou sélectionne un fichier vidéo dans Root.");

    const submission: RunSubmission = {
      id: crypto.randomUUID(),
      tournamentId: request.tournamentId,
      userId: client.userId,
      time,
      videoUrl: normalizedVideoUrl,
      status: "pending",
      submittedAt: new Date().toISOString(),
      reviewedAt: "",
      reviewerId: "",
      moderatorComment: "",
    };
    await saveRun(submission);
    const runnerName = await displayName(client.userId);
    await notifyUsers(
      listModeratorIds(tournament.authorizedAdminIds ?? []).filter((id) => id !== client.userId),
      {
        kind: "run_submitted",
        title: "Nouvelle run à valider",
        body: `${runnerName} a publié une run (${time}) sur « ${tournament.title} ».`,
        tournamentId: tournament.id,
      },
    );
    // The response confirms that the runner is registered in the tournament.
    return { submission, joined: true };
  }

  async listByTournament(request: RunListRequest, _client: Client): Promise<RunListResponse> {
    const approved = (await listRuns()).filter(
      (item) => item.tournamentId === request.tournamentId && item.status === "approved",
    );
    const bestByRunner = new Map<string, RunSubmission>();
    for (const run of approved) {
      const current = bestByRunner.get(run.userId);
      if (!current || runTimeMilliseconds(run.time) < runTimeMilliseconds(current.time)) {
        bestByRunner.set(run.userId, run);
      }
    }
    return {
      submissions: [...bestByRunner.values()].sort(
        (a, b) => runTimeMilliseconds(a.time) - runTimeMilliseconds(b.time),
      ),
    };
  }

  async listPending(request: RunListRequest, client: Client): Promise<RunListResponse> {
    const tournaments = await listTournaments();
    const runs = await listRuns();
    if (!request.tournamentId) {
      await requireAdmin(client);
      return { submissions: runs.filter((item) => item.status === "pending") };
    }
    const tournament = tournaments.find((item) => item.id === request.tournamentId);
    if (!tournament) throw new Error("Tournoi introuvable.");
    await requireTournamentModerator(client, tournament.authorizedAdminIds ?? []);
    return {
      submissions: runs.filter((item) => item.tournamentId === request.tournamentId && item.status === "pending"),
    };
  }

  async review(request: RunReviewRequest, client: Client): Promise<RunReviewResponse> {
    const existing = (await listRuns()).find((item) => item.id === request.submissionId);
    if (!existing) throw new Error("Soumission introuvable.");
    const tournament = (await listTournaments()).find((item) => item.id === existing.tournamentId);
    if (!tournament) throw new Error("Tournoi introuvable.");
    await requireTournamentModerator(client, tournament.authorizedAdminIds ?? []);
    if (existing.status !== "pending") throw new Error("Cette run a déjà été modérée.");

    const comment = request.moderatorComment.trim();
    if (!request.approved && comment.length < 10) {
      throw new Error("Explique le refus (10 caractères minimum) pour que le joueur comprenne.");
    }
    const updated: RunSubmission = {
      ...existing,
      status: request.approved ? "approved" : "rejected",
      reviewedAt: new Date().toISOString(),
      reviewerId: client.userId,
      moderatorComment: request.moderatorComment.trim(),
    };
    const saved = await updateRun(updated);
    if (!saved) throw new Error("Impossible d’enregistrer la modération.");
    await notifyUsers([existing.userId], {
      kind: request.approved ? "run_approved" : "run_rejected",
      title: request.approved ? "Run validée" : "Run refusée",
      body: request.approved
        ? `Ta run (${existing.time}) sur « ${tournament.title} » a été validée.${comment ? ` Commentaire : ${comment}` : ""}`
        : `Ta run (${existing.time}) sur « ${tournament.title} » a été refusée. Raison : ${comment}`,
      tournamentId: tournament.id,
    });
    return { submission: saved };
  }
}

export const runService = new RunService();
