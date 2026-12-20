import { useState, type FormEvent } from "react";
import { catalogServiceClient } from "@speedruncompetition/gen-client";
import { t } from "./i18n";

type CatalogGame = { id: string; name: string; categories: { id: string; name: string }[] };

export function CatalogEditor({ games, onChanged }: { games: CatalogGame[]; onChanged: () => void }) {
  const [mode, setMode] = useState<"game" | "category">("game");
  const [gameId, setGameId] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const selectedId = gameId || games[0]?.id || "";
  const selected = games.find((game) => game.id === selectedId);

  function changeMode(next: "game" | "category") {
    setMode(next);
    setName("");
    setDescription("");
    setMessage("");
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!name.trim() || (mode === "category" && !selectedId)) return;
    setBusy(true);
    try {
      if (mode === "game") {
        const result = await catalogServiceClient.createGame({ name: name.trim(), description: description.trim() });
        if (result.game) setGameId(result.game.id);
        setMessage("Jeu créé.");
      } else {
        await catalogServiceClient.createCategory({ gameId: selectedId, name: name.trim(), description: description.trim() });
        setMessage("Catégorie créée.");
      }
      setName("");
      setDescription("");
      onChanged();
    } catch (err) {
      const detail = err instanceof Error ? err.message : "";
      setError(["Ce jeu existe déjà.", "Cette catégorie existe déjà pour ce jeu.", "Jeu introuvable."].includes(detail)
        ? detail : "Impossible de créer cet élément du catalogue.");
    } finally { setBusy(false); }
  }

  return <div className="page workspace-page">
    <section className="welcome">
      <div className="eyebrow"><i/> {t("ADMINISTRATION")}</div>
      <h1>{t("Gestion du catalogue")}</h1>
      <p>{t("Ajoute des jeux et des catégories au catalogue de cette communauté.")}</p>
    </section>
    <div className="detail-tabs">
      <button className={`chip ${mode === "game" ? "selected" : ""}`} onClick={() => changeMode("game")}>{t("Créer un jeu")}</button>
      <button className={`chip ${mode === "category" ? "selected" : ""}`} onClick={() => changeMode("category")}>{t("Créer une catégorie")}</button>
    </div>
    <section className="panel workspace-form suggestion-form">
      <h2>{t(mode === "game" ? "Nouveau jeu" : "Nouvelle catégorie")}</h2>
      <form className="workspace-form" onSubmit={(event) => void submit(event)}>
        {mode === "category" && <label>{t("Jeu")}<select value={selectedId} onChange={(event) => setGameId(event.target.value)} required>
          <option value="">{t("Sélectionner un jeu")}</option>
          {games.map((game) => <option key={game.id} value={game.id}>{game.name}</option>)}
        </select></label>}
        <label>{t("Nom")}<input value={name} onChange={(event) => setName(event.target.value)} maxLength={100} required /></label>
        <label>{t("Description")}<textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} rows={4} /></label>
        <button className="primary" type="submit" disabled={busy || (mode === "category" && !selectedId)}>{t(busy ? "Création…" : "Créer")}</button>
      </form>
      {message && <p className="joined-feedback" role="status">{t(message)}</p>}
      {error && <p className="form-error" role="alert">{t(error)}</p>}
    </section>
    {mode === "category" && selected && <section className="panel workspace-form suggestion-form catalog-current">
      <h2>{t("Catégories existantes")} · {selected.name}</h2>
      {selected.categories.length ? <div className="chip-row">{selected.categories.map((category) => <span className="chip" key={category.id}>{category.name}</span>)}</div>
        : <p className="empty">{t("Aucune catégorie pour ce jeu.")}</p>}
    </section>}
  </div>;
}
