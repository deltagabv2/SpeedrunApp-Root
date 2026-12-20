import { Tournament } from "@speedruncompetition/gen-shared";

/** Le statut est calculé à partir des dates : il ne reste jamais bloqué sur « À venir ». */
export function computeStatus(t: Pick<Tournament, "startsAt" | "endsAt">, now = Date.now()): string {
  const start = Date.parse(t.startsAt);
  const end = t.endsAt ? Date.parse(t.endsAt) : NaN;
  if (!Number.isNaN(end) && now > end) return "Terminé";
  if (!Number.isNaN(start) && now >= start) return "En cours";
  return "À venir";
}
