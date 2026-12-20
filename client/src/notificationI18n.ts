import { format, getLanguage, t } from "./i18n";

export function notificationText(item: { title: string; body: string; kind: string }): { title: string; body: string } {
  if (getLanguage() === "fr") return item;
  const title = t(item.title);
  let match: RegExpMatchArray | null;
  if (item.kind === "tournament_started" && (match = item.body.match(/^Le tournoi « (.*?) » a démarré : tu peux commencer à publier tes runs\.$/s))) {
    return { title, body: format("Le tournoi « {0} » a démarré : tu peux commencer à publier tes runs.", match[1]) };
  }
  if (item.kind === "tournament_created" && (match = item.body.match(/^« (.*?) » : (.*?) · (.*?)\.$/s))) {
    return { title, body: format("« {0} » : {1} · {2}.", match[1], match[2], match[3]) };
  }
  if (item.kind === "run_submitted" && (match = item.body.match(/^(.*?) a publié une run \((.*?)\) sur « (.*?) »\.$/s))) {
    return { title, body: format("{0} a publié une run ({1}) sur « {2} ».", match[1], match[2], match[3]) };
  }
  if (item.kind === "run_approved" && (match = item.body.match(/^Ta run \((.*?)\) sur « (.*?) » a été validée\.(?: Commentaire : ([\s\S]*))?$/))) {
    const comment = match[3] ? ` ${t("Commentaire")} : ${match[3]}` : "";
    return { title, body: format("Ta run ({0}) sur « {1} » a été validée.", match[1], match[2]) + comment };
  }
  if (item.kind === "run_rejected" && (match = item.body.match(/^Ta run \((.*?)\) sur « (.*?) » a été refusée\. Raison : ([\s\S]*)$/))) {
    return { title, body: format("Ta run ({0}) sur « {1} » a été refusée. Raison : {2}", match[1], match[2], match[3]) };
  }
  return { title, body: item.body };
}
