import { t as tr, locale } from "./i18n";
import { useEffect, useState } from "react";
import { workspaceServiceClient } from "@speedruncompetition/gen-client";
import type { CommunityDefaults, PersonalTournament, UserPreferences } from "@speedruncompetition/gen-shared";

type Category = { id: string; name: string };
type Game = { id: string; name: string };
const statusLabels: Record<string, string> = { approved: "Validée", pending: "En attente", rejected: "Refusée" };

function preciseTime(ms: number): string {
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor(ms / 1000) % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}.${String(Math.round(ms) % 1000).padStart(3, "0")}`;
}

function RunChart({ item }: { item: PersonalTournament }) {
  const runs = item.runs.filter((r) => r.status === "approved");
  if (!runs.length) return <p className="empty">{tr("Aucune run validée pour tracer ta progression.")}</p>;
  const values = runs.map((r) => r.timeMs);
  const min = Math.min(...values), max = Math.max(...values);
  const span = Math.max(max - min, 1000);
  const x = (i: number) => runs.length === 1 ? 330 : 85 + i * 510 / (runs.length - 1);
  const y = (v: number) => 24 + (v - min) / span * 135;
  return (
    <div className="personal-chart">
      <p className="detail-help">{tr("Runs validées, dans l’ordre des soumissions. Un temps plus bas est meilleur.")}</p>
      <svg viewBox="0 0 640 195" role="img" aria-label={tr("Évolution de tes temps validés")}>
        {[0, 0.5, 1].map((t) => <g key={t}>
          <line x1="85" x2="610" y1={24 + t * 135} y2={24 + t * 135} stroke="#303846" />
          <text x="78" y={28 + t * 135} textAnchor="end" fill="#a5afbf" fontSize="11">{preciseTime(min + t * span)}</text>
        </g>)}
        <polyline points={runs.map((r, i) => `${x(i)},${y(r.timeMs)}`).join(" ")} fill="none" stroke="#719aff" strokeWidth="2.5" />
        {runs.map((r, i) => <g key={r.id}>
          <circle cx={x(i)} cy={y(r.timeMs)} r="4" fill="#90aeff"><title>{`${r.time} · ${new Date(r.submittedAt).toLocaleDateString(locale())}`}</title></circle>
          {(i % Math.max(1, Math.ceil(runs.length / 7)) === 0) && <text x={x(i)} y="183" fill="#a5afbf" fontSize="11" textAnchor="middle">{new Date(r.submittedAt).toLocaleDateString(locale(), { day: "2-digit", month: "short" })}</text>}
        </g>)}
      </svg>
    </div>
  );
}

export function WorkspacePanel({ mode, games, categoriesByGame, onOpen, onDefaultsSaved }: {
  mode: "personal" | "admin";
  games: Game[];
  categoriesByGame: Record<string, Category[]>;
  onOpen: (id: string) => void;
  onDefaultsSaved: (defaults: CommunityDefaults) => void;
}) {
  const [tab, setTab] = useState<"stats" | "preferences">("stats");
  const [items, setItems] = useState<PersonalTournament[]>([]);
  const [selected, setSelected] = useState("");
  const [prefs, setPrefs] = useState<UserPreferences>({ categoryIds: [], categoryNotifications: false });
  const [defaults, setDefaults] = useState<CommunityDefaults>({ rules: "", description: "" });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setMessage("");
    const load = mode === "admin"
      ? workspaceServiceClient.getDefaults({}).then((r) => { if (active && r.defaults) setDefaults(r.defaults); })
      : Promise.all([workspaceServiceClient.personalStats({}), workspaceServiceClient.getPreferences({})]).then(([stats, p]) => {
          if (!active) return;
          setItems(stats.tournaments);
          setSelected(stats.tournaments[0]?.tournament?.id ?? "");
          if (p.preferences) setPrefs(p.preferences);
        });
    void load.catch(() => { if (active) setError(tr("Impossible de charger cet espace.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [mode]);

  async function save() {
    setBusy(true); setError(""); setMessage("");
    try {
      if (mode === "admin") {
        const result = await workspaceServiceClient.saveDefaults({ defaults });
        if (result.defaults) { setDefaults(result.defaults); onDefaultsSaved(result.defaults); }
      } else {
        const result = await workspaceServiceClient.savePreferences({ preferences: prefs });
        if (result.preferences) setPrefs(result.preferences);
      }
      setMessage(tr("Modifications enregistrées."));
    } catch (err) {
      setError(tr(err instanceof Error ? err.message : "Enregistrement impossible."));
    } finally { setBusy(false); }
  }

  function toggleCategory(id: string) {
    setMessage("");
    setPrefs((p) => ({ ...p, categoryIds: p.categoryIds.includes(id) ? p.categoryIds.filter((v) => v !== id) : [...p.categoryIds, id] }));
  }
  const current = items.find((i) => i.tournament?.id === selected);
  const allRuns = items.flatMap((i) => i.runs);

  return <div className="page workspace-page">
    <section className="welcome">
      <div className="eyebrow"><i/> {mode === "admin" ? tr("COMMUNAUTÉ") : tr("ESPACE PERSONNEL")}</div>
      <h1>{mode === "admin" ? tr("Paramètres administrateur") : tr("Mon espace")}</h1>
      <p>{mode === "admin" ? tr("Définis les textes proposés lors de la création des tournois.") : tr("Retrouve tes performances et choisis les catégories à suivre.")}</p>
    </section>
    {mode === "personal" && <div className="detail-tabs">
      <button className={`chip ${tab === "stats" ? "selected" : ""}`} onClick={() => { setTab("stats"); setMessage(""); }}>{tr("Mes statistiques")}</button>
      <button className={`chip ${tab === "preferences" ? "selected" : ""}`} onClick={() => { setTab("preferences"); setMessage(""); }}>{tr("Mes préférences")}</button>
    </div>}
    {loading ? <p className="empty">{tr("Chargement…")}</p> : <>
      {mode === "admin" ? <section className="panel workspace-form">
        <h2>{tr("Valeurs par défaut")}</h2>
        <p className="detail-help">{tr("Les administrateurs pourront modifier ces textes pour chaque nouveau tournoi. Un champ vide conserve le modèle de règlement du catalogue.")}</p>
        <label>{tr("Description par défaut")}<textarea maxLength={1000} rows={3} value={defaults.description} onChange={(e) => { setDefaults({ ...defaults, description: e.target.value }); setMessage(""); }} /></label>
        <label>{tr("Règlement par défaut")}<textarea maxLength={4000} rows={9} value={defaults.rules} onChange={(e) => { setDefaults({ ...defaults, rules: e.target.value }); setMessage(""); }} /></label>
        <button className="primary" disabled={busy} onClick={() => void save()}>{tr("Enregistrer les réglages")}</button>
      </section> : tab === "preferences" ? <section className="panel workspace-form">
        <h2>{tr("Notifications de catégories")}</h2>
        <label className="workspace-check"><input type="checkbox" checked={prefs.categoryNotifications} onChange={(e) => { setPrefs({ ...prefs, categoryNotifications: e.target.checked }); setMessage(""); }} /> {tr("Me prévenir à la création d’un tournoi dans mes catégories suivies")}</label>
        {games.map((game) => <fieldset key={game.id} className="workspace-categories">
          <legend>{game.name}</legend>
          {(categoriesByGame[game.id] ?? []).map((category) => <label key={category.id} className="workspace-check">
            <input type="checkbox" checked={prefs.categoryIds.includes(category.id)} onChange={() => toggleCategory(category.id)} /> {category.name}
          </label>)}
        </fieldset>)}
        <button className="primary" disabled={busy} onClick={() => void save()}>{tr("Enregistrer mes préférences")}</button>
      </section> : <div className="stats-view">
        <div className="detail-stats">
          {[["Tournois", items.length], ["Runs envoyées", allRuns.length], ["Validées", allRuns.filter((r) => r.status === "approved").length], ["En attente", allRuns.filter((r) => r.status === "pending").length]].map(([label, value]) => <div className="detail-stat" key={label}><b>{value}</b><span>{tr(String(label))}</span></div>)}
        </div>
        <section className="panel workspace-form">
          <h2>{tr("Historique des tournois")}</h2>
          {items.length ? <>
            <label>{tr("Tournoi")}<select value={selected} onChange={(e) => setSelected(e.target.value)}>
              {items.map((i) => <option key={i.tournament?.id} value={i.tournament?.id}>{i.tournament?.title} · {tr(i.tournament?.status ?? "")}</option>)}
            </select></label>
            {current && <><div className="detail-stats">
              <div className="detail-stat"><b>{current.bestTime || "—"}</b><span>{tr("Meilleur temps validé")}</span></div>
              <div className="detail-stat"><b>{current.rank ? `#${current.rank} / ${current.rankedRunners}` : "—"}</b><span>{tr("Classement")}</span></div>
            </div>
            <button className="link-btn" onClick={() => current.tournament && onOpen(current.tournament.id)}>{tr("Ouvrir le tournoi →")}</button>
            <RunChart item={current} />
            <h3>{tr("Mes runs")}</h3>
            {current.runs.length ? [...current.runs].reverse().map((r) => <div className="detail-info-row" key={r.id}>
              <span>{new Date(r.submittedAt).toLocaleDateString(locale())} · {r.time}{r.moderatorComment && <small className="run-comment">{r.moderatorComment}</small>}</span>
              <b>{tr(statusLabels[r.status] ?? r.status)}</b>
            </div>) : <p className="empty">{tr("Aucune run envoyée dans ce tournoi.")}</p>}
            </>}
          </> : <p className="empty">{tr("Inscris-toi à un tournoi pour retrouver ici ton historique.")}</p>}
        </section>
      </div>}
    </>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {message && <p className="joined-feedback" role="status">{message}</p>}
  </div>;
}
