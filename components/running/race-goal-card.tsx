import { ChartCard } from "@/components/charts/chart-card";
import { fmtRaceTime } from "@/lib/charts/fitness";
import { fmtDate } from "@/lib/dates/format";
import { LONG_RUN_TARGET_MI, type RaceGoal } from "@/lib/running/race-goal";

function Stat({ label, value, sub, progress }: { label: string; value: string; sub: string; progress?: number }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-raised px-3 py-2.5">
      <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-2">{label}</span>
      <span className="font-mono text-[19px] leading-tight text-ink">{value}</span>
      {progress !== undefined && (
        <span aria-hidden className="h-1.5 overflow-hidden rounded-full bg-border">
          <span className="block h-full bg-accent" style={{ width: `${Math.min(100, progress * 100)}%` }} />
        </span>
      )}
      <span className="font-mono text-[10px] text-muted-2">{sub}</span>
    </div>
  );
}

/** The race goal at a glance: time left, predicted finish against the goal, and the long run. */
export function RaceGoalCard({ goal }: { goal: RaceGoal }) {
  const margin = goal.atRaceS === null ? null : goal.goalS - goal.atRaceS;
  return (
    <ChartCard title={`${goal.name}: under ${fmtRaceTime(goal.goalS)}`} subtitle={fmtDate(goal.date)}>
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Stat label="Time left" value={`${goal.weeksToRace} wk`} sub="to race day" />
        <Stat
          label="Predicted there"
          value={goal.atRaceS === null ? "–" : fmtRaceTime(goal.atRaceS)}
          sub={margin === null ? "no prediction yet" : `${fmtRaceTime(margin)} ${margin >= 0 ? "under" : "over"} goal`}
        />
        <Stat
          label="Longest run, 30 days"
          value={`${goal.longestRunMi.toFixed(1)} mi`}
          sub={`build to ${LONG_RUN_TARGET_MI} mi`}
          progress={goal.longestRunMi / LONG_RUN_TARGET_MI}
        />
        <Stat label="Last 7 days" value={`${goal.weekMiles.toFixed(1)} mi`} sub="run" />
      </div>
      {goal.predictedS !== null && (
        <span className="font-mono text-[10px] text-muted-2">
          Garmin predicts {fmtRaceTime(goal.predictedS)} at home; “there” adds {goal.altitudePct}% for altitude, a rough estimate.
        </span>
      )}
    </ChartCard>
  );
}
