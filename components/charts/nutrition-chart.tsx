import { curveStepAfter } from "@visx/curve";
import { scaleBand, scaleLinear } from "@visx/scale";
import { LinePath } from "@visx/shape";
import type { DashboardData } from "@/lib/dashboard/types";
import { buildNutritionChart, type NutritionSeriesKey } from "@/lib/charts/nutrition";
import { fmtDate, fmtPointTitle } from "@/lib/dates/format";
import { ChartCard, ChartEmpty } from "./chart-card";
import { ChartHover, type HoverPoint, type HoverRow } from "./chart-hover";
import { AxisRow, Plot, Stat, StatRow, Swatch } from "./parts";

const WIDTH = 520;
const HEIGHT = 150;
const Y_LABEL_W = 34;

const SERIES: Record<NutritionSeriesKey, { title: string; noun: string; unit: string; short: string; help: string; onTarget: string }> = {
  calories: {
    title: "Calories",
    noun: "calories",
    unit: "kcal",
    short: "",
    onTarget: "within 10%",
    help: "Each day's calories from MacroFactor as a bar: blue when logged, amber when logged but under 65% of target (likely a forgotten meal), and a red tick when nothing was logged. The dashed line is your target, stepping when you change it in Settings; the solid line is the 7-day average of fully logged days.",
  },
  protein_g: {
    title: "Protein",
    noun: "protein",
    unit: "g",
    short: "g",
    onTarget: "at or over",
    help: "Each day's protein in grams: blue when the day was fully logged, amber on a partial day, a red tick when nothing was logged. The dashed line is your protein target; the solid line is the 7-day average of fully logged days.",
  },
};

const STATUS_FILL = { tracked: "fill-good", partial: "fill-warn", missing: "fill-bad" } as const;
const STATUS_WORD = { tracked: "Logged", partial: "Partial day", missing: "Not logged" } as const;

