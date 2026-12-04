import type { DailyNutrition, NutritionTarget } from "@/lib/data/nutrition";
import { addDays, eachDay, type LocalDate } from "@/lib/dates/calendar";

/**
 * Whether each day's food got logged, and how consistently. Pure: the Nutrition tab's heatmap,
 * stats strip and charts all read these.
 *
 *   tracked  calories logged, at least PARTIAL_BELOW of that day's calorie target
 *   partial  something logged, but under PARTIAL_BELOW of the target ("logged breakfast, forgot
 *            the rest"). Still counts as logged for the streak and the percentages.
 *   missing  no row, or a row with 0 kcal (MacroFactor had nothing for the day)
 *
 * With no target set yet, any calories count as tracked: there's nothing to judge them against.
 */

export type NutritionStatus = "tracked" | "partial" | "missing";

/** Under this share of the calorie target, a logged day is partial (the owner's pick, 2026-12-02). */
export const PARTIAL_BELOW = 0.65;

/** The target in force on `date`: the latest one that took effect on or before it. */
export function targetOn(date: LocalDate, targets: readonly NutritionTarget[]): NutritionTarget | null {
  let found: NutritionTarget | null = null;
  for (const t of targets) if (t.effective_from <= date && (!found || t.effective_from > found.effective_from)) found = t;
  return found;
}

export function dayStatus(day: Pick<DailyNutrition, "calories"> | null | undefined, target: Pick<NutritionTarget, "calories"> | null): NutritionStatus {
  if (!day || day.calories <= 0) return "missing";
  if (target && day.calories < target.calories * PARTIAL_BELOW) return "partial";
  return "tracked";
}

export const isLogged = (s: NutritionStatus) => s !== "missing";

/** One calendar day, with or without a row. */
export interface NutritionDay {
  date: LocalDate;
  status: NutritionStatus;
  row: DailyNutrition | null;
  target: NutritionTarget | null;
}

/** Every day from `from` to `to`, rows or not. */
export function nutritionDays(rows: readonly DailyNutrition[], targets: readonly NutritionTarget[], from: LocalDate, to: LocalDate): NutritionDay[] {
  const byDate = new Map(rows.map((r) => [r.local_date, r] as const));
  return eachDay(from, to).map((date) => {
    const row = byDate.get(date) ?? null;
    const target = targetOn(date, targets);
    return { date, status: dayStatus(row, target), row, target };
  });
}

/**
 * The last day whose numbers are in. The Shortcut sends yesterday each morning, so today has no
 * row yet: until it does, the stats end at yesterday instead of counting today as missed.
 */
export function lastSyncedDay(rows: readonly Pick<DailyNutrition, "local_date" | "calories">[], today: LocalDate): LocalDate {
  return rows.some((r) => r.local_date === today && r.calories > 0) ? today : addDays(today, -1);
}

/**
 * Consecutive logged days (tracked or partial) up to today. A today that hasn't synced yet
 * doesn't break the streak. `since` is the first day nutrition was ever sent: the count never
 * runs back before it.
 */
export function currentStreak(isLoggedOn: (date: LocalDate) => boolean, today: LocalDate, since: LocalDate): number {
  // Start at today once it has synced; until then at yesterday, so a day whose Shortcut run
  // is still to come doesn't read as a miss.
  const end = isLoggedOn(today) ? today : addDays(today, -1);
  let streak = 0;
  for (let date = end; date >= since && isLoggedOn(date); date = addDays(date, -1)) streak++;
  return streak;
}

/** The longest run of logged days in `days` (oldest first, one per calendar day). */
export function longestStreak(days: readonly Pick<NutritionDay, "status">[]): number {
  let best = 0;
  let run = 0;
  for (const d of days) {
    run = isLogged(d.status) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

export interface WindowStats {
  /** Days in the window (7 or 30), ending at the last synced day. */
  days: number;
  tracked: number;
  partial: number;
  /** tracked + partial. */
  logged: number;
  /** logged / days, 0..1. */
  share: number;
  /** Means over the window's tracked days only: a partial day's undercount would drag them down. */
  avgCalories: number | null;
  avgProtein: number | null;
}

function mean(xs: number[]): number | null {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

export function windowStats(days: readonly NutritionDay[], end: LocalDate, length: number): WindowStats {
  const from = addDays(end, -(length - 1));
  const inWindow = days.filter((d) => d.date >= from && d.date <= end);
  const tracked = inWindow.filter((d) => d.status === "tracked");
  const partial = inWindow.filter((d) => d.status === "partial").length;
  return {
    days: length,
    tracked: tracked.length,
    partial,
    logged: tracked.length + partial,
    share: (tracked.length + partial) / length,
    avgCalories: mean(tracked.map((d) => d.row!.calories)),
    avgProtein: mean(tracked.flatMap((d) => (d.row!.protein_g === null ? [] : [d.row!.protein_g]))),
  };
}

export interface NutritionStats {
  /** The first day ever sent, or null before the Shortcut's first run. */
  since: LocalDate | null;
  /** Today once it has synced, else yesterday: what "latest" and the windows end at. */
  latest: LocalDate;
  latestDay: NutritionDay;
  currentStreak: number;
  longestStreak: number;
  last7: WindowStats;
  last30: WindowStats;
}

export function nutritionStats(rows: readonly DailyNutrition[], targets: readonly NutritionTarget[], today: LocalDate): NutritionStats {
  const since = rows.find((r) => r.local_date <= today)?.local_date ?? null;
  const latest = lastSyncedDay(rows, today);
  // From the first row (or 30 days back, for empty windows) through today.
  const start = since && since < addDays(latest, -29) ? since : addDays(latest, -29);
  const days = nutritionDays(rows, targets, start, today);
  const byDate = new Map(days.map((d) => [d.date, d] as const));
  const upToLatest = days.filter((d) => d.date <= latest);
  return {
    since,
    latest,
    latestDay: byDate.get(latest)!,
    currentStreak: since ? currentStreak((date) => isLogged(byDate.get(date)?.status ?? "missing"), today, since) : 0,
    longestStreak: longestStreak(upToLatest),
    last7: windowStats(days, latest, 7),
    last30: windowStats(days, latest, 30),
  };
}
