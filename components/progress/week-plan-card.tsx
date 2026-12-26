import { ChartCard } from "@/components/charts/chart-card";
import { toneColor } from "@/lib/kpis/tone-color";
import { weekdayShort, type WeekScore } from "@/lib/progress/week-plan";

/** The week at a glance: one thing to do next, done against aim, and the days left for swims. */
export function WeekPlanCard({ score, subtitle }: { score: WeekScore; subtitle: string }) {
  const swimDays = score.suggested.swim.map(weekdayShort).join(", ");
  return (
    <ChartCard title="Week plan and score" subtitle={subtitle}>
      {score.next && <p className="rounded-lg border border-accent/30 bg-accent/6 px-3 py-2.5 text-[14px] text-ink">{score.next}</p>}
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3">
        {score.rows.map((r) => (
          <div key={r.key} className="flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-raised px-3 py-2.5">
            <span className="truncate font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-2">{r.label}</span>
            <span className="truncate font-mono text-[19px] leading-tight text-ink">{r.value}</span>
            <span className="truncate font-mono text-[10px]" style={{ color: toneColor(r.tone) }}>
              {r.sub}
            </span>
          </div>
        ))}
      </div>
      {swimDays && <p className="font-mono text-[11px] text-muted-1">Swim days left to use · {swimDays}</p>}
    </ChartCard>
  );
}
