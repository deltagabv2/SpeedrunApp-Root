import { t as tr, locale } from "./i18n";
import { useMemo } from "react";

export type StatRunItem = { submittedAt: string; timeMs: number; status: string; player: number };
export type Timeline = { runs: StatRunItem[]; joinDates: string[]; participants: number };

const COLORS = { blue: "#5b8cff", green: "#54d6a0", orange: "#f5a35c", red: "#ff8a98", grey: "#6b7686" };
const DAY_MS = 86400000;
const MAX_DAYS = 60;

export function formatMs(ms: number): string {
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const startOfDay = (value: number) => { const d = new Date(value); d.setHours(0, 0, 0, 0); return d; };

type Series = { name: string; color: string; values: (number | null)[] };

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(value)));
  const n = value / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}

function ChartFrame({ title, hint, series, children }: { title: string; hint?: string; series: Series[]; children: React.ReactNode }) {
  return (
    <article className="panel stat-chart">
      <div className="panel-head"><div><h2>{title}</h2>{hint && <p className="detail-help">{tr(hint)}</p>}</div></div>
      {children}
      <div className="chart-legend">
        {series.map((item) => <span key={item.name}><i style={{ background: item.color }} />{tr(item.name)}</span>)}
      </div>
    </article>
  );
}

const W = 640, H = 240, PAD = { l: 52, r: 14, t: 12, b: 28 };

function Axes({ labels, max, format }: { labels: string[]; max: number; format: (n: number) => string }) {
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const step = Math.max(1, Math.ceil(labels.length / 7));
  const x = (i: number) => PAD.l + (labels.length <= 1 ? (W - PAD.l - PAD.r) / 2 : (i * (W - PAD.l - PAD.r)) / (labels.length - 1));
  return (
    <>
      {ticks.map((t) => {
        const y = PAD.t + (1 - t) * (H - PAD.t - PAD.b);
        return (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y} y2={y} stroke="#242c39" />
            <text x={PAD.l - 8} y={y + 4} textAnchor="end" fill="#8b95a7" fontSize="11">{format(max * t)}</text>
          </g>
        );
      })}
      {labels.map((label, i) => i % step === 0 && (
        <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fill="#8b95a7" fontSize="11">{label}</text>
      ))}
    </>
  );
}

function LineChart({ title, hint, labels, series, format }: { title: string; hint?: string; labels: string[]; series: Series[]; format: (n: number) => string }) {
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values.filter((v): v is number => v !== null))));
  const x = (i: number) => PAD.l + (labels.length <= 1 ? (W - PAD.l - PAD.r) / 2 : (i * (W - PAD.l - PAD.r)) / (labels.length - 1));
  const y = (v: number) => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b);
  const hasData = series.some((s) => s.values.some((v) => v !== null));
  return (
    <ChartFrame title={title} hint={hint} series={series}>
      {hasData ? (
        <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" role="img" aria-label={title}>
          <Axes labels={labels} max={max} format={format} />
          {series.map((s) => {
            const points = s.values.map((v, i) => (v === null ? null : `${x(i)},${y(v)}`)).filter(Boolean);
            return (
              <g key={s.name}>
                <polyline points={points.join(" ")} fill="none" stroke={s.color} strokeWidth="2.4" strokeLinejoin="round" />
                {s.values.map((v, i) => v !== null && (
                  <circle key={i} cx={x(i)} cy={y(v)} r="3.6" fill={s.color}><title>{`${labels[i]} · ${s.name} : ${format(v)}`}</title></circle>
                ))}
              </g>
            );
          })}
        </svg>
      ) : <p className="empty">{tr("Pas encore de données à afficher.")}</p>}
    </ChartFrame>
  );
}

