import { ChartCard } from "@/components/charts/chart-card";
import type { Activity } from "@/lib/data/activities";
import { addDays, mondayOf, type LocalDate } from "@/lib/dates/calendar";
import { fmtDate } from "@/lib/dates/format";
import { liftDays, LIFTS_PER_WEEK as TARGET_PER_WEEK } from "@/lib/progress/week-plan";

/** Strength sessions recorded in each of the last four weeks, against two a week. */
export function LiftCard({ activities, logged, today }: { activities: Activity[]; logged: LocalDate[]; today: LocalDate }) {
  const days = [...liftDays(activities, logged)];
  const weeks = [3, 2, 1, 0].map((back) => {
    const monday = addDays(mondayOf(today), -7 * back);
    const sunday = addDays(monday, 6);
    const n = days.filter((d) => d >= monday && d <= sunday).length;
    return { monday, n };
  });
  return (
    <ChartCard title="Strength sessions" subtitle={`Aim: ${TARGET_PER_WEEK} a week`} note="From your watch, and the lifts you tap in on Home.">
      <div className="grid grid-cols-4 gap-2.5">
        {weeks.map((w) => (
          <div key={w.monday} className="flex flex-col gap-1 rounded-lg border border-border bg-raised px-3 py-2.5">
            <span className="font-mono text-[9.5px] text-muted-2">{fmtDate(w.monday)}</span>
            <span className={`font-mono text-[19px] leading-tight ${w.n >= TARGET_PER_WEEK ? "text-good" : "text-ink"}`}>
              {w.n}/{TARGET_PER_WEEK}
            </span>
          </div>
        ))}
      </div>
    </ChartCard>
  );
}
