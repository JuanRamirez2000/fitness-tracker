import type { DashboardData } from "@/lib/dashboard/types";
import { addDays, type LocalDate } from "@/lib/dates/calendar";
import { nutritionDays, type NutritionStatus } from "@/lib/nutrition/status";

/** The two nutrition charts: calories and protein, each a daily bar against its target. */
export type NutritionSeriesKey = "calories" | "protein_g";

export interface NutritionChartPoint {
  date: LocalDate;
  status: NutritionStatus;
  /** The day's value; null on a missed day (or protein not sent). */
  value: number | null;
  target: number | null;
  /** Mean of the tracked days in the 7 days ending here; null with none. */
  avg7: number | null;
}

export interface NutritionChart {
  points: NutritionChartPoint[];
  /** Mean over the range's tracked days (partial days would drag it down). */
  average: number | null;
  /** Tracked days that hit the target: within 10% of it for calories, at or over it for protein. */
  onTarget: number;
  tracked: number;
  partial: number;
  missed: number;
  /** The target in force on the range's last day. */
  latestTarget: number | null;
}

/** Calories are "on target" within this share either side; protein at or over it. */
export const CALORIE_BAND = 0.1;

export function hitsTarget(key: NutritionSeriesKey, value: number, target: number): boolean {
  return key === "calories" ? Math.abs(value - target) <= target * CALORIE_BAND : value >= target;
}

/**
 * The range's days, through today at the latest, from the first day nutrition was ever sent.
 * Null before the first sync, or when the range ends before it.
 */
export function buildNutritionChart(data: Pick<DashboardData, "nutrition" | "dateRange" | "today">, key: NutritionSeriesKey): NutritionChart | null {
  const since = data.nutrition.days.find((d) => d.calories > 0)?.local_date;
  if (!since) return null;
  const to = data.dateRange.to < data.today ? data.dateRange.to : data.today;
  const from = data.dateRange.from > since ? data.dateRange.from : since;
  if (from > to) return null;

  // Six extra days before the range, so the first points' 7-day averages see a full week.
  const days = nutritionDays(data.nutrition.days, data.nutrition.targets, addDays(from, -6), to);
  const valueOf = (i: number) => (days[i].status === "tracked" ? days[i].row![key] : null);
  const points: NutritionChartPoint[] = [];
  for (let i = 6; i < days.length; i++) {
    const d = days[i];
    const week = [0, 1, 2, 3, 4, 5, 6].map((k) => valueOf(i - k)).filter((v): v is number => v !== null);
    points.push({
      date: d.date,
      status: d.status,
      value: d.status === "missing" ? null : d.row![key],
      target: d.target?.[key] ?? null,
      avg7: week.length ? week.reduce((a, b) => a + b, 0) / week.length : null,
    });
  }

  // Today without a sync yet isn't a miss: leave it off the counts (it still draws, empty).
  const counted = points.filter((p) => !(p.date === data.today && p.status === "missing"));
  const tracked = counted.filter((p) => p.status === "tracked" && p.value !== null);
  return {
    points,
    average: tracked.length ? tracked.reduce((a, p) => a + p.value!, 0) / tracked.length : null,
    onTarget: tracked.filter((p) => p.target !== null && hitsTarget(key, p.value!, p.target)).length,
    tracked: counted.filter((p) => p.status === "tracked").length,
    partial: counted.filter((p) => p.status === "partial").length,
    missed: counted.filter((p) => p.status === "missing").length,
    latestTarget: points.at(-1)?.target ?? null,
  };
}
