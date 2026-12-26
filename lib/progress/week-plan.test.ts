import { describe, expect, it } from "vitest";
import type { PlannedWorkout } from "@/lib/data/planned";
import { testDashboardData, testProfile, testRun } from "@/lib/kpis/testing";
import { parseWorkoutSettings } from "@/lib/workouts/settings";
import { progressWeek } from "./week";
import { hoursTarget, weekScore } from "./week-plan";

const MONDAY = "2026-12-28";
const profile = (settings: Record<string, unknown> = {}) => testProfile({ workout_settings: parseWorkoutSettings(settings) });
const run = (local_date: string, name: string, over: Partial<PlannedWorkout> = {}): PlannedWorkout => ({
  workout_uuid: local_date, local_date, sport: "running", name, description: null, duration_s: 2400, benefit: null, rest_day: false,
  key_workout: false, status: null, plan_name: "Half", source: "garmin", settings: null, steps: null, push_status: null,
  push_error: null, pushed_at: null, provider: "Runna", duration_estimated: false, ...over,
});
// Tue easy, Wed tempo (key), Fri intervals (key), Sun long.
const PLAN = [
  run("2026-12-29", "Easy Run"),
  run("2026-12-30", "Tempo", { key_workout: true }),
  run("2027-01-01", "Intervals", { key_workout: true }),
  run("2027-01-03", "Long Run", { duration_s: 4800 }),
];
const score = (over: Parameters<typeof testDashboardData>[0] = {}, today = MONDAY) =>
  weekScore(testDashboardData({ today, profile: profile(), planHistory: PLAN, ...over }), progressWeek(MONDAY, today), today);

describe("weekScore", () => {
  it("fits swims on the chosen days and counts the planned runs", () => {
    const s = score();
    expect(s.suggested.swim).toEqual(["2026-12-30", "2027-01-03"]);
    expect(s.next).toBe("Next to add: swim Wed.");
    expect(s.rows.find((r) => r.key === "run")!.value).toBe("0 / 4");
  });

  it("drops the rows and suggestions of switched-off features", () => {
    const s = score({ profile: profile({ features: { swim: false } }) });
    expect(s.rows.map((r) => r.key)).toEqual(["hours", "run"]);
    expect(s.suggested).toEqual({ swim: [] });
  });

  it("gives a past week its score only", () => {
    const s = score({}, "2027-01-06");
    expect(s.next).toBeNull();
    expect(s.suggested).toEqual({ swim: [] });
  });
});

describe("hoursTarget", () => {
  const threeHours = [7, 14, 21].map((back) => testRun({ local_date: ["2026-12-21", "2026-12-14", "2026-12-07"][back / 7 - 1], duration_s: 3 * 3600, moving_duration_s: 3 * 3600 }));
  const data = (sleepH: number | null) =>
    testDashboardData({
      profile: profile(),
      activities: threeHours,
      sleep: sleepH === null ? [] : [{ local_date: "2026-12-27", duration_s: sleepH * 3600 } as never],
    });

  it("steps up from the recent average, and holds when sleep is short", () => {
    expect(hoursTarget(data(null), MONDAY)).toMatchObject({ target: 4, held: false });
    expect(hoursTarget(data(5), MONDAY)).toMatchObject({ target: 3, held: true });
  });
});
