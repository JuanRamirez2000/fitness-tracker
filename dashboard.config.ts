import { bodyFat } from "@/lib/kpis/body-fat";
import { climbGain } from "@/lib/kpis/climb-gain";
import { easyPace } from "@/lib/kpis/easy-pace";
import { ftp } from "@/lib/kpis/ftp";
import { hrv } from "@/lib/kpis/hrv";
import { loadRatio } from "@/lib/kpis/load-ratio";
import { loggingStreak } from "@/lib/kpis/logging-streak";
import {
  nutritionAvgCalories,
  nutritionAvgProtein,
  nutritionCalories,
  nutritionCarbs,
  nutritionFat,
  nutritionLogged7,
  nutritionLogged30,
  nutritionLongestStreak,
  nutritionProtein,
  nutritionStreak,
} from "@/lib/kpis/nutrition";
import { progressToGoal } from "@/lib/kpis/progress-to-goal";
import { race5k } from "@/lib/kpis/race-5k";
import { race10k } from "@/lib/kpis/race-10k";
import { restingHr } from "@/lib/kpis/resting-hr";
import { rideHours, rideMiles, swimHours, trainingHours } from "@/lib/kpis/ride-volume";
import { sevenDayAverage } from "@/lib/kpis/seven-day-average";
import { sleepDebt } from "@/lib/kpis/sleep-debt";
import { sleepScore } from "@/lib/kpis/sleep-score";
import { stepsToday } from "@/lib/kpis/steps-today";
import { todaysWeight } from "@/lib/kpis/todays-weight";
import { vo2max } from "@/lib/kpis/vo2max";
import { vo2maxCycling } from "@/lib/kpis/vo2max-cycling";
import { weeklyMiles } from "@/lib/kpis/weekly-miles";
import { weeklyRate } from "@/lib/kpis/weekly-rate";
import type { KpiDefinition } from "@/lib/dashboard/types";

// The cards across the top of the dashboard, in order. Adding one = one new file exporting a
// KpiDefinition plus one line here.
export const KPIS: KpiDefinition[] = [
  // Daily feel
  sleepScore,
  sleepDebt,
  hrv,
  restingHr,
  stepsToday,
  // Weight
  todaysWeight,
  sevenDayAverage,
  weeklyRate,
  progressToGoal,
  bodyFat,
  climbGain,
  loggingStreak,
  // Training
  weeklyMiles,
  easyPace,
  vo2max,
  loadRatio,
  race5k,
  race10k,
  rideMiles,
  rideHours,
  trainingHours,
  ftp,
  vo2maxCycling,
  swimHours,
  // Nutrition
  nutritionCalories,
  nutritionProtein,
  nutritionCarbs,
  nutritionFat,
  nutritionStreak,
  nutritionLongestStreak,
  nutritionLogged7,
  nutritionLogged30,
  nutritionAvgCalories,
  nutritionAvgProtein,
];

// Which KPI cards each tab shows, by id (docs/plan-four-tabs.md). A wide card (span 2) takes
// two columns.
// Home's key metrics, under the readiness and week's-training cards: weight, sleep, fitness.
export const HOME_KPIS: readonly string[] = ["seven-day-average", "weekly-rate", "progress-to-goal", "sleep-score", "sleep-debt", "race-10k", "vo2max"];

// Training's metrics row, beside the easy vs hard card. Swim hours join once swims sync.
export const TRAINING_KPIS: readonly string[] = ["load-ratio", "training-hours", "weekly-miles", "ftp", "vo2max-cycling"];

// Weight's "Where am I today?" row: six units.
export const WEIGHT_KPIS: readonly string[] = ["todays-weight", "seven-day-average", "weekly-rate", "progress-to-goal", "climb-gain", "logging-streak"];

// Nutrition's stats strip: the latest synced day's macros against target (four units), then
// how consistently food gets logged (six).
export const NUTRITION_DAY_KPIS: readonly string[] = ["nutrition-calories", "nutrition-protein", "nutrition-carbs", "nutrition-fat"];
export const NUTRITION_CONSISTENCY_KPIS: readonly string[] = [
  "nutrition-streak",
  "nutrition-longest-streak",
  "nutrition-logged-7",
  "nutrition-logged-30",
  "nutrition-avg-calories",
  "nutrition-avg-protein",
];
