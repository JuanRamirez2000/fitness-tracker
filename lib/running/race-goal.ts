import type { DashboardData } from "@/lib/dashboard/types";
import { addDays, diffDays, type LocalDate } from "@/lib/dates/calendar";
import { runMiles, runsIn, runsOf, totalMiles } from "./runs";

/** The long run to build to before a half marathon. */
export const LONG_RUN_TARGET_MI = 12;

export interface RaceGoal {
  name: string;
  date: LocalDate;
  weeksToRace: number;
  goalS: number;
  /** Garmin's latest half marathon prediction, at home altitude; null without one. */
  predictedS: number | null;
  /** The prediction slowed for the race's altitude: a rough rule of thumb. */
  atRaceS: number | null;
  altitudePct: number;
  longestRunMi: number;
  weekMiles: number;
}

/** Where the race goal stands today. Null without a goal time, or once the race is past. */
export function raceGoal(data: Pick<DashboardData, "profile" | "today" | "training" | "activities">): RaceGoal | null {
  const race = data.profile.workout_settings.race;
  if (!race?.goal_time_s) return null;
  const days = diffDays(race.date, data.today);
  if (days < 0) return null;

  const latest = [...data.training].reverse().find((r) => r.local_date <= data.today && r.race_half_s !== null);
  const predictedS = latest?.race_half_s ?? null;
  const altitudePct = race.altitude_pct ?? 0;
  const runs = runsOf(data.activities);
  return {
    name: race.name,
    date: race.date,
    weeksToRace: Math.floor(days / 7),
    goalS: race.goal_time_s,
    predictedS,
    atRaceS: predictedS === null ? null : Math.round(predictedS * (1 + altitudePct / 100)),
    altitudePct,
    longestRunMi: Math.max(0, ...runsIn(runs, { from: addDays(data.today, -29), to: data.today }).map(runMiles)),
    weekMiles: totalMiles(runsIn(runs, { from: addDays(data.today, -6), to: data.today })),
  };
}
