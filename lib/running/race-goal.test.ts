import { describe, expect, it } from "vitest";
import { parseWorkoutSettings } from "@/lib/workouts/settings";
import { fuelTip } from "./fuel";
import { raceGoal } from "./race-goal";

const data = (today: string, training: { local_date: string; race_half_s: number | null }[] = []) =>
  ({ today, training, activities: [], profile: { workout_settings: parseWorkoutSettings(null) } }) as unknown as Parameters<typeof raceGoal>[0];

describe("raceGoal", () => {
  it("slows the latest prediction for altitude", () => {
    const goal = raceGoal(data("2026-12-26", [{ local_date: "2026-12-25", race_half_s: 8447 }]))!;
    expect(goal).toMatchObject({ weeksToRace: 23, goalS: 9000, predictedS: 8447, atRaceS: 8785, longestRunMi: 0 });
  });

  it("works without a prediction and ends after the race", () => {
    expect(raceGoal(data("2026-12-26"))!.atRaceS).toBeNull();
    expect(raceGoal(data("2027-06-06"))).toBeNull();
  });
});

describe("fuelTip", () => {
  it("scales with the run's length and skips other sports", () => {
    expect(fuelTip("run", 30 * 60)).toContain("water is enough");
    expect(fuelTip("run", 60 * 60)).toContain("carb snack");
    expect(fuelTip("run", 90 * 60)).toContain("an hour");
    expect(fuelTip("swim", 90 * 60)).toBeNull();
  });
});
