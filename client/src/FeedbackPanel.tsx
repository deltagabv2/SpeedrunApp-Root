import { useState, type FormEvent } from "react";
import { feedbackServiceClient } from "@speedruncompetition/gen-client";
import { t } from "./i18n";

export function FeedbackPanel() {
  const [game, setGame] = useState("");
  const [category, setCategory] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(false);
    setSent(false);
    if (!game.trim() || !category.trim() || !text.trim()) return;
    setBusy(true);
    try {
      await feedbackServiceClient.create({ kind: "category", game, category, text, rating: 0 });
      setGame("");
      setCategory("");
      setText("");
      setSent(true);
    } catch { setError(true); }
    finally { setBusy(false); }
  }

  return <div className="page workspace-page">
    <section className="welcome">
      <div className="eyebrow"><i/> {t("ESPACE COMMUNAUTÉ")}</div>
      <h1>{t("Suggestions")}</h1>
      <p>{t("Propose une catégorie de speedrun aux administrateurs de cette communauté.")}</p>
    </section>
    <section className="panel workspace-form suggestion-form">
      <h2>{t("Proposer une catégorie")}</h2>
      <p className="detail-help">{t("Ta suggestion sera envoyée à la boîte de réception des administrateurs de ce serveur.")}</p>
      <form className="workspace-form" onSubmit={(event) => void submit(event)}>
        <label>{t("Nom du jeu")}<input value={game} onChange={(e) => setGame(e.target.value)} maxLength={100} required /></label>
        <label>{t("Nom de la catégorie")}<input value={category} onChange={(e) => setCategory(e.target.value)} maxLength={100} required /></label>
        <label>{t("Description")}<textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} required placeholder={t("Décris la catégorie et ses règles.")} /></label>
        <button className="primary" type="submit" disabled={busy}>{t(busy ? "Envoi en cours…" : "Envoyer")}</button>
      </form>
      {error && <p className="form-error" role="alert">{t("Impossible d’envoyer la suggestion.")}</p>}
      {sent && <p className="joined-feedback" role="status">{t("Suggestion envoyée aux administrateurs.")}</p>}
    </section>
  </div>;
}
