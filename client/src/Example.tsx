import { t as tr, locale, getLanguage, useLanguage, setLanguageChoice, type LanguageChoice } from "./i18n";
import { notificationText } from "./notificationI18n";
import { FeedbackPanel } from "./FeedbackPanel";
import { AdminInbox } from "./AdminInbox";
import { CatalogEditor } from "./CatalogEditor";
import { useEffect, useRef, useState, type ReactNode, type FormEvent } from "react";
import { rootClient } from "@rootsdk/client-app";
import {
  tournamentServiceClient,
  TournamentServiceClientEvent,
  catalogServiceClient,
  runServiceClient,
  notificationServiceClient,
  workspaceServiceClient,
} from "@speedruncompetition/gen-client";
import type { CommunityDefaults } from "@speedruncompetition/gen-shared";
import { WorkspacePanel } from "./WorkspacePanel";
import Hls from "hls.js";
import { TournamentStatsView, type Timeline } from "./TournamentStats";
import { MemberPicker, type MemberOption } from "./MemberPicker";
import { RuleTemplatePicker } from "./RuleTemplatePicker";
import { recommendedTemplate } from "./ruleTemplates";
import "./App.css";

const MEDIA_CHUNK_BYTES = 768 * 1024;

// Chargeur hls.js : Root interdit à la page d'atteindre l'hébergeur vidéo,
// donc chaque morceau (manifeste, segments) est lu par le serveur de l'app puis envoyé ici.
function makeRootProxyLoader(runId: string) {
  return class RootProxyLoader {
    stats: any = {
      aborted: false, loaded: 0, retry: 0, total: 0, chunkCount: 0, bwEstimate: 0,
      loading: { start: 0, first: 0, end: 0 }, parsing: { start: 0, end: 0 }, buffering: { start: 0, first: 0, end: 0 },
    };
    context: any = null;
    private aborted = false;
    constructor(_config: unknown) {}
    destroy() { this.aborted = true; }
    abort() { this.aborted = true; this.stats.aborted = true; }
    async load(context: any, _config: unknown, callbacks: any) {
      this.context = context;
      this.stats.loading.start = performance.now();
      try {
        const parts: Uint8Array[] = [];
        const end: number = context.rangeEnd ?? Infinity;
        let offset: number = context.rangeStart ?? 0;
        let total = Infinity;
        while (offset < Math.min(end, total)) {
          if (this.aborted) return;
          const length = Math.min(MEDIA_CHUNK_BYTES, end - offset);
          const chunk = await runServiceClient.getMediaChunk({ submissionId: runId, url: context.url, offset, length });
          if (!this.stats.loading.first) this.stats.loading.first = performance.now();
          total = chunk.total;
          parts.push(chunk.data);
          offset += chunk.data.length;
          this.stats.loaded = offset;
          if (chunk.data.length === 0) break;
        }
        if (this.aborted) return;
        const size = parts.reduce((sum, part) => sum + part.length, 0);
        const merged = new Uint8Array(size);
        let position = 0;
        for (const part of parts) { merged.set(part, position); position += part.length; }
        this.stats.total = size;
        this.stats.loading.end = performance.now();
        const data = context.responseType === "arraybuffer" ? merged.buffer : new TextDecoder().decode(merged);
        callbacks.onSuccess({ url: context.url, data }, this.stats, context, null);
      } catch (err) {
        if (this.aborted) return;
        callbacks.onError({ code: 0, text: err instanceof Error ? err.message : String(err) }, context, null, this.stats);
      }
    }
  };
}

function RootVideoPlayer({ runId, manifestUrl, onFailed }: { runId: string; manifestUrl: string; onFailed: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !Hls.isSupported()) { onFailed(); return; }
    const hls = new Hls({ loader: makeRootProxyLoader(runId) as any, enableWorker: false });
    hls.on(Hls.Events.ERROR, (_event, data) => { if (data.fatal) onFailed(); });
    hls.loadSource(manifestUrl);
    hls.attachMedia(video);
    return () => hls.destroy();
  }, [runId, manifestUrl]);
  return <video ref={videoRef} controls autoPlay />;
}

type AppNotificationItem = { id: string; kind: string; title: string; body: string; tournamentId: string; createdAt: string; read: boolean };
type RunItem = { id: string; userId: string; time: string; videoUrl: string };

type RunStats = { approved: number; pending: number; rejected: number; bestTime: string; runners: number };

type TournamentItem = {
  id: string;
  title: string;
  game: string;
  category: string;
  startsAt: string;
  entrants: number;
  status: string;
  gameId?: string;
  categoryId?: string;
  endsAt?: string;
  description?: string;
  rules?: string;
  authorizedAdminIds?: string[];
};

type GameOption = {
  id: string;
  name: string;
  categories: CategoryOption[];
};

type CategoryOption = {
  id: string;
  gameId: string;
  name: string;
};

type IconName =
  | "grid" | "trophy" | "chart" | "game" | "bell" | "search"
  | "plus" | "arrow" | "clock" | "users" | "zap" | "calendar" | "more";

function runTimeToMilliseconds(value: string): number {
  const parts = value.split(":").map(Number);
  if (parts.some((part) => !Number.isFinite(part))) return Number.MAX_SAFE_INTEGER;
  const seconds = parts.pop() ?? 0;
  const minutes = parts.pop() ?? 0;
  const hours = parts.pop() ?? 0;
  return ((hours * 60 + minutes) * 60 + seconds) * 1000;
}