/** One nutrition series over the range: daily bars by logging status, the target, and a 7-day average. */
export function NutritionChart({ data, series }: { data: DashboardData; series: NutritionSeriesKey }) {
  const s = SERIES[series];
  const chart = buildNutritionChart(data, series);
  const subtitle = `Per day, against your target`;
  if (!chart) {
    return (
      <ChartCard help={s.help} title={s.title} subtitle={subtitle}>
        <ChartEmpty>{data.nutrition.days.length ? "nothing logged in range" : "nothing synced yet: run the Shortcut once"}</ChartEmpty>
      </ChartCard>
    );
  }

  const fmt = (v: number) => `${Math.round(v).toLocaleString("en-US")}${s.short ? ` ${s.short}` : ""}`;
  const x = scaleBand<string>({ domain: chart.points.map((p) => p.date), range: [Y_LABEL_W, WIDTH], padding: 0.2 });
  const maxV = Math.max(1, ...chart.points.flatMap((p) => [p.value ?? 0, p.target ?? 0]));
  const y = scaleLinear<number>({ domain: [0, maxV * 1.05], range: [HEIGHT, 6] }).nice();
  const center = (date: string) => (x(date) ?? 0) + x.bandwidth() / 2;
  const withTarget = chart.points.filter((p) => p.target !== null);
  const withAvg = chart.points.filter((p) => p.avg7 !== null);

  const points: HoverPoint[] = chart.points.map((p) => {
    const rows: HoverRow[] = [
      p.value === null
        ? { label: STATUS_WORD[p.status], value: "–", swatch: { shape: "square", className: "bg-bad" } }
        : { label: STATUS_WORD[p.status], value: fmt(p.value), swatch: { shape: "square", className: p.status === "partial" ? "bg-warn" : "bg-good" } },
      ...(p.target !== null ? [{ label: "Target", value: fmt(p.target), swatch: { shape: "dashed" as const, className: "border-muted-1" }, muted: true }] : []),
      ...(p.avg7 !== null ? [{ label: "7-day avg", value: fmt(p.avg7), swatch: { shape: "line" as const, className: "bg-ink" }, muted: true }] : []),
    ];
    return {
      at: center(p.date) / WIDTH,
      title: fmtPointTitle(p.date),
      rows,
      marks: p.avg7 !== null ? [{ y: y(p.avg7) / HEIGHT, className: "bg-ink" }] : [],
    };
  });

  const counted = chart.tracked + chart.partial + chart.missed;
  return (
    <ChartCard
      help={s.help}
      title={s.title}
      subtitle={subtitle}
      legend={[
        { label: "logged", swatch: Swatch.square("bg-good") },
        { label: "partial", swatch: Swatch.square("bg-warn") },
        { label: "not logged", swatch: Swatch.band("bg-bad") },
        { label: "target", swatch: Swatch.dashed("border-muted-1") },
        { label: "7-day avg", swatch: Swatch.line("bg-ink") },
      ]}
    >
      <StatRow>
        <Stat label="Average" value={chart.average === null ? "–" : Math.round(chart.average).toLocaleString("en-US")} unit={s.unit} note={`${chart.tracked} full days`} />
        <Stat label="Target" value={chart.latestTarget === null ? "–" : Math.round(chart.latestTarget).toLocaleString("en-US")} unit={chart.latestTarget === null ? undefined : s.unit} note={chart.latestTarget === null ? "set it in Settings" : undefined} />
        <Stat label="On target" value={chart.onTarget} unit={`of ${chart.tracked}`} note={s.onTarget} />
      </StatRow>
      <ChartHover points={points} label="days" band={x.bandwidth() / WIDTH}>
        <Plot
          width={WIDTH}
          height={HEIGHT}
          label={`${s.title}: ${chart.average === null ? "no full days" : `${fmt(chart.average)} average`} over ${counted} days, ${chart.onTarget} on target`}
        >
          {y.ticks(3).map((t) => (
            <g key={t}>
              <line x1={Y_LABEL_W} x2={WIDTH} y1={y(t)} y2={y(t)} className="stroke-divider" strokeWidth={1} vectorEffect="non-scaling-stroke" />
              <text x={0} y={y(t) + 3} className="fill-muted-2 font-mono text-[9px]">
                {t >= 1000 ? `${t / 1000}k` : t}
              </text>
            </g>
          ))}
          {chart.points.map((p) =>
            p.value === null ? (
              p.status === "missing" && p.date !== data.today ? (
                <rect key={p.date} x={x(p.date)} y={HEIGHT - 3} width={x.bandwidth()} height={3} className={STATUS_FILL.missing} />
              ) : null
            ) : (
              <rect
                key={p.date}
                x={x(p.date)}
                y={y(p.value)}
                width={x.bandwidth()}
                height={Math.max(HEIGHT - y(p.value), 0.5)}
                className={STATUS_FILL[p.status]}
                fillOpacity={p.status === "partial" ? 0.85 : 0.7}
              />
            ),
          )}
          {withTarget.length > 0 && (
            <LinePath
              data={[...withTarget, { ...withTarget.at(-1)!, date: "__end" }]}
              x={(p) => (p.date === "__end" ? WIDTH : (x(p.date) ?? 0))}
              y={(p) => y(p.target!)}
              curve={curveStepAfter}
              className="fill-none stroke-muted-1"
              strokeWidth={1.25}
              strokeDasharray="4 3"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {withAvg.length > 1 && (
            <LinePath
              data={withAvg}
              x={(p) => center(p.date)}
              y={(p) => y(p.avg7!)}
              className="fill-none stroke-ink"
              strokeWidth={1.5}
              strokeOpacity={0.8}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </Plot>
      </ChartHover>
      <AxisRow start={fmtDate(chart.points[0].date)} end={fmtDate(chart.points.at(-1)!.date)} />
    </ChartCard>
  );
}
