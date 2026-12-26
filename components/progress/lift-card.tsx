import { ChartCard } from "@/components/charts/chart-card";
import type { Activity } from "@/lib/data/activities";
import { addDays, mondayOf, type LocalDate } from "@/lib/dates/calendar";
import { fmtDate } from "@/lib/dates/format";

const TARGET_PER_WEEK = 2;

/** Strength sessions recorded in each of the last four weeks, against two a week. */
export function LiftCard({ activities, today }: { activities: Activity[]; today: LocalDate }) {
  const weeks = [3, 2, 1, 0].map((back) => {
    const monday = addDays(mondayOf(today), -7 * back);
    const sunday = addDays(monday, 6);
    const n = activities.filter((a) => a.activity_type.includes("strength") && a.local_date >= monday && a.local_date <= sunday).length;
    return { monday, n };
  });
  return (
    <ChartCard title="Strength sessions" subtitle={`Aim: ${TARGET_PER_WEEK} a week`} note="Only lifts recorded on your watch show here.">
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