function BarChart({ title, hint, labels, series, stacked = false }: { title: string; hint?: string; labels: string[]; series: Series[]; stacked?: boolean }) {
  const totals = labels.map((_, i) => series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0));
  const rawMax = stacked ? Math.max(0, ...totals) : Math.max(0, ...series.flatMap((s) => s.values.map((v) => v ?? 0)));
  const max = Math.max(4, Math.ceil(niceMax(rawMax)));
  const innerW = W - PAD.l - PAD.r;
  const slot = innerW / Math.max(labels.length, 1);
  const barW = Math.min(26, (slot * 0.7) / (stacked ? 1 : series.length));
  const y = (v: number) => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b);
  const baseY = y(0);
  const step = Math.max(1, Math.ceil(labels.length / 7));
  return (
    <ChartFrame title={title} hint={hint} series={series}>
      {rawMax > 0 ? (
        <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" role="img" aria-label={title}>
          {[0, 0.25, 0.5, 0.75, 1].map((t) => (
            <g key={t}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(max * t)} y2={y(max * t)} stroke="#242c39" />
              <text x={PAD.l - 8} y={y(max * t) + 4} textAnchor="end" fill="#8b95a7" fontSize="11">{Math.round(max * t)}</text>
            </g>
          ))}
          {labels.map((label, i) => {
            const cx = PAD.l + slot * i + slot / 2;
            let acc = 0;
            return (
              <g key={i}>
                {series.map((s, si) => {
                  const v = s.values[i] ?? 0;
                  if (!v) return null;
                  const h = baseY - y(v);
                  const bx = stacked ? cx - barW / 2 : cx - (barW * series.length) / 2 + si * barW;
                  const by = stacked ? baseY - (acc + v) / max * (baseY - y(max)) : y(v);
                  const bh = stacked ? (v / max) * (baseY - y(max)) : h;
                  acc += v;
                  return <rect key={s.name} x={bx} y={by} width={barW - 1} height={bh} rx="2" fill={s.color}><title>{`${label} · ${s.name} : ${v}`}</title></rect>;
                })}
                {i % step === 0 && <text x={cx} y={H - 8} textAnchor="middle" fill="#8b95a7" fontSize="11">{label}</text>}
              </g>
            );
          })}
        </svg>
      ) : <p className="empty">{tr("Pas encore de données à afficher.")}</p>}
    </ChartFrame>
  );
}

