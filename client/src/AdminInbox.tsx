import { t, locale } from "./i18n";

type Mail = { id: string; kind: string; title: string; body: string; createdAt: string; read: boolean };

export function AdminInbox({ messages, onRead, onRefresh }: {
  messages: Mail[];
  onRead: (ids: string[]) => void;
  onRefresh: () => void;
}) {
  const suggestions = messages.filter((item) => item.kind === "category_suggestion");
  return <div className="page workspace-page">
    <section className="welcome">
      <div className="eyebrow"><i/> {t("ADMINISTRATION")}</div>
      <h1>{t("Boîte de réception")}</h1>
      <p>{t("Retrouve les suggestions de catégories envoyées aux administrateurs de ce serveur.")}</p>
    </section>
    <section className="panel workspace-form suggestion-form">
      <div className="notification-head">
        <h2>{t("Suggestions")}</h2>
        <button className="secondary-action" onClick={onRefresh}>{t("Actualiser")}</button>
      </div>
      {suggestions.length ? suggestions.map((item) => <article className="feedback-entry" key={item.id}>
        <b>{t(item.title)} {!item.read && <span className="joined-badge">{t("Nouveau")}</span>}</b>
        <small>{new Date(item.createdAt).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" })}</small>
        <p>{item.body}</p>
        {!item.read && <button className="link-btn" onClick={() => onRead([item.id])}>{t("Marquer comme lu")}</button>}
      </article>) : <p className="empty">{t("Aucune suggestion reçue pour le moment.")}</p>}
    </section>
  </div>;
}
