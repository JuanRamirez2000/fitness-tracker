import { describe, expect, it } from "vitest";
import type { DailyNutrition, NutritionTarget } from "@/lib/data/nutrition";
import { buildNutritionChart } from "./nutrition";

const row = (local_date: string, calories: number, protein_g: number | null = 160): DailyNutrition => ({
  user_id: "00000000-0000-4000-8000-000000000001",
  local_date,
  calories,
  protein_g,
  carbs_g: null,
  fat_g: null,
  source: "apple_health",
  received_at: "2026-12-01T07:30:00Z",
  updated_at: "2026-12-01T07:30:00Z",
});
const targets: NutritionTarget[] = [{ effective_from: "2026-01-01", calories: 2000, protein_g: 150, carbs_g: null, fat_g: null }];
const data = (days: DailyNutrition[], from = "2026-11-24", to = "2026-11-30", today = "2026-12-02") => ({
  nutrition: { days, targets },
  dateRange: { key: "custom" as const, from, to },
  today,
});

describe("buildNutritionChart", () => {
  it("is null before the first sync", () => {
    expect(buildNutritionChart(data([]), "calories")).toBeNull();
  });

  it("draws every day of the range, counting tracked, partial and missed days", () => {
    const days = [row("2026-11-24", 2050), row("2026-11-25", 900), row("2026-11-27", 2500), row("2026-11-28", 1950), row("2026-11-29", 2100), row("2026-11-30", 1800)];
    const c = buildNutritionChart(data(days), "calories")!;
    expect(c.points.map((p) => p.status)).toEqual(["tracked", "partial", "missing", "tracked", "tracked", "tracked", "tracked"]);
    expect(c).toMatchObject({ tracked: 5, partial: 1, missed: 1, latestTarget: 2000 });
    // Within 10% of 2000: 2050, 1950, 2100, 1800. Not 2500.
    expect(c.onTarget).toBe(4);
    expect(c.average).toBeCloseTo((2050 + 2500 + 1950 + 2100 + 1800) / 5);
    expect(c.points[2].value).toBeNull();
  });

  it("counts protein at or over target as on target, and averages tracked days over the week", () => {
    const days = [row("2026-11-28", 2000, 140), row("2026-11-29", 2000, 150), row("2026-11-30", 2000, 190)];
    const c = buildNutritionChart(data(days), "protein_g")!;
    expect(c.onTarget).toBe(2);
    expect(c.points.at(-1)!.avg7).toBeCloseTo((140 + 150 + 190) / 3);
  });

  it("starts at the first sync and doesn't count an unsynced today as missed", () => {
    const c = buildNutritionChart(data([row("2026-12-01", 2000)], "2026-11-01", "2026-12-31", "2026-12-02"), "calories")!;
    expect(c.points.map((p) => p.date)).toEqual(["2026-12-01", "2026-12-02"]);
    expect(c.missed).toBe(0);
  });
});
