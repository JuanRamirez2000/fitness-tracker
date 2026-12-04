import type { DashboardData, KpiDefinition, KpiPoint, KpiValue } from "@/lib/dashboard/types";
import { addDays, type LocalDate } from "@/lib/dates/calendar";
import { fmtDate } from "@/lib/dates/format";
import { nutritionDays, nutritionStats, type NutritionStats } from "@/lib/nutrition/status";
import { clamp } from "./format";

/*
 * The Nutrition tab's stats strip (NUTRITION_KPIS in dashboard.config.ts): the latest synced
 * day's macros against its targets, then how consistently food gets logged. "Latest" is today
 * if a manual run has sent it, else yesterday (lib/nutrition/status.ts, lastSyncedDay).
 */

const stats = (data: DashboardData): NutritionStats => nutritionStats(data.nutrition.days, data.nutrition.targets, data.today);

function dayWord(date: LocalDate, today: LocalDate): string {
  return date === today ? "Today" : date === addDays(today, -1) ? "Yesterday" : fmtDate(date);
}

const num = (n: number) => Math.round(n).toLocaleString("en-US");

type Macro = "calories" | "protein_g" | "carbs_g" | "fat_g";

/** One macro on the latest synced day, against that day's target. */
function macroCard(id: string, label: string, key: Macro, unit: string): KpiDefinition {
  return {
    id,
    label,
    visual: "progress",
    emptyMessage: "Nothing synced yet",
    compute(data: DashboardData): KpiValue | null {
      const s = stats(data);
      if (!s.since) return null;
      const { row, target, status } = s.latestDay;
      const day = dayWord(s.latest, data.today);
      const value = row?.[key] ?? null;
      const goal = target ? target[key] : null;
      if (value === null || status === "missing") {
        return { value: null, unit, tone: "warn", deltaText: "not logged", sub: `${day}${goal ? ` · target ${num(goal)} ${unit}` : ""}` };
      }
      if (goal === null || goal <= 0) return { value, unit, tone: "neutral", sub: `${day} · no target set` };
      const diff = value - goal;
      let tone: KpiValue["tone"] = "neutral";
      let deltaText = `${num(Math.abs(diff))}${unit === "g" ? " g" : ""} ${diff < 0 ? "under" : "over"}`;
      if (key === "protein_g" && diff >= 0) {
        tone = "good";
        deltaText = "target hit";
      } else if (key === "calories") {
        if (status === "partial") {
          tone = "warn";
          deltaText = "partial day";
        } else if (Math.abs(diff) <= goal * 0.1) tone = "good";
      }
      return { value, unit, tone, deltaText, sub: `${day} · target ${num(goal)} ${unit}`, progress: clamp(value / goal, 0, 1) };
    },
    format(v) {
      return { primary: v.value === null ? "–" : num(v.value), delta: v.deltaText, tone: v.tone };
    },
  };
}

export const nutritionCalories = macroCard("nutrition-calories", "Calories", "calories", "kcal");
export const nutritionProtein = macroCard("nutrition-protein", "Protein", "protein_g", "g");
export const nutritionCarbs = macroCard("nutrition-carbs", "Carbs", "carbs_g", "g");
export const nutritionFat = macroCard("nutrition-fat", "Fat", "fat_g", "g");

export const nutritionStreak: KpiDefinition = {
  id: "nutrition-streak",
  label: "Logging streak",
  emptyMessage: "Nothing synced yet",
  compute(data) {
    const s = stats(data);
    if (!s.since) return null;
    return {
      value: s.currentStreak,
      unit: s.currentStreak === 1 ? "day" : "days",
      tone: s.currentStreak > 0 && s.currentStreak >= s.longestStreak ? "good" : "neutral",
      deltaText: s.currentStreak > 0 && s.currentStreak >= s.longestStreak ? "best yet" : undefined,
      sub: `Days in a row, through ${dayWord(s.latest, data.today).toLowerCase()}`,
    };
  },
  format(v) {
    return { primary: String(v.value), delta: v.deltaText, tone: v.tone };
  },
};

export const nutritionLongestStreak: KpiDefinition = {
  id: "nutrition-longest-streak",
  label: "Longest streak",
  emptyMessage: "Nothing synced yet",
  compute(data) {
    const s = stats(data);
    if (!s.since) return null;
    return { value: s.longestStreak, unit: s.longestStreak === 1 ? "day" : "days", tone: "neutral", sub: `Since ${fmtDate(s.since)}` };
  },
  format(v) {
    return { primary: String(v.value), tone: v.tone };
  },
};

function loggedCard(id: string, length: 7 | 30): KpiDefinition {
  return {
    id,
    label: `Logged, ${length} days`,
    visual: "progress",
    emptyMessage: "Nothing synced yet",
    compute(data) {
      const s = stats(data);
      if (!s.since) return null;
      const w = length === 7 ? s.last7 : s.last30;
      return {
        value: w.share * 100,
        unit: "",
        tone: w.share >= 0.9 ? "good" : w.share < 0.6 ? "warn" : "neutral",
        deltaText: w.partial ? `${w.partial} partial` : undefined,
        sub: `${w.logged} of ${w.days} days`,
        progress: w.share,
      };
    },
    format(v) {
      return { primary: `${Math.round(v.value!)}%`, delta: v.deltaText, tone: v.tone };
    },
  };
}

export const nutritionLogged7 = loggedCard("nutrition-logged-7", 7);
export const nutritionLogged30 = loggedCard("nutrition-logged-30", 30);

/** The last 30 synced days' values, for the average cards' sparklines (tracked days only). */
function recentPoints(data: DashboardData, s: NutritionStats, key: "calories" | "protein_g", unit: string): KpiPoint[] {
  const days = nutritionDays(data.nutrition.days, data.nutrition.targets, addDays(s.latest, -29), s.latest);
  return days.flatMap((d) => {
    const v = d.status === "tracked" ? d.row![key] : null;
    return v === null ? [] : [{ date: d.date, value: v, text: `${num(v)} ${unit}` }];
  });
}

function averageCard(id: string, label: string, key: "calories" | "protein_g", unit: string): KpiDefinition {
  return {
    id,
    label,
    visual: "sparkline",
    emptyMessage: "No full days yet",
    compute(data) {
      const s = stats(data);
      const avg = key === "calories" ? s.last7.avgCalories : s.last7.avgProtein;
      if (avg === null) return null;
      const target = s.latestDay.target?.[key] ?? null;
      const diff = target === null ? null : avg - target;
      return {
        value: avg,
        unit,
        tone: "neutral",
        deltaText: diff === null ? undefined : `${num(Math.abs(diff))}${unit === "g" ? " g" : ""} ${diff < 0 ? "under" : "over"}`,
        sub: `7-day avg of ${s.last7.tracked} full ${s.last7.tracked === 1 ? "day" : "days"}`,
        points: recentPoints(data, s, key, unit),
      };
    },
    format(v) {
      return { primary: num(v.value!), delta: v.deltaText, tone: v.tone };
    },
  };
}

export const nutritionAvgCalories = averageCard("nutrition-avg-calories", "Avg calories", "calories", "kcal");
export const nutritionAvgProtein = averageCard("nutrition-avg-protein", "Avg protein", "protein_g", "g");