function formatTournamentDate(value: string): string {
  if (!value) return "Date à confirmer";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat(locale(), {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function toLocalInput(value?: string): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function initialsOf(name: string): string {
  return name.trim().split(/\s+/).map((part) => part[0] ?? "").join("").slice(0, 2).toUpperCase() || "?";
}

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
    trophy: <><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4v2a4 4 0 0 0 4 4M17 6h3v2a4 4 0 0 1-4 4"/></>,
    chart: <><path d="M4 19V5M4 19h17"/><path d="m7 15 4-4 3 2 5-6"/></>,
    game: <><path d="M6 10h12a4 4 0 0 1 3.8 5.2l-.7 2.3a2 2 0 0 1-3.3.9L15 15H9l-2.8 3.4a2 2 0 0 1-3.3-.9l-.7-2.3A4 4 0 0 1 6 10Z"/><path d="M7 12v4M5 14h4M16 13h.01M18 15h.01"/></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></>,
    zap: <path d="m13 2-3 8h7l-6 12 2-9H6l7-11Z"/>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
    more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

const nav = [
  { label: "Dashboard", icon: "grid" as const },
  { label: "Tournois", icon: "trophy" as const },
  { label: "Jeux", icon: "game" as const },
  { label: "Mon espace", icon: "chart" as const },
  { label: "Suggestions", icon: "more" as const },
];

function Stat({
  icon,
  label,
  value,
  change,
  tone,
}: {
  icon: IconName;
  label: string;
  value: string;
  change: string;
  tone: string;
}) {
  return (
    <article className="stat-card">
      <div className={`stat-icon ${tone}`}><Icon name={icon} size={19}/></div>
      <div className="stat-label">{tr(label)}</div>
      <div className="stat-value">{value}</div>
      <div className="stat-change">↗ {change}</div>
      <div className={`spark ${tone}`}>
        <i/><i/><i/><i/><i/><i/><i/><i/>
      </div>
    </article>
  );
}

export default function App() {
  const languageChoice = useLanguage();
  const [communityDefaults, setCommunityDefaults] = useState<CommunityDefaults>({ rules: "", description: "" });
  const [section, setSection] = useState("Dashboard");
  const [query, setQuery] = useState("");
  const [notifications, setNotifications] = useState(false);
  const [notificationItems, setNotificationItems] = useState<AppNotificationItem[]>([]);
  const [rejectTarget, setRejectTarget] = useState<RunItem | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectBusy, setRejectBusy] = useState(false);
  const [rejectError, setRejectError] = useState("");
  const [joiningId, setJoiningId] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [createStep, setCreateStep] = useState(1);

  const [tournaments, setTournaments] = useState<TournamentItem[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [joinedTournamentIds, setJoinedTournamentIds] = useState<string[]>([]);
  const [isJoined, setIsJoined] = useState(false);
  const [joinPromptOpen, setJoinPromptOpen] = useState(false);
  const [joinSaving, setJoinSaving] = useState(false);
  const [canModerate, setCanModerate] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [selectedTournament, setSelectedTournament] = useState<TournamentItem | null>(null);
  const [approvedRuns, setApprovedRuns] = useState<any[]>([]);
  const [pendingRuns, setPendingRuns] = useState<any[]>([]);
  const [runTime, setRunTime] = useState("");
  const [runVideoUrl, setRunVideoUrl] = useState("");
  const [runVideoUploadToken, setRunVideoUploadToken] = useState("");
  const [videoUploading, setVideoUploading] = useState(false);
  const [runMessage, setRunMessage] = useState("");
  const [runSaving, setRunSaving] = useState(false);
  const [moderatorIds, setModeratorIds] = useState<string[]>([]);
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [detailTab, setDetailTab] = useState<"overview" | "stats">("overview");
  const [timeline, setTimeline] = useState<Timeline | null>(null);
  const [rulesAutoFilled, setRulesAutoFilled] = useState(true);
  const [endDateInput, setEndDateInput] = useState("");
  const [descriptionInput, setDescriptionInput] = useState("");
  const [rulesInput, setRulesInput] = useState("");
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [moderatorComment, setModeratorComment] = useState<Record<string, string>>({});

  const [title, setTitle] = useState("");
  const [game, setGame] = useState("");
  const [category, setCategory] = useState("");
  const [gameId, setGameId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [description, setDescription] = useState("");
  const [rules, setRules] = useState("");

  const [games, setGames] = useState<GameOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [loadingGames, setLoadingGames] = useState(false);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [browseGame, setBrowseGame] = useState<GameOption | null>(null);
  const [categoriesByGame, setCategoriesByGame] = useState<Record<string, CategoryOption[]>>({});
  const [profiles, setProfiles] = useState<Record<string, string>>({});
  const [currentUserName, setCurrentUserName] = useState("");
  const [browseCategoryId, setBrowseCategoryId] = useState("");
  const [videoModalUrl, setVideoModalUrl] = useState("");
  const [globalStats, setGlobalStats] = useState<RunStats | null>(null);
  const [detailStats, setDetailStats] = useState<RunStats | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  const [videoModalRunId, setVideoModalRunId] = useState("");
  const [playbackUrl, setPlaybackUrl] = useState("");

  // Demande au serveur le vrai lien de lecture du fichier vidéo hébergé par Root.
  useEffect(() => {
    setVideoFailed(false);
    setPlaybackUrl("");
    if (!videoModalUrl || !videoModalRunId || /youtube\.com|youtu\.be/.test(videoModalUrl)) return;
    let cancelled = false;
    runServiceClient
      .getVideoPlayback({ submissionId: videoModalRunId })
      .then((response) => { if (!cancelled) setPlaybackUrl(response.url); })
      .catch((err) => {
        console.error("Erreur de lien de lecture :", err);
        if (!cancelled) setVideoFailed(true);
      });
    return () => { cancelled = true; };
  }, [videoModalUrl, videoModalRunId]);
  const [actionBusy, setActionBusy] = useState(false);

  // Statistiques réelles calculées par le serveur à partir des runs.
  async function loadStats(tournamentId = "") {
    try {
      const stats = await runServiceClient.stats({ tournamentId });
      if (tournamentId) setDetailStats(stats);
      else setGlobalStats(stats);
    } catch (err) {
      console.error("Erreur de chargement des statistiques :", err);
    }
  }

  async function loadTournaments() {
    try {
      setError("");
      const response = await tournamentServiceClient.list({});
      setTournaments(response.tournaments);
      setIsAdmin(response.isAdmin);
      setJoinedTournamentIds(response.joinedTournamentIds ?? []);
      void loadStats();
    } catch (err) {
      console.error("Erreur de chargement des tournois :", err);
      setError(tr("Impossible de charger les tournois. Vérifie que le serveur est démarré."));
    } finally {
      setLoading(false);
    }
  }

  async function loadCatalog() {
    try {
      setLoadingGames(true);
      const response = await catalogServiceClient.listGames({ search: "" });
      setGames(response.games);
      setCategoriesByGame(Object.fromEntries(response.games.map((game) => [game.id, game.categories])));
    } catch (err) {
      console.error("Erreur de chargement du catalogue :", err);
      setError(tr("Impossible de charger les jeux du catalogue."));
    } finally { setLoadingGames(false); }
  }

  useEffect(() => {
    void loadCatalog();
    const refresh = () => void loadCatalog();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);

  useEffect(() => {
    void loadTournaments();
  }, []);

  useEffect(() => {
    workspaceServiceClient.getDefaults({})
      .then((r) => { if (r.defaults) setCommunityDefaults(r.defaults); })
      .catch((err) => console.error("Chargement des réglages par défaut :", err));
  }, []);

  // Profil de l'utilisateur connecté (nom affiché dans la barre latérale).
  useEffect(() => {
    rootClient.users
      .getUserProfile(rootClient.users.getCurrentUserId())
      .then((profile) => setCurrentUserName(profile.nickname))
      .catch((err) => console.error("Erreur de chargement du profil :", err));
  }, []);


  async function loadProfiles(userIds: string[]) {
    const missing = [...new Set(userIds)].filter((id) => id && !profiles[id]);
    if (!missing.length) return;
    try {
      const list = await rootClient.users.getUserProfiles(missing);
      setProfiles((current) => ({
        ...current,
        ...Object.fromEntries(list.map((profile) => [profile.id, profile.nickname])),
      }));
    } catch (err) {
      console.error("Erreur de chargement des pseudos :", err);
    }
  }

  const nameOf = (userId: string) => profiles[userId] || "Speedrunner";

  // Écoute les nouveaux tournois envoyés par le serveur.
  useEffect(() => {
    const handleTournamentCreated = (event: {
      tournament?: TournamentItem;
    }) => {
      const tournament = event.tournament;

      if (!tournament) return;

      setTournaments((current) => {
        if (current.some((item) => item.id === tournament.id)) {
          return current;
        }

        return [tournament, ...current];
      });
    };

    tournamentServiceClient.on(
      TournamentServiceClientEvent.Created,
      handleTournamentCreated
    );

    return () => {
      tournamentServiceClient.off(
        TournamentServiceClientEvent.Created,
        handleTournamentCreated
      );
    };
  }, []);

  async function openTournament(tournament: TournamentItem) {
    setSelectedTournament(tournament);
    setIsJoined(joinedTournamentIds.includes(tournament.id));
    setJoinPromptOpen(false);
    setSection("Détail tournoi");
    setRunMessage("");
    setModeratorIds(tournament.authorizedAdminIds ?? []);
    setDetailTab("overview");
    setTimeline(null);
    setEndDateInput(toLocalInput(tournament.endsAt));
    setDescriptionInput(tournament.description ?? "");
    // Aucun règlement saisi : on propose celui qui correspond à la catégorie (modifiable avant d'enregistrer).
    setRulesInput(tournament.rules?.trim() ? tournament.rules : recommendedTemplate(tournament.game, tournament.category).build(tournament.game, tournament.category));
    setCanModerate(false);
    setConfirmDelete(false);
    setDetailStats(null);
    void loadStats(tournament.id);
    try {
      const response = await runServiceClient.listByTournament({ tournamentId: tournament.id });
      setApprovedRuns(response.submissions);
      void loadProfiles(response.submissions.map((run) => run.userId));
    } catch (err) {
      console.error("Erreur de chargement du classement :", err);
      setApprovedRuns([]);
    }
    try {
      const response = await runServiceClient.listPending({ tournamentId: tournament.id });
      setPendingRuns(response.submissions);
      void loadProfiles(response.submissions.map((run) => run.userId));
      setCanModerate(true);
    } catch {
      setPendingRuns([]);
      setCanModerate(false);
    }
  }

  async function chooseRunVideo() {
    try {
      setVideoUploading(true);
      setRunMessage("");
      const response = await rootClient.assets.fileUpload({ fileType: "all", multiple: false });
      const token = response.tokens?.[0];
      if (!token) {
        setRunMessage(tr("Aucun fichier vidéo n’a été sélectionné."));
        return;
      }
      setRunVideoUploadToken(token);
      setRunVideoUrl("");
      setRunMessage(tr("Fichier sélectionné. Il sera enregistré avec ta run."));
    } catch (err) {
      console.error("Erreur de sélection de la vidéo :", err);
      setRunMessage(tr("Impossible de sélectionner le fichier. Vérifie les autorisations Root."));
    } finally {
      setVideoUploading(false);
    }
  }

  async function submitRun(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedTournament) return;
    if (!isJoined) { setJoinPromptOpen(true); return; }
    try {
      setRunSaving(true);
      setRunMessage("");
      await runServiceClient.submit({ tournamentId: selectedTournament.id, time: runTime.trim(), videoUrl: runVideoUrl.trim(), videoUploadToken: runVideoUploadToken, joinOnly: false });
      setRunTime("");
      setRunVideoUrl("");
      setRunVideoUploadToken("");
      setRunMessage(tr("Run envoyée ! Elle apparaîtra dans le classement après validation."));
      const pendingResponse = await runServiceClient.listPending({ tournamentId: selectedTournament.id }).catch(() => ({ submissions: [] }));
      setPendingRuns(pendingResponse.submissions);
      await refreshSelectedTournament();
    } catch (err) {
      console.error("Erreur d'envoi de la run :", err);
      const details = err instanceof Error ? err.message : String(err);
      setRunMessage(`${tr("Impossible d'envoyer la run")} : ${tr(details || "erreur inconnue côté serveur")}`);
    } finally {
      setRunSaving(false);
    }
  }

  async function joinTournamentAndSubmit() {
    if (!selectedTournament) return;
    try {
      setJoinSaving(true);
      await runServiceClient.submit({ tournamentId: selectedTournament.id, time: "", videoUrl: "", videoUploadToken: "", joinOnly: true });
      setIsJoined(true);
      setJoinedTournamentIds((ids) => ids.includes(selectedTournament.id) ? ids : [...ids, selectedTournament.id]);
      setJoinPromptOpen(false);
      try {
        await submitRunRequest();
      } finally {
        await refreshSelectedTournament();
      }
      return;
    } catch (err) {
      console.error("Erreur d'inscription :", err);
      setRunMessage(`${tr("Impossible de rejoindre le tournoi")} : ${tr(err instanceof Error ? err.message : String(err))}`);
      setJoinPromptOpen(false);
    } finally { setJoinSaving(false); }
  }

  async function refreshSelectedTournament() {
    if (!selectedTournament) return;
    void loadStats(selectedTournament.id);
    await loadTournaments();
    const refreshed = await tournamentServiceClient.list({});
    const current = refreshed.tournaments.find((item) => item.id === selectedTournament.id);
    if (current) setSelectedTournament(current);
  }

  async function submitRunRequest() {
    if (!selectedTournament) return;
    try {
      await runServiceClient.submit({ tournamentId: selectedTournament.id, time: runTime.trim(), videoUrl: runVideoUrl.trim(), videoUploadToken: runVideoUploadToken, joinOnly: false });
      setRunTime(""); setRunVideoUrl(""); setRunVideoUploadToken("");
      setRunMessage(tr("Inscription confirmée et run envoyée ! Elle apparaîtra dans le classement après validation."));
    } catch (err) {
      console.error("Erreur d'envoi de la run :", err);
      setRunMessage(`${tr("Inscription effectuée, mais impossible d'envoyer la run")} : ${tr(err instanceof Error ? err.message : String(err))}`);
    }
  }

  async function reviewRun(submissionId: string, approved: boolean, reason?: string) {
    if (!selectedTournament) return;
    try {
      await runServiceClient.review({ submissionId, approved, moderatorComment: reason ?? moderatorComment[submissionId] ?? "" });
      setPendingRuns((current) => current.filter((item) => item.id !== submissionId));
      void loadStats(selectedTournament.id);
      void loadStats();
      if (approved) {
        const response = await runServiceClient.listByTournament({ tournamentId: selectedTournament.id });
        setApprovedRuns(response.submissions);
      }
    } catch (err) {
      console.error("Erreur de modération :", err);
      setRunMessage(tr("Action refusée : vérifie que ton compte est administrateur ou modérateur de ce tournoi."));
      if (reason !== undefined) throw err;
    }
  }

  async function saveTournamentSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedTournament) return;
    try {
      setSettingsSaving(true);
      const updated = await tournamentServiceClient.update({
        id: selectedTournament.id,
        title: selectedTournament.title,
        game: selectedTournament.game,
        category: selectedTournament.category,
        startsAt: selectedTournament.startsAt,
        gameId: selectedTournament.gameId ?? "",
        categoryId: selectedTournament.categoryId ?? "",
        endsAt: endDateInput ? new Date(endDateInput).toISOString() : "",
        description: descriptionInput,
        rules: rulesInput,
        authorizedAdminIds: moderatorIds,
      });
      const updatedTournament = updated.tournament;

      if (!updatedTournament) {
        throw new Error("Le serveur n'a pas renvoyé le tournoi mis à jour.");
      }

      setSelectedTournament(updatedTournament);

      setTournaments((current) =>
        current.map((item) =>
          item.id === updatedTournament.id ? updatedTournament : item
        )
      );

setRunMessage(tr("Paramètres du tournoi enregistrés."));
    } catch (err) {
      console.error("Erreur de mise à jour :", err);
      setRunMessage(tr("Impossible d'enregistrer les paramètres. Cette action nécessite les droits administrateur."));
    } finally {
      setSettingsSaving(false);
    }
  }

  // Données des graphiques : rechargées à l'ouverture de l'onglet et quand les runs changent.
  useEffect(() => {
    if (detailTab !== "stats" || !selectedTournament) return;
    let cancelled = false;
    runServiceClient
      .timeline({ tournamentId: selectedTournament.id })
      .then((response) => { if (!cancelled) setTimeline(response); })
      .catch((err) => console.error("Erreur de chargement des graphiques :", err));
    return () => { cancelled = true; };
  }, [detailTab, selectedTournament?.id, detailStats?.approved, detailStats?.pending, detailStats?.rejected, selectedTournament?.entrants]);

  // Liste des membres pour le sélecteur de modérateurs (admins uniquement).
  useEffect(() => {
    if (!isAdmin || !selectedTournament || members.length) return;
    setMembersLoading(true);
    tournamentServiceClient
      .listMembers({})
      .then((response) => setMembers(response.members))
      .catch((err) => console.error("Erreur de chargement des membres :", err))
      .finally(() => setMembersLoading(false));
  }, [isAdmin, selectedTournament?.id]);

  // Cloche : on relit les notifications régulièrement et quand la fenêtre reprend le focus.
  async function loadNotifications() {
    try {
      const response = await notificationServiceClient.list({});
      setNotificationItems(response.notifications);
    } catch (err) {
      console.error("Erreur de chargement des notifications :", err);
    }
  }

  useEffect(() => {
    void loadNotifications();
    const timer = window.setInterval(() => void loadNotifications(), 20000);
    const onFocus = () => void loadNotifications();
    window.addEventListener("focus", onFocus);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", onFocus); };
  }, []);

  const unreadCount = notificationItems.filter((item) => !item.read).length;

  async function markNotificationsRead(ids: string[], all = false) {
    setNotificationItems((current) => current.map((item) => (all || ids.includes(item.id) ? { ...item, read: true } : item)));
    try {
      await notificationServiceClient.markRead({ ids, all });
    } catch (err) {
      console.error("Erreur de lecture des notifications :", err);
    }
  }

  function openNotification(item: AppNotificationItem) {
    void markNotificationsRead([item.id]);
    if (item.kind === "category_suggestion") {
      setNotifications(false);
      setSection("Boîte de réception");
      return;
    }
    const target = tournaments.find((t) => t.id === item.tournamentId);
    if (target) {
      setNotifications(false);
      void openTournament(target);
    }
  }

  // S'inscrire depuis la liste des tournois, sans ouvrir le tournoi.
  async function joinFromList(tournament: TournamentItem) {
    try {
      setJoiningId(tournament.id);
      await runServiceClient.submit({ tournamentId: tournament.id, time: "", videoUrl: "", videoUploadToken: "", joinOnly: true });
      setJoinedTournamentIds((ids) => (ids.includes(tournament.id) ? ids : [...ids, tournament.id]));
      await loadTournaments();
    } catch (err) {
      console.error("Erreur d'inscription :", err);
      setError(`${tr("Inscription impossible")} : ${tr(err instanceof Error ? err.message : String(err))}`);
    } finally {
      setJoiningId("");
    }
  }

  function openReject(run: RunItem) {
    setRejectTarget(run);
    setRejectReason("");
    setRejectError("");
  }

  async function confirmReject() {
    if (!rejectTarget) return;
    const reason = rejectReason.trim();
    if (reason.length < 10) {
      setRejectError(tr("Explique le refus en quelques mots (10 caractères minimum)."));
      return;
    }
    try {
      setRejectBusy(true);
      await reviewRun(rejectTarget.id, false, reason);
      setRejectTarget(null);
    } catch (err) {
      setRejectError(tr(err instanceof Error ? err.message : "Le refus a échoué."));
    } finally {
      setRejectBusy(false);
    }
  }

  // Démarre le tournoi tout de suite : la date de début devient « maintenant ».
  async function startTournamentNow() {
    if (!selectedTournament) return;
    try {
      setActionBusy(true);
      const updated = await tournamentServiceClient.update({
        id: selectedTournament.id,
        title: selectedTournament.title,
        game: selectedTournament.game,
        category: selectedTournament.category,
        startsAt: new Date().toISOString(),
        gameId: selectedTournament.gameId ?? "",
        categoryId: selectedTournament.categoryId ?? "",
        endsAt: selectedTournament.endsAt ?? "",
        description: selectedTournament.description ?? "",
        rules: selectedTournament.rules ?? "",
        authorizedAdminIds: selectedTournament.authorizedAdminIds ?? [],
      });
      const started = updated.tournament;
      if (!started) throw new Error("Le serveur n'a pas renvoyé le tournoi.");
      setSelectedTournament(started);
      setTournaments((current) => current.map((item) => (item.id === started.id ? started : item)));
      setRunMessage(tr("Tournoi démarré : les soumissions de runs sont ouvertes."));
    } catch (err) {
      console.error("Erreur au démarrage :", err);
      setRunMessage(`${tr("Impossible de démarrer le tournoi")} : ${tr(err instanceof Error ? err.message : String(err))}`);
    } finally {
      setActionBusy(false);
    }
  }

  async function deleteSelectedTournament() {
    if (!selectedTournament) return;
    try {
      setActionBusy(true);
      await tournamentServiceClient.delete({ id: selectedTournament.id });
      setTournaments((current) => current.filter((item) => item.id !== selectedTournament.id));
      setSelectedTournament(null);
      setConfirmDelete(false);
      setSection("Tournois");
      await loadTournaments();
    } catch (err) {
      console.error("Erreur de suppression :", err);
      setRunMessage(`${tr("Impossible de supprimer le tournoi")} : ${tr(err instanceof Error ? err.message : String(err))}`);
      setConfirmDelete(false);
    } finally {
      setActionBusy(false);
    }
  }

  const visibleTournaments = tournaments.filter((t) =>
    `${t.title} ${t.game} ${t.category}`
      .toLowerCase()
      .includes(query.toLowerCase())
  );
  // Le Dashboard met en avant les tournois à venir ou en cours ; l'onglet « Tournois » montre tout.
  const listedTournaments =
    section === "Dashboard" ? visibleTournaments.filter((t) => t.status !== "Terminé") : visibleTournaments;

  function getVideoEmbedUrl(value: string): string {
    try {
      const url = new URL(value);
      const host = url.hostname.toLowerCase().replace(/^www\./, "");
      let id = "";
      if (host === "youtu.be") id = url.pathname.split("/").filter(Boolean)[0] ?? "";
      else if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
        id = url.pathname === "/watch" ? url.searchParams.get("v") ?? "" : url.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})/)?.[1] ?? "";
      }
      return /^[\w-]{11}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}?autoplay=1` : value;
    } catch {
      return value;
    }
  }

  async function handleGameChange(selectedGameId: string) {
    const selectedGame = games.find((item) => item.id === selectedGameId);

    setGameId(selectedGameId);
    setGame(selectedGame?.name ?? "");
    setCategoryId("");
    setCategory("");
    setCategories([]);
    setError("");

    if (!selectedGameId) return;

    try {
      setLoadingCategories(true);

      const response = await catalogServiceClient.listCategories({
        gameId: selectedGameId,
        search: "",
      });

      // Ne conserve les catégories que pour le jeu actuellement sélectionné.
      setCategories(response.categories);
    } catch (err) {
      console.error("Erreur de chargement des catégories :", err);
      setError(tr("Impossible de charger les catégories de ce jeu."));
    } finally {
      setLoadingCategories(false);
    }
  }

  function handleCategoryChange(selectedCategoryId: string) {
    const selectedCategory = categories.find(
      (item) => item.id === selectedCategoryId
    );

    setCategoryId(selectedCategoryId);
    setCategory(selectedCategory?.name ?? "");
    // Règlement automatique : on remplit tant que l'admin n'a pas écrit le sien.
    if (selectedCategory && rulesAutoFilled) {
      setRules(communityDefaults.rules || recommendedTemplate(game, selectedCategory.name).build(game, selectedCategory.name));
    }
  }

  function resetCreateForm() {
    setTitle("");
    setGame("");
    setCategory("");
    setGameId("");
    setCategoryId("");
    setStartsAt("");
    setEndsAt("");
    setDescription(communityDefaults.description);
    setRules("");
    setRulesAutoFilled(true);
    setCategories([]);
    setCreateStep(1);
  }

  function openCreateForm() {
    resetCreateForm();
    setError("");
    setCreateOpen(true);
    void loadCatalog();
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!gameId || !categoryId) {
      setError(tr("Sélectionne un jeu et une catégorie du catalogue."));
      return;
    }

    if (!title.trim() || !game.trim() || !category.trim() || !startsAt) {
      setError(tr("Remplis tous les champs avant de créer le tournoi."));
      return;
    }

    const selectedCategory = categories.find(
      (item) => item.id === categoryId
    );

    if (!selectedCategory || selectedCategory.gameId !== gameId) {
      setError(tr("La catégorie sélectionnée ne correspond pas au jeu choisi."));
      return;
    }

    const date = new Date(startsAt);

    if (Number.isNaN(date.getTime())) {
      setError(tr("La date du tournoi est invalide."));
      return;
    }

    if (endsAt && new Date(endsAt).getTime() <= date.getTime()) {
      setError(tr("La date de fin doit être postérieure à la date de début."));
      return;
    }

    try {
      setSaving(true);
      setError("");

      await tournamentServiceClient.create({
        title: title.trim(),
        game: game.trim(),
        category: category.trim(),
        startsAt: date.toISOString(),
        gameId,
        categoryId,
        endsAt: endsAt ? new Date(endsAt).toISOString() : "",
        description: description.trim(),
        rules: rules.trim(),
      });

      resetCreateForm();
      setCreateOpen(false);

      await loadTournaments();
    } catch (err) {
      console.error("Erreur de création du tournoi :", err);
      setError(`${tr("La création a échoué")} : ${tr(err instanceof Error ? err.message : "erreur serveur")}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="speedrun-app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><Icon name="zap" size={22}/></div>
          <div>
            <div className="brand-name">speedrun<span>app</span></div>
            <div className="brand-caption">{tr("Compétition")}</div>
          </div>
        </div>

        <div className="nav-label">{tr("ESPACE COMMUNAUTÉ")}</div>
        <nav>
          {nav.map((item) => (
            <button
              key={item.label}
              className={`nav-item ${section === item.label ? "active" : ""}`}
              onClick={() => { setSection(item.label); if (item.label === "Jeux" || item.label === "Mon espace") void loadCatalog(); }}
            >
              <Icon name={item.icon}/>
              <span>{tr(item.label)}</span>
              {item.label === "Tournois" && <small>{tournaments.length}</small>}
            </button>
          ))}
        </nav>

        {isAdmin && <button className={`nav-item ${section === "Administration" ? "active" : ""}`} onClick={() => setSection("Administration")}>
          <Icon name="more"/><span>{tr("Administration")}</span>
        </button>}
        {isAdmin && <button className={`nav-item ${section === "Boîte de réception" ? "active" : ""}`} onClick={() => { setSection("Boîte de réception"); void loadNotifications(); }}>
          <Icon name="bell"/><span>{tr("Boîte de réception")}</span>
          {notificationItems.filter((n) => n.kind === "category_suggestion" && !n.read).length > 0 && <small>{notificationItems.filter((n) => n.kind === "category_suggestion" && !n.read).length}</small>}
        </button>}
        {isAdmin && <button className={`nav-item ${section === "Gestion du catalogue" ? "active" : ""}`} onClick={() => { setSection("Gestion du catalogue"); void loadCatalog(); }}>
          <Icon name="game"/><span>{tr("Gestion du catalogue")}</span>
        </button>}

        <div className="side-separator"/>
        <div className="nav-label">{tr("RACCOURCIS")}</div>
        {isAdmin && (
          <button
            className="nav-item"
            onClick={openCreateForm}
          >
            <span className="mini-plus"><Icon name="plus" size={15}/></span>
            <span>{tr("Créer un tournoi")}</span>
          </button>
        )}
        <div className="sidebar-bottom">
          <div className="online"><i/> {tr("Connexion au serveur")}</div>
          <div className="profile">
            <div className="profile-avatar">{initialsOf(currentUserName || "?")}</div>
            <div><b>{currentUserName || tr("Membre")}</b><span>{isAdmin ? tr("Administrateur") : tr("Membre")}</span></div>
            <button aria-label={tr("Ouvrir mon espace")} onClick={() => setSection("Mon espace")}><Icon name="more"/></button>
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="crumb">SpeedrunApp <span>/</span> <b>{tr(section)}</b></div>
          <div className="top-actions">
            <label className="language-select">
              <span>{tr("Langue")}</span>
              <select aria-label={tr("Langue")} value={languageChoice} onChange={(e) => setLanguageChoice(e.target.value as LanguageChoice)}>
                <option value="auto">{tr("Automatique (Root)")}</option>
                <option value="en">English</option>
                <option value="fr">Français</option>
                <option value="es">Español</option>
              </select>
            </label>
            <label className="search">
              <Icon name="search" size={17}/>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={tr("Rechercher un tournoi…")}
              />
              <kbd>⌘ K</kbd>
            </label>
            <div className="notification-wrap">
              <button
                className="icon-btn"
                aria-label={tr("Notifications")}
                onClick={() => setNotifications(!notifications)}
              >
                <Icon name="bell"/>{unreadCount > 0 && <i/>}
              </button>
              {notifications && (
                <div className="notification-pop">
                  <div className="notification-head">
                    <b>{tr("Notifications")}</b>
                    {unreadCount > 0 && <button className="link-btn" type="button" onClick={() => void markNotificationsRead([], true)}>{tr("Tout marquer comme lu")}</button>}
                  </div>
                  {notificationItems.length ? (
                    <div className="notification-list">
                      {notificationItems.map((item) => (
                        <button key={item.id} type="button" className={`notification-item ${item.read ? "" : "unread"} ${item.kind}`} onClick={() => openNotification(item)}>
                          <b>{notificationText(item).title}</b>
                          <span>{notificationText(item).body}</span>
                          <small>{new Date(item.createdAt).toLocaleString(locale(), { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</small>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p>{tr("Tu es à jour ! Les runs, validations et démarrages de tournois apparaîtront ici.")}</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {section === "Dashboard" || section === "Tournois" ? (
          <div className="page">
            <section className="welcome">
              <div>
                <div className="eyebrow"><i/> {tr("TON ESPACE SPEEDRUN")}</div>
                <h1>
                  {section === "Dashboard"
                    ? <>{tr("Prêt à battre des")} <em>{tr("records")}</em>{getLanguage() === "fr" ? " ?" : "?"}</>
                    : <>{tr("Tous les")} <em>{tr("tournois")}</em></>}
                </h1>
                <p>
                  {section === "Dashboard"
                    ? tr("Retrouve l’activité de ta communauté et les prochains défis.")
                    : tr("Retrouve les tournois enregistrés pour ta communauté.")}
                </p>
              </div>
              {isAdmin && (
                <button
                  className="primary"
                  onClick={openCreateForm}
                >
                  <Icon name="plus"/> {tr("Créer un tournoi")}
                </button>
              )}
            </section>

            {section === "Dashboard" && (
              <section className="stats">
                <Stat icon="trophy" label="Tournois" value={String(tournaments.length).padStart(2, "0")} change={`${tournaments.filter((t) => t.status === "En cours").length} ${tr("En cours")} · ${tournaments.filter((t) => t.status === "À venir").length} ${tr("À venir")}`} tone="purple"/>
                <Stat icon="users" label="Inscriptions" value={String(tournaments.reduce((sum, t) => sum + t.entrants, 0))} change={`${globalStats?.runners ?? 0} ${tr("runner(s) classé(s)")}`} tone="green"/>
                <Stat icon="zap" label="Runs validées" value={String(globalStats?.approved ?? 0).padStart(2, "0")} change={`${globalStats?.pending ?? 0} ${tr("en attente de validation")}`} tone="orange"/>
                <Stat icon="game" label="Jeux au catalogue" value={String(games.length).padStart(2, "0")} change={tr("Jeux approuvés")} tone="blue"/>
              </section>
            )}

            <section className="main-grid single">
              <article className="panel">
                <div className="panel-head">
                  <div>
                    <div className="kicker">
                      {section === "Dashboard" ? tr("À NE PAS MANQUER") : tr("COMMUNAUTÉ")}
                    </div>
                    <h2>
                      {section === "Dashboard" ? tr("Prochains tournois") : tr("Tournois")}
                      {" "}<small>{String(tournaments.length).padStart(2, "0")}</small>
                    </h2>
                  </div>
                  <button className="link-btn" onClick={() => setSection("Tournois")}>
                    {tr("Tout voir")} <Icon name="arrow" size={15}/>
                  </button>
                </div>

                <div className="tournament-list">
                  {loading ? (
                    <p className="empty">{tr("Chargement des tournois…")}</p>
                  ) : error && tournaments.length === 0 ? (
                    <div className="empty">
                      <p>{error}</p>
                      <button className="link-btn" onClick={() => void loadTournaments()}>
                        {tr("Réessayer")} <Icon name="arrow" size={15}/>
                      </button>
                    </div>
                  ) : listedTournaments.length ? (
                    listedTournaments.map((t) => {
                      const code = t.game
                        .split(/\s+/)
                        .map((part) => part[0] ?? "")
                        .join("")
                        .slice(0, 2)
                        .toUpperCase();

                      return (
                        <div className="tournament tournament-open" role="button" tabIndex={0} key={t.id} onClick={() => void openTournament(t)} onKeyDown={(e) => { if (e.key === "Enter") void openTournament(t); }}>
                          <div className="game-icon purple">{code}</div>
                          <div className="tournament-info">
                            <b>{t.title}</b>
                            <div className="meta">{t.game} <span>·</span> {t.category}</div>
                            <div className="tournament-foot">
                              <span className="date">
                                <Icon name="calendar" size={13}/>
                                {formatTournamentDate(t.startsAt)}
                              </span>
                              <span className="status"><i/>{tr(t.status)}</span>
                            </div>
                          </div>
                          {joinedTournamentIds.includes(t.id) ? (
                            <span className="joined-badge">{tr("✓ Inscrit")}</span>
                          ) : t.status !== "Terminé" ? (
                            <button className="primary join-btn" type="button" disabled={joiningId === t.id} onClick={(e) => { e.stopPropagation(); void joinFromList(t); }}>
                              {joiningId === t.id ? tr("Inscription…") : tr("Participer")}
                            </button>
                          ) : null}
                          <div className="entrants">
                            <Icon name="users" size={15}/><b>{t.entrants}</b>
                          </div>
                          <Icon name="arrow" size={16}/>
                        </div>
                      );
                    })
                  ) : (
                    <p className="empty">
                      {query
                        ? `${tr("Aucun tournoi ne correspond à")} « ${query} ».`
                        : tr("Aucun tournoi pour le moment. Crée le premier !")}
                    </p>
                  )}
                </div>

                <button className="panel-footer" onClick={() => setSection("Tournois")}>
                  {tr("Explorer tous les tournois")} <Icon name="arrow" size={15}/>
                </button>
              </article>

            </section>

            <footer className="page-footer">
              <span>SpeedrunApp <b>·</b> {tr("Communauté, compétition, records.")}</span>
              <span>{tr("Fait pour les chasseurs de PB")} <em>♥</em></span>
            </footer>
          </div>
        ) : section === "Suggestions" ? (
          <FeedbackPanel />
        ) : section === "Boîte de réception" && isAdmin ? (
          <AdminInbox messages={notificationItems} onRead={(ids) => void markNotificationsRead(ids)} onRefresh={() => void loadNotifications()} />
        ) : section === "Gestion du catalogue" && isAdmin ? (
          <CatalogEditor games={games} onChanged={() => void loadCatalog()} />
        ) : section === "Mon espace" || (section === "Administration" && isAdmin) ? (
          <WorkspacePanel
            key={section}
            mode={section === "Administration" ? "admin" : "personal"}
            games={games}
            categoriesByGame={categoriesByGame}
            onDefaultsSaved={setCommunityDefaults}
            onOpen={(id) => {
              const tournament = tournaments.find((t) => t.id === id);
              if (tournament) void openTournament(tournament);
            }}
          />
        ) : section === "Jeux" ? (
          <div className="page games-page">
            <section className="welcome">
              <div>
                <div className="eyebrow"><i/> {tr("CATALOGUE COMMUNAUTAIRE")}</div>
                <h1>{tr("Explore les")} <em>{tr("jeux")}</em></h1>
                <p>{tr("Tous les jeux avec leurs catégories. Clique sur une catégorie pour voir les tournois associés.")}</p>
              </div>
            </section>
            {loadingGames ? <p className="empty">{tr("Chargement des jeux…")}</p> : (
              <div className="games-catalog">
                {games.map((item) => {
                  const cats = categoriesByGame[item.id] ?? [];
                  const total = tournaments.filter((t) => t.gameId === item.id).length;
                  const gameActive = browseGame?.id === item.id;
                  return (
                    <article className={`panel game-block ${gameActive ? "active" : ""}`} key={item.id}>
                      <div className="game-block-head">
                        <span className="game-card-icon"><Icon name="game" size={25}/></span>
                        <div className="game-block-title"><b>{item.name}</b><small>{cats.length} {tr(cats.length === 1 ? "catégorie" : "catégories")} · {total} {tr(total === 1 ? "tournoi" : "tournois")}</small></div>
                        <button className={`chip ${gameActive && !browseCategoryId ? "selected" : ""}`} onClick={() => { setBrowseGame(item); setBrowseCategoryId(""); }}>{tr("Tous les tournois")}</button>
                      </div>
                      <div className="chip-row">
                        {cats.map((c) => {
                          const n = tournaments.filter((t) => t.gameId === item.id && t.categoryId === c.id).length;
                          return (
                            <button key={c.id} className={`chip ${gameActive && browseCategoryId === c.id ? "selected" : ""}`} onClick={() => { setBrowseGame(item); setBrowseCategoryId(c.id); }}>
                              {c.name} <small>{n}</small>
                            </button>
                          );
                        })}
                        {!cats.length && <span className="empty-inline">{tr("Aucune catégorie approuvée.")}</span>}
                      </div>
                    </article>
                  );
                })}
                {!games.length && <p className="empty">{tr("Aucun jeu approuvé dans le catalogue pour le moment.")}</p>}
              </div>
            )}
            <section className="panel games-tournaments-panel">
              {browseGame ? (() => {
                const selectedCategory = (categoriesByGame[browseGame.id] ?? []).find((c) => c.id === browseCategoryId);
                const matching = tournaments.filter((t) => t.gameId === browseGame.id && (!browseCategoryId || t.categoryId === browseCategoryId));
                return (
                  <>
                    <div className="panel-head"><div><div className="kicker">{tr("TOURNOIS ·")} {browseGame.name.toUpperCase()}</div><h2>{selectedCategory ? selectedCategory.name : tr("Toutes les catégories")} <small>{String(matching.length).padStart(2, "0")}</small></h2></div></div>
                    <div className="tournament-list">
                      {matching.map((t) => (
                        <button className="tournament tournament-open" key={t.id} onClick={() => void openTournament(t)}>
                          <div className="game-icon purple">{initialsOf(browseGame.name)}</div>
                          <div className="tournament-info"><b>{t.title}</b><div className="meta">{t.category}</div><div className="tournament-foot"><span className="date"><Icon name="calendar" size={13}/>{formatTournamentDate(t.startsAt)}</span><span className="status"><i/>{tr(t.status)}</span></div></div>
                          <div className="entrants"><Icon name="users" size={15}/><b>{t.entrants}</b></div><Icon name="arrow" size={16}/>
                        </button>
                      ))}
                      {!matching.length && <p className="empty">{tr("Aucun tournoi pour cette sélection pour le moment.")}</p>}
                    </div>
                  </>
                );
              })() : <p className="empty">{tr("Sélectionne un jeu ou une catégorie ci-dessus pour afficher ses tournois.")}</p>}
            </section>
          </div>
        ) : section === "Détail tournoi" && selectedTournament ? (
          <div className="page tournament-detail-page">
            <button className="link-btn" onClick={() => setSection("Tournois")}>{tr("← Retour aux tournois")}</button>
            <section className="tournament-hero panel">
              <div className="eyebrow"><i/> {tr("TOURNOI COMMUNAUTAIRE ·")} {tr(selectedTournament.status)}</div>
              <h1>{selectedTournament.title}</h1>
              <p>{selectedTournament.game} <span>·</span> {selectedTournament.category}</p>
              {selectedTournament.description && <p>{selectedTournament.description}</p>}
              <div className="detail-dates">
                <span><Icon name="calendar" size={15}/> {tr("Début :")} {formatTournamentDate(selectedTournament.startsAt)}</span>
                <span><Icon name="clock" size={15}/> {tr("Fin :")} {selectedTournament.endsAt ? formatTournamentDate(selectedTournament.endsAt) : tr("Non définie")}</span>
                <span><Icon name="users" size={15}/> {selectedTournament.entrants} {tr("participant(s)")}</span>
              </div>
              <div className="detail-stats">
                <div className="detail-stat"><b>{selectedTournament.entrants}</b><span>{tr("Participants")}</span></div>
                <div className="detail-stat"><b>{detailStats?.approved ?? 0}</b><span>{tr("Runs validées")}</span></div>
                <div className="detail-stat"><b>{detailStats?.pending ?? 0}</b><span>{tr("En attente")}</span></div>
                <div className="detail-stat"><b>{detailStats?.bestTime || "—"}</b><span>{tr("Meilleur temps")}</span></div>
              </div>
            </section>
            <div className="detail-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={detailTab === "overview"} className={`chip ${detailTab === "overview" ? "selected" : ""}`} onClick={() => setDetailTab("overview")}>{tr("Tournoi")}</button>
              <button type="button" role="tab" aria-selected={detailTab === "stats"} className={`chip ${detailTab === "stats" ? "selected" : ""}`} onClick={() => setDetailTab("stats")}>{tr("Statistiques")}</button>
            </div>
            {detailTab === "stats" ? (
              <TournamentStatsView timeline={timeline} startsAt={selectedTournament.startsAt} endsAt={selectedTournament.endsAt} />
            ) : (
            <>
            <section className="detail-grid">
              <article className="panel">
                <div className="panel-head"><div><div className="kicker">{tr("PARTICIPATION")}</div><h2>{tr("Soumettre une run")}</h2></div></div>
                <p className="detail-help">{tr("Entre ton temps (format 12:34.567 ou 1:02:03) et ajoute une preuve : lien YouTube ou fichier vidéo. La run sera vérifiée par un modérateur avant d'être classée.")}</p>
                <form className="detail-form" onSubmit={submitRun}>
                  <label>{tr("Temps réalisé")}<input value={runTime} onChange={(e) => setRunTime(e.target.value)} placeholder="12:34.567" pattern="^(?:\d{1,3}:)?[0-5]?\d:[0-5]\d(?:\.\d{1,3})?$" title={tr("Format : mm:ss.xxx ou h:mm:ss")} required /></label>
                  <label>{tr("Lien vidéo YouTube (facultatif si tu ajoutes un fichier)")}<input type="url" value={runVideoUrl} onChange={(e) => { setRunVideoUrl(e.target.value); setRunVideoUploadToken(""); }} placeholder="https://youtu.be/ID ou youtube.com/watch?v=…" required={!runVideoUploadToken} /></label>
                  <div className="video-upload-row"><button className="secondary-action" type="button" disabled={videoUploading} onClick={() => void chooseRunVideo()}>{videoUploading ? tr("Sélection…") : tr("Choisir un fichier vidéo dans Root")}</button>{runVideoUploadToken && <span className="video-upload-success">{tr("✓ Fichier prêt à envoyer")}</span>}</div>
                  {runVideoUrl && <button className="video-preview-link" type="button" onClick={() => setVideoModalUrl(runVideoUrl)}>{tr("▶ Prévisualiser la vidéo")}</button>}
                  <button className="primary" type="submit" disabled={runSaving}>{runSaving ? tr("Envoi…") : tr("Envoyer ma run")} <Icon name="arrow" size={16}/></button>
                </form>
                {runMessage && <p className="detail-feedback" role="status">{runMessage}</p>}
                {isJoined && <p className="detail-feedback joined-feedback">{tr("✓ Tu participes à ce tournoi.")}</p>}
              </article>
              <article className="panel">
                <div className="panel-head"><div><div className="kicker">{tr("RÈGLEMENT")}</div><h2>{tr("Règles du tournoi")}</h2></div></div>
                <p className="rules-copy">{selectedTournament.rules || tr("Aucun règlement personnalisé n'a été ajouté. Les runs doivent respecter les règles de la catégorie sélectionnée.")}</p>
                <div className="detail-info-row"><span>{tr("Catégorie")}</span><b>{selectedTournament.category}</b></div>
                <div className="detail-info-row"><span>{tr("Preuve requise")}</span><b>{tr("YouTube ou fichier vidéo")}</b></div>
                <div className="detail-info-row"><span>{tr("Validation")}</span><b>{tr("Modération humaine")}</b></div>
              </article>
            </section>
            <section className="panel leaderboard detail-leaderboard">
              <div className="panel-head"><div><div className="kicker">{tr("MEILLEURS TEMPS VALIDÉS")}</div><h2>{tr("Classement du tournoi")}</h2></div><span className="live"><i/> {tr("ACTUALISÉ")}</span></div>
              {approvedRuns.length ? (
                <div className="detail-run-list">
                  {[...approvedRuns].sort((a, b) => runTimeToMilliseconds(a.time) - runTimeToMilliseconds(b.time)).map((run, index) => (
                    <div className="detail-run-row" key={run.id}>
                      <b className="detail-rank">#{index + 1}</b><span className="detail-run-user">{nameOf(run.userId)}</span><strong>{run.time}</strong><button className="video-preview-link" type="button" onClick={() => { setVideoModalRunId(run.id); setVideoModalUrl(run.videoUrl); }}>{tr("▶ Voir la vidéo")}</button>
                    </div>
                  ))}
                </div>
              ) : <p className="empty">{tr("Aucune run validée pour le moment. Sois le premier à entrer dans le classement !")}</p>}
            </section>
            {canModerate && (
            <section className="panel">
              <div className="panel-head"><div><div className="kicker">{tr("MODÉRATION")}</div><h2>{tr("Soumissions en attente")}</h2></div><span className="panel-count">{pendingRuns.length}</span></div>
              {pendingRuns.length ? pendingRuns.map((run) => (
                <div className="pending-run" key={run.id}>
                  <div><b>{nameOf(run.userId)}</b><span>{run.time} · <button className="video-preview-link" type="button" onClick={() => { setVideoModalRunId(run.id); setVideoModalUrl(run.videoUrl); }}>{tr("▶ Ouvrir la vidéo")}</button></span></div>
                  <input aria-label={tr("Commentaire de modération")} value={moderatorComment[run.id] ?? ""} onChange={(e) => setModeratorComment((current) => ({ ...current, [run.id]: e.target.value }))} placeholder={tr("Commentaire (facultatif)")} />
                  <div className="pending-actions"><button className="danger-action" onClick={() => openReject(run)}>{tr("Refuser")}</button><button className="primary" onClick={() => void reviewRun(run.id, true)}>{tr("Valider")}</button></div>
                </div>
              )) : <p className="empty">{tr("Aucune soumission en attente.")}</p>}
            </section>
            )}
            {isAdmin && (
            <section className="panel">
              <div className="panel-head"><div><div className="kicker">{tr("ADMINISTRATION")}</div><h2>{tr("Paramètres du tournoi")}</h2></div></div>
              <p className="detail-help">{tr("Les identifiants ajoutés ici pourront modérer les runs de ce tournoi, même si ces personnes participent elles-mêmes à la compétition. Seul un administrateur de la communauté peut modifier cette liste et les dates.")}</p>
              <div className="admin-actions">
                {selectedTournament.status === "À venir" && (
                  <button className="primary" type="button" disabled={actionBusy} onClick={() => void startTournamentNow()}>{tr("▶ Démarrer maintenant")}</button>
                )}
                {!confirmDelete ? (
                  <button className="danger-action" type="button" onClick={() => setConfirmDelete(true)}>{tr("Supprimer le tournoi")}</button>
                ) : (
                  <span className="confirm-delete">
                    <b>{tr("Supprimer définitivement ce tournoi et toutes ses runs ?")}</b>
                    <button className="danger-action" type="button" disabled={actionBusy} onClick={() => void deleteSelectedTournament()}>{actionBusy ? tr("Suppression…") : tr("Oui, supprimer")}</button>
                    <button className="secondary-action" type="button" disabled={actionBusy} onClick={() => setConfirmDelete(false)}>{tr("Annuler")}</button>
                  </span>
                )}
              </div>
              <form className="detail-form settings-form" onSubmit={saveTournamentSettings}>
                <label>{tr("Date et heure de fin")}<input type="datetime-local" value={endDateInput} onChange={(e) => setEndDateInput(e.target.value)} /></label>
                <label>{tr("Description")}<textarea rows={2} value={descriptionInput} onChange={(e) => setDescriptionInput(e.target.value)} /></label>
                <RuleTemplatePicker game={selectedTournament.game} category={selectedTournament.category} onPick={setRulesInput} />
                <label>{tr("Règlement")}<textarea rows={8} value={rulesInput} onChange={(e) => setRulesInput(e.target.value)} /></label>
                <div className="member-field"><span>{tr("Modérateurs autorisés pour ce tournoi")}</span><MemberPicker members={members} value={moderatorIds} onChange={setModeratorIds} loading={membersLoading} /></div>
                <button className="primary" type="submit" disabled={settingsSaving}>{settingsSaving ? tr("Enregistrement…") : tr("Enregistrer les paramètres")}</button>
              </form>
            </section>
            )}
            </>
            )}
          </div>
        ) : (
          <div className="page placeholder-page">
            <div className="eyebrow"><i/> {tr("ESPACE COMMUNAUTÉ")}</div>
            <h1>{section}</h1>
            <p>{tr("Cette section sera construite après le Dashboard.")}</p>
            <div className="panel placeholder">
              <div className="placeholder-icon">
                <Icon name={nav.find((n) => n.label === section)?.icon ?? "grid"} size={25}/>
              </div>
              <h2>{tr("On prépare la suite")}</h2>
              <p>{tr("Le Dashboard et la liste des tournois sont en place.")}</p>
              <button className="primary" onClick={() => setSection("Dashboard")}>
                {tr("Retour au Dashboard")} <Icon name="arrow" size={16}/>
              </button>
            </div>
          </div>
        )}
      </main>

      {videoModalUrl && <div className="modal-backdrop video-modal-backdrop" role="presentation" onClick={() => setVideoModalUrl("")}><section className="modal video-modal" role="dialog" aria-modal="true" aria-label={tr("Lecture de la vidéo")} onClick={(event) => event.stopPropagation()}><button className="modal-close" type="button" aria-label={tr("Fermer")} onClick={() => setVideoModalUrl("")}>×</button><div className="kicker">{tr("PREUVE VIDÉO")}</div><h2>{tr("Vidéo de la run")}</h2>{getVideoEmbedUrl(videoModalUrl).includes("youtube-nocookie.com/embed/") ? (
        <div className="video-frame video-external">
          <p>{tr("Root n'autorise pas l'intégration de YouTube dans une application : la vidéo s'ouvre dans un nouvel onglet.")}</p>
          <a className="video-open-btn" href={videoModalUrl} target="_blank" rel="noreferrer">{tr("▶ Regarder sur YouTube ↗")}</a>
        </div>
      ) : (
        <>
          <div className="video-frame">{playbackUrl ? <RootVideoPlayer key={playbackUrl} runId={videoModalRunId} manifestUrl={playbackUrl} onFailed={() => setVideoFailed(true)} /> : <p className="video-loading">{tr("Chargement de la vidéo…")}</p>}</div>
          {videoFailed && <p className="video-error">{tr("Impossible de lire cette vidéo. Si elle vient d'être envoyée, Root la traite peut-être encore : réessaie dans quelques minutes.")}</p>}
        </>
      )}</section></div>}
      {rejectTarget && (
        <div className="modal-backdrop" role="presentation">
          <section className="modal reject-modal" role="dialog" aria-modal="true" aria-labelledby="reject-title">
            <button className="modal-close" type="button" aria-label={tr("Fermer")} onClick={() => setRejectTarget(null)}>×</button>
            <div className="kicker">{tr("REFUS D'UNE RUN")}</div>
            <h2 id="reject-title">{tr("Pourquoi refuser cette run ?")}</h2>
            <p className="detail-help">{nameOf(rejectTarget.userId)} · {rejectTarget.time}{tr(". Cette explication sera envoyée au joueur dans ses notifications.")}</p>
            <div className="chip-row">
              {["Vidéo illisible ou coupée", "Le temps ne correspond pas à la vidéo", "Règles du tournoi non respectées", "Preuve incomplète"].map((reason) => (
                <button key={reason} type="button" className="chip" onClick={() => setRejectReason((current) => (current ? `${current}\n${reason}` : reason))}>{reason}</button>
              ))}
            </div>
            <label className="reject-field">{tr("Raison détaillée")}
              <textarea value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} rows={5} maxLength={500} placeholder={tr("Explique ce qui pose problème (ex. à partir de 12:40, le timer n'est plus visible).")} />
            </label>
            {rejectError && <p className="form-error">{rejectError}</p>}
            <div className="create-step-actions">
              <button className="secondary-action" type="button" disabled={rejectBusy} onClick={() => setRejectTarget(null)}>{tr("Annuler")}</button>
              <button className="danger-action" type="button" disabled={rejectBusy} onClick={() => void confirmReject()}>{rejectBusy ? tr("Envoi…") : tr("Refuser la run")}</button>
            </div>
          </section>
        </div>
      )}
      {joinPromptOpen && selectedTournament && <div className="modal-backdrop" role="presentation"><section className="modal join-modal" role="dialog" aria-modal="true" aria-labelledby="join-title"><button className="modal-close" type="button" aria-label={tr("Fermer")} onClick={() => setJoinPromptOpen(false)}>×</button><div className="modal-symbol"><Icon name="users" size={24}/></div><div className="kicker">{tr("PARTICIPATION")}</div><h2 id="join-title">{tr("Rejoindre le tournoi ?")}</h2><p>{tr("Tu ne participes pas encore à «")} {selectedTournament.title} {tr("». Rejoins le tournoi pour enregistrer ta participation et envoyer ta run.")}</p><button className="primary modal-action" type="button" disabled={joinSaving} onClick={() => void joinTournamentAndSubmit()}>{joinSaving ? tr("Inscription…") : tr("Rejoindre et envoyer ma run")} <Icon name="arrow" size={16}/></button><button className="secondary-action modal-cancel" type="button" disabled={joinSaving} onClick={() => setJoinPromptOpen(false)}>{tr("Pas maintenant")}</button></section></div>}

      {createOpen && (
        <div
          className="modal-backdrop"
          onClick={() => !saving && setCreateOpen(false)}
        >
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              className="modal-close"
              onClick={() => setCreateOpen(false)}
              disabled={saving}
              aria-label={tr("Fermer")}
            >
              ×
            </button>

            <div className="modal-symbol"><Icon name="trophy" size={24}/></div>
            <div className="kicker">{tr("NOUVEL ÉVÉNEMENT")}</div>
            <h2 id="modal-title">{tr("Créer un tournoi")}</h2>

            <form onSubmit={handleCreate} className="tournament-form">
              <div className="create-progress" aria-label={`Étape ${createStep} sur 3`}>
                {[1, 2, 3].map((step) => (
                  <div className={`create-progress-step ${createStep >= step ? "active" : ""}`} key={step}>
                    <span>{step}</span>
                    <small>{step === 1 ? tr("Jeu") : step === 2 ? tr("Catégorie") : tr("Détails")}</small>
                  </div>
                ))}
              </div>

              {createStep === 1 && (
                <div className="create-step">
                  <div className="create-step-heading">
                    <span>{tr("ÉTAPE 01")}</span>
                    <h3>{tr("Quel jeu veux-tu mettre à l’honneur ?")}</h3>
                    <p>{tr("Choisis d’abord le jeu. Nous afficherons uniquement ses catégories compatibles.")}</p>
                  </div>
                  <label>
                    {tr("Jeu")}
                    <select
                      value={gameId}
                      onChange={(event) => void handleGameChange(event.target.value)}
                      required
                      disabled={loadingGames || saving}
                    >
                      <option value="">{loadingGames ? tr("Chargement des jeux…") : tr("Sélectionner un jeu")}</option>
                      {games.map((item) => (
                        <option key={item.id} value={item.id}>{item.name}</option>
                      ))}
                    </select>
                  </label>
                  {gameId && <div className="selection-summary"><Icon name="game" size={16}/><span><b>{game}</b><small>{tr("Jeu sélectionné")}</small></span></div>}
                  <button className="primary modal-action" type="button" disabled={!gameId || loadingCategories} onClick={() => setCreateStep(2)}>
                    {tr("Continuer vers les catégories")} <Icon name="arrow" size={16}/>
                  </button>
                </div>
              )}

              {createStep === 2 && (
                <div className="create-step">
                  <div className="create-step-heading">
                    <span>{tr("ÉTAPE 02 ·")} {game.toUpperCase()}</span>
                    <h3>{tr("Quelle catégorie ?")}</h3>
                    <p>{tr("Les catégories proposées correspondent au jeu sélectionné.")}</p>
                  </div>
                  {loadingCategories ? <p className="empty">{tr("Chargement des catégories…")}</p> : (
                    <div className="category-choice-list">
                      {categories.map((item) => (
                        <button
                          className={`category-choice ${categoryId === item.id ? "selected" : ""}`}
                          type="button"
                          key={item.id}
                          onClick={() => handleCategoryChange(item.id)}
                        >
                          <span className="category-choice-icon"><Icon name="trophy" size={17}/></span>
                          <span><b>{item.name}</b><small>{tr("Catégorie officielle du catalogue")}</small></span>
                          <span className="category-choice-check">{categoryId === item.id ? "✓" : ""}</span>
                        </button>
                      ))}
                      {!categories.length && <p className="empty">{tr("Aucune catégorie approuvée pour ce jeu pour le moment.")}</p>}
                    </div>
                  )}
                  <div className="create-step-actions">
                    <button className="secondary-action" type="button" onClick={() => setCreateStep(1)}>{tr("Retour")}</button>
                    <button className="primary" type="button" disabled={!categoryId} onClick={() => setCreateStep(3)}>
                      {tr("Continuer")} <Icon name="arrow" size={16}/>
                    </button>
                  </div>
                </div>
              )}

              {createStep === 3 && (
                <div className="create-step">
                  <div className="create-step-heading">
                    <span>{tr("ÉTAPE 03 · FINALISATION")}</span>
                    <h3>{tr("Configure ton tournoi")}</h3>
                    <p>{tr("Donne-lui un nom et définis sa date de lancement.")}</p>
                  </div>
                  <div className="selected-game-line"><Icon name="game" size={16}/><b>{game}</b><span>·</span>{category}<button type="button" onClick={() => setCreateStep(2)}>{tr("Modifier")}</button></div>
                  <label>
                    {tr("Nom du tournoi")}
                    <input
                      value={title}
                      onChange={(event) => setTitle(event.target.value)}
                      placeholder={`${game} — ${category} Weekly`}
                      maxLength={80}
                      required
                    />
                  </label>
                  <label>
                    {tr("Date et heure de début")}
                    <input
                      type="datetime-local"
                      value={startsAt}
                      onChange={(event) => setStartsAt(event.target.value)}
                      required
                    />
                  </label>
                  <label>{tr("Date et heure de fin (facultatif)")}<input type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} /></label>
                  <label>{tr("Description")}<textarea rows={2} value={description} onChange={(event) => setDescription(event.target.value)} placeholder={tr("Présente le défi aux participants…")} /></label>
                  <RuleTemplatePicker game={game} category={category} onPick={(text) => { setRules(text); setRulesAutoFilled(true); }} />
                  <label>{tr("Règlement")}<textarea rows={6} value={rules} onChange={(event) => { setRules(event.target.value); setRulesAutoFilled(false); }} placeholder={tr("Règles, glitches autorisés, paramètres…")} /></label>
                  {error && <p className="form-error" role="alert">{error}</p>}
                  <div className="create-step-actions">
                    <button className="secondary-action" type="button" onClick={() => setCreateStep(2)} disabled={saving}>{tr("Retour")}</button>
                    <button className="primary" type="submit" disabled={saving}>
                      {saving ? tr("Création…") : tr("Créer le tournoi")} <Icon name="trophy" size={16}/>
                    </button>
                  </div>
                </div>
              )}
              {error && createStep !== 3 && <p className="form-error" role="alert">{error}</p>}
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
