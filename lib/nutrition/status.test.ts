import { describe, expect, it } from "vitest";
import type { DailyNutrition, NutritionTarget } from "@/lib/data/nutrition";
import { addDays } from "@/lib/dates/calendar";
import { currentStreak, dayStatus, lastSyncedDay, longestStreak, nutritionDays, nutritionStats, targetOn } from "./status";

const TODAY = "2026-12-02";

const row = (local_date: string, calories: number, protein_g: number | null = 150): DailyNutrition => ({
  user_id: "00000000-0000-4000-8000-000000000001",
  local_date,
  calories,
  protein_g,
  carbs_g: 200,
  fat_g: 70,
  source: "apple_health",
  received_at: "2026-12-02T07:30:00Z",
  updated_at: "2026-12-02T07:30:00Z",
});

const target = (effective_from: string, calories: number): NutritionTarget => ({ effective_from, calories, protein_g: 170, carbs_g: 220, fat_g: 70 });

/** Rows for `n` consecutive days ending at `end`. */
const run = (end: string, n: number, calories = 2000) => Array.from({ length: n }, (_, i) => row(addDays(end, -(n - 1 - i)), calories));

describe("dayStatus", () => {
  const t = target("2026-01-01", 2000);

  it("is missing with no row or a 0 kcal row", () => {
    expect(dayStatus(undefined, t)).toBe("missing");
    expect(dayStatus(row(TODAY, 0), t)).toBe("missing");
  });

  it("is partial under 65% of the calorie target, tracked from 65% up", () => {
    expect(dayStatus(row(TODAY, 1299), t)).toBe("partial");
    expect(dayStatus(row(TODAY, 1300), t)).toBe("tracked");
    expect(dayStatus(row(TODAY, 3200), t)).toBe("tracked");
  });

  it("counts any calories as tracked when no target is set", () => {
    expect(dayStatus(row(TODAY, 400), null)).toBe("tracked");
  });
});

describe("targetOn", () => {
  const targets = [target("2026-12-01", 2100), target("2026-10-01", 2400)];

  it("picks the latest target in force on the day, whatever the order", () => {
    expect(targetOn("2026-09-30", targets)).toBeNull();
    expect(targetOn("2026-11-30", targets)?.calories).toBe(2400);
    expect(targetOn("2026-12-01", targets)?.calories).toBe(2100);
  });

  it("judges a past day against the target it had", () => {
    const days = nutritionDays([row("2026-11-30", 1500), row("2026-12-01", 1500)], targets, "2026-11-30", "2026-12-01");
    // 1500 < 65% of 2400 (1560) but not of 2100 (1365).
    expect(days.map((d) => d.status)).toEqual(["partial", "tracked"]);
  });
});

describe("currentStreak", () => {
  const logged = (dates: string[]) => (d: string) => dates.includes(d);

  it("counts back from today when today has synced", () => {
    expect(currentStreak(logged(["2026-11-30", "2026-12-01", "2026-12-02"]), TODAY, "2026-11-01")).toBe(3);
  });

  it("doesn't break on a today that hasn't synced yet", () => {
    expect(currentStreak(logged(["2026-11-30", "2026-12-01"]), TODAY, "2026-11-01")).toBe(2);
  });

  it("is 0 when yesterday was missed too", () => {
    expect(currentStreak(logged(["2026-11-29", "2026-11-30"]), TODAY, "2026-11-01")).toBe(0);
  });

  it("never counts days before nutrition was first sent", () => {
    expect(currentStreak(() => true, TODAY, "2026-11-28")).toBe(5);
  });
});

describe("longestStreak", () => {
  it("finds the longest run, partial days included", () => {
    const s = (x: string) => ({ status: x === "t" ? "tracked" : x === "p" ? "partial" : "missing" }) as const;
    expect(longestStreak([..."ttmtptttm"].map(s))).toBe(5);
    expect(longestStreak([])).toBe(0);
  });
});

describe("lastSyncedDay", () => {
  it("is today once today has calories, else yesterday", () => {
    expect(lastSyncedDay([row(TODAY, 1800)], TODAY)).toBe(TODAY);
    expect(lastSyncedDay([row(TODAY, 0)], TODAY)).toBe("2026-12-01");
    expect(lastSyncedDay([], TODAY)).toBe("2026-12-01");
  });
});

describe("nutritionStats", () => {
  it("is empty but well-formed before the first sync", () => {
    const s = nutritionStats([], [], TODAY);
    expect(s).toMatchObject({ since: null, currentStreak: 0, longestStreak: 0, last7: { logged: 0, share: 0, avgCalories: null } });
  });

  it("ends the windows at yesterday until today syncs, counting partial days apart", () => {
    const rows = [
      ...run("2026-11-25", 20), // Nov 6 - Nov 25, a 20-day run
      row("2026-11-27", 900), // partial against 2000
      row("2026-11-28", 2100),
      row("2026-11-29", 2200),
      row("2026-11-30", 2300),
      row("2026-12-01", 2400, null),
    ];
    const s = nutritionStats(rows, [target("2026-01-01", 2000)], TODAY);
    expect(s.latest).toBe("2026-12-01");
    expect(s.currentStreak).toBe(5); // Nov 27 - Dec 1; Nov 26 is the gap
    expect(s.longestStreak).toBe(20);
    expect(s.last7).toMatchObject({ days: 7, tracked: 5, partial: 1, logged: 6 }); // Nov 25 - Dec 1
    expect(s.last7.share).toBeCloseTo(6 / 7);
    // Tracked days only: Nov 25 (2000), 28, 29, 30, Dec 1.
    expect(s.last7.avgCalories).toBeCloseTo((2000 + 2100 + 2200 + 2300 + 2400) / 5);
    expect(s.last7.avgProtein).toBe(150); // Dec 1 has no protein
    expect(s.last30).toMatchObject({ tracked: 24, partial: 1, logged: 25 }); // Nov 2 - Dec 1
  });
});