export function TournamentStatsView({ timeline, startsAt, endsAt }: { timeline: Timeline | null; startsAt: string; endsAt?: string }) {
  const model = useMemo(() => {
    if (!timeline) return null;
    const runs = timeline.runs;
    const events = [...runs.map((r) => Date.parse(r.submittedAt)), ...timeline.joinDates.map((d) => Date.parse(d))].filter((n) => !Number.isNaN(n));
    const now = Date.now();
    const start = Date.parse(startsAt);
    const end = endsAt ? Date.parse(endsAt) : NaN;
    const firstDay = startOfDay(Math.min(...(events.length ? events : [now]), Number.isNaN(start) ? now : Math.min(start, now))).getTime();
    const lastCandidate = Math.max(...(events.length ? events : [now]), Number.isNaN(end) ? now : Math.min(end, now));
    let lastDay = startOfDay(Math.max(lastCandidate, firstDay)).getTime();
    let from = firstDay;
    if ((lastDay - from) / DAY_MS > MAX_DAYS) from = lastDay - MAX_DAYS * DAY_MS;

    const days: string[] = [];
    const labels: string[] = [];
    for (let t = from; t <= lastDay; t += DAY_MS) {
      const d = new Date(t);
      days.push(dayKey(d));
      labels.push(d.toLocaleDateString(locale(), { day: "2-digit", month: "short" }));
    }
    const index = new Map(days.map((key, i) => [key, i]));
    const zeros = () => days.map(() => 0);
    const registrations = zeros(), runsApproved = zeros(), runsRejected = zeros(), runsPending = zeros();
    const activePlayers = days.map(() => new Set<number>());
    const approvedByDay: number[][] = days.map(() => []);

    for (const date of timeline.joinDates) {
      const i = index.get(dayKey(new Date(date)));
      if (i !== undefined) registrations[i]++;
    }
    for (const run of runs) {
      const i = index.get(dayKey(new Date(run.submittedAt)));
      if (i === undefined) continue;
      activePlayers[i].add(run.player);
      if (run.status === "approved") { runsApproved[i]++; approvedByDay[i].push(run.timeMs); }
      else if (run.status === "rejected") runsRejected[i]++;
      else runsPending[i]++;
    }

    // Moyenne du jour, moyenne cumulée et record (meilleur temps validé jusque-là).
    let sum = 0, count = 0, best: number | null = null;
    const dayAvg: (number | null)[] = [], cumAvg: (number | null)[] = [], record: (number | null)[] = [];
    approvedByDay.forEach((times) => {
      dayAvg.push(times.length ? times.reduce((a, b) => a + b, 0) / times.length : null);
      for (const t of times) { sum += t; count++; best = best === null ? t : Math.min(best, t); }
      cumAvg.push(count ? sum / count : null);
      record.push(best);
    });

    const approvedTimes = runs.filter((r) => r.status === "approved").map((r) => r.timeMs).sort((a, b) => a - b);
    const median = approvedTimes.length ? approvedTimes[Math.floor(approvedTimes.length / 2)] : null;
    const mean = approvedTimes.length ? approvedTimes.reduce((a, b) => a + b, 0) / approvedTimes.length : null;
    const reviewed = runs.filter((r) => r.status !== "pending").length;
    const approvedCount = approvedTimes.length;
    const players = new Set(runs.map((r) => r.player)).size;

    // Histogramme de la répartition des temps validés.
    const buckets = 8;
    const histLabels: string[] = [];
    const histValues = Array(buckets).fill(0) as number[];
    if (approvedTimes.length) {
      const lo = approvedTimes[0], hi = approvedTimes[approvedTimes.length - 1];
      const width = Math.max((hi - lo) / buckets, 1000);
      for (let b = 0; b < buckets; b++) histLabels.push(formatMs(lo + b * width));
      for (const t of approvedTimes) histValues[Math.min(buckets - 1, Math.floor((t - lo) / width))]++;
    }
    return { labels, registrations, runsApproved, runsRejected, runsPending, active: activePlayers.map((s) => s.size), dayAvg, cumAvg, record, median, mean, reviewed, approvedCount, players, histLabels, histValues, totalRuns: runs.length };
  }, [timeline, startsAt, endsAt, locale()]);

  if (!model || !timeline) return <p className="empty">{tr("Chargement des statistiques…")}</p>;

  const rate = model.reviewed ? Math.round((model.approvedCount / model.reviewed) * 100) : null;
  return (
    <section className="stats-view">
      <div className="detail-stats">
        <div className="detail-stat"><b>{timeline.participants}</b><span>{tr("Inscrits")}</span></div>
        <div className="detail-stat"><b>{model.players}</b><span>{tr("Joueurs ayant soumis")}</span></div>
        <div className="detail-stat"><b>{model.mean !== null ? formatMs(model.mean) : "—"}</b><span>{tr("Temps moyen")}</span></div>
        <div className="detail-stat"><b>{model.median !== null ? formatMs(model.median) : "—"}</b><span>{tr("Temps médian")}</span></div>
        <div className="detail-stat"><b>{rate !== null ? `${rate} %` : "—"}</b><span>{tr("Taux de validation")}</span></div>
        <div className="detail-stat"><b>{model.players ? (model.totalRuns / model.players).toFixed(1) : "—"}</b><span>{tr("Runs par joueur")}</span></div>
      </div>
      <div className="stats-grid">
        <LineChart title={tr("Évolution du temps moyen")} hint="Moyenne des runs validées, jour par jour et cumulée." labels={model.labels} format={formatMs}
          series={[{ name: "Moyenne cumulée", color: COLORS.blue, values: model.cumAvg }, { name: "Moyenne du jour", color: COLORS.orange, values: model.dayAvg }]} />
        <LineChart title={tr("Progression du record")} hint="Meilleur temps validé à la fin de chaque jour." labels={model.labels} format={formatMs}
          series={[{ name: "Record", color: COLORS.green, values: model.record }]} />
        <BarChart title={tr("Joueurs par jour")} hint="Nouvelles inscriptions (dates connues depuis cette mise à jour) et joueurs ayant soumis une run." labels={model.labels}
          series={[{ name: "Inscriptions", color: COLORS.blue, values: model.registrations }, { name: "Joueurs actifs", color: COLORS.green, values: model.active }]} />
        <BarChart title={tr("Runs soumises par jour")} labels={model.labels} stacked
          series={[{ name: "Validées", color: COLORS.green, values: model.runsApproved }, { name: "Refusées", color: COLORS.red, values: model.runsRejected }, { name: "En attente", color: COLORS.grey, values: model.runsPending }]} />
        <BarChart title={tr("Répartition des temps")} hint="Nombre de runs validées par tranche de temps." labels={model.histLabels}
          series={[{ name: "Runs validées", color: COLORS.orange, values: model.histValues }]} />
      </div>
    </section>
  );
}
