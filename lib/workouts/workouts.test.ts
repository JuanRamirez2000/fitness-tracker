import { parseForecast, rideProblem, type DayWeather } from "./weather";
import { describe, expect, it } from "vitest";
import { buildWorkout, kindsFor, resolveKind } from "./build";
import { stepLine, workoutLines } from "./describe";
import { toGarminWorkout } from "./garmin";
import { coachedBy, coachedSports, phaseOn, planLabel, plannedMinutes, warningsFor, weekPlan, type PlannedSession } from "./plan";
import { effectiveFtp, parseWorkoutSettings } from "./settings";
import { bestFit } from "./steps";
import type { Block, Step } from "./types";

const CTX = { swimStage: 0 as const, ftpW: 139 };
const POOL = { length: 25, unit: "yard" as const };
const DESCRIBE = { ftpW: 139, hrZones: [[101, 120], [121, 140], [141, 160], [161, 180], [181, 201]] as [number, number][], pool: POOL };

function flat(blocks: Block[]): Step[] {
  return blocks.flatMap((b) => (b.kind === "repeat" ? b.steps : [b]));
}

describe("buildWorkout", () => {
  it.each([
    ["run", "easy", 30],
    ["run", "tempo", 45],
    ["run", "intervals", 45],
    ["ride", "endurance", 60],
    ["ride", "sweetspot", 50],
    ["ride", "threshold", 55],
    ["swim", "skills", 30],
  ] as const)("%s %s fills about %d minutes", (sport, kind, minutes) => {
    const w = buildWorkout({ sport, kind, effort: 3, minutes }, CTX);
    expect(w.kind).toBe(kind);
    expect(Math.abs(w.seconds / 60 - minutes)).toBeLessThanOrEqual(4);
  });

  it("auto picks the template by effort", () => {
    expect(buildWorkout({ sport: "run", kind: "auto", effort: 2, minutes: 30 }, CTX).kind).toBe("easy");
    expect(buildWorkout({ sport: "ride", kind: "auto", effort: 4, minutes: 50 }, CTX).kind).toBe("sweetspot");
  });

  it("clamps minutes to the template's range", () => {
    const w = buildWorkout({ sport: "run", kind: "brick", effort: 2, minutes: 90 }, CTX);
    expect(w.seconds).toBeLessThanOrEqual(30 * 60);
  });

  it("keeps swim templates above the athlete's stage out", () => {
    expect(kindsFor("swim", CTX).map((k) => k.key)).toEqual(["skills"]);
    expect(resolveKind("swim", "race", 5, CTX).key).toBe("skills");
    expect(kindsFor("swim", { ...CTX, swimStage: 3 }).map((k) => k.key)).toEqual(["skills", "build", "endurance", "race"]);
  });

  it("rides fall back to HR zones without an FTP", () => {
    const w = buildWorkout({ sport: "ride", kind: "sweetspot", effort: 4, minutes: 50 }, { ...CTX, ftpW: null });
    expect(flat(w.blocks).every((s) => s.target.by !== "power")).toBe(true);
  });

  it("a beginner's swim is drills, kicking and rest, never a freestyle length", () => {
    const steps = flat(buildWorkout({ sport: "swim", kind: "auto", effort: 2, minutes: 25 }, CTX).blocks);
    expect(steps.some((s) => s.stroke === "free")).toBe(false);
    expect(steps.some((s) => s.equipment === "kickboard")).toBe(true);
    expect(steps.some((s) => s.kind === "rest")).toBe(true);
  });
});

describe("bestFit", () => {
  it("picks the block length and count closest to the time", () => {
    expect(bestFit(30 * 60, [6, 8, 10].map((m) => m * 60), 120, 2, 4)).toEqual({ blockSeconds: 480, times: 3 });
  });
});

describe("toGarminWorkout", () => {
  it("power targets go as watts rounded to 5, HR targets as Garmin zones", () => {
    const ride = toGarminWorkout(buildWorkout({ sport: "ride", kind: "sweetspot", effort: 4, minutes: 50 }, CTX), { ftpW: 139, pool: POOL });
    const steps = (ride.workoutSegments as { workoutSteps: Record<string, unknown>[] }[])[0].workoutSteps;
    const work = (steps[1].workoutSteps as Record<string, unknown>[])[0];
    expect(work.targetValueOne).toBe(120);
    expect(work.targetValueTwo).toBe(130);
    expect(ride.sportType).toMatchObject({ sportTypeKey: "cycling" });

    const run = toGarminWorkout(buildWorkout({ sport: "run", kind: "easy", effort: 2, minutes: 30 }, CTX), { ftpW: null, pool: POOL });
    const runSteps = (run.workoutSegments as { workoutSteps: Record<string, unknown>[] }[])[0].workoutSteps;
    expect(runSteps[1]).toMatchObject({ zoneNumber: 2, targetType: { workoutTargetTypeKey: "heart.rate.zone" } });
  });

  it("swims carry the pool, lengths in meters, fixed rest and strokes", () => {
    const swim = toGarminWorkout(buildWorkout({ sport: "swim", kind: "build", effort: 3, minutes: 30 }, { ...CTX, swimStage: 1 }), { ftpW: null, pool: POOL });
    expect(swim).toMatchObject({ poolLength: 25, poolLengthUnit: { unitKey: "yard" } });
    const steps = (swim.workoutSegments as { workoutSteps: Record<string, unknown>[] }[])[0].workoutSteps;
    const [length, rest] = steps[1].workoutSteps as Record<string, unknown>[];
    expect(length).toMatchObject({ endConditionValue: 22.86, strokeType: { strokeTypeKey: "free" } });
    expect(rest).toMatchObject({ endCondition: { conditionTypeKey: "fixed.rest" } });
    expect(rest.targetType).toBeUndefined();
  });

  it("numbers steps in order through repeat groups", () => {
    const w = toGarminWorkout(buildWorkout({ sport: "run", kind: "strides", effort: 3, minutes: 30 }, CTX), { ftpW: null, pool: POOL });
    const steps = (w.workoutSegments as { workoutSteps: Record<string, unknown>[] }[])[0].workoutSteps;
    const orders = steps.flatMap((s) => [s.stepOrder, ...((s.workoutSteps as Record<string, unknown>[] | undefined) ?? []).map((c) => c.stepOrder)]);
    expect(orders).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe("describe", () => {
  it("names targets in the athlete's own numbers", () => {
    const w = buildWorkout({ sport: "ride", kind: "sweetspot", effort: 4, minutes: 50 }, CTX);
    expect(workoutLines(w.blocks, DESCRIBE).join("\n")).toContain("120–130 W");
    expect(stepLine({ kind: "work", length: { by: "time", seconds: 600 }, target: { by: "hr", zone: 2 } }, DESCRIBE)).toBe("Work · 10 min · Zone 2 · 121–140 bpm");
    expect(stepLine({ kind: "work", length: { by: "lengths", count: 2 }, target: { by: "none" }, stroke: "free" }, DESCRIBE)).toBe(
      "Work · 2 lengths (50 yd) · freestyle",
    );
  });
});

describe("settings", () => {
  it("defaults to the Grand Teton half, a 25 yd pool, 10 h a week and no bike", () => {
    const s = parseWorkoutSettings(null);
    expect(s.race).toMatchObject({ date: "2027-06-05", goal_time_s: 9000 });
    expect(s.weekly_hours_max).toBe(10);
    expect(s.features.ride).toBe(false);
    expect(s.pool).toEqual(POOL);
    expect(s.swim_days).toEqual([0, 3]);
  });

  it("FTP: own setting, then 95% of best 20 minutes, then Garmin's", () => {
    const s = parseWorkoutSettings({});
    expect(effectiveFtp({ ...s, ftp_w: 180 }, 146, 222)).toEqual({ watts: 180, source: "setting" });
    expect(effectiveFtp(s, 146, 222)).toEqual({ watts: 139, source: "estimate" });
    expect(effectiveFtp(s, null, 222)).toEqual({ watts: 222, source: "garmin" });
  });
});

describe("phaseOn", () => {
  const race = { name: "Sprint", date: "2027-04-11" };
  it.each([
    ["2026-11-14", "base"],
    ["2027-01-03", "build"],
    ["2027-03-29", "taper"],
    ["2027-04-11", "race"],
    ["2027-04-20", "recovery"],
    ["2027-06-01", "offseason"],
  ])("%s is %s", (today, key) => {
    expect(phaseOn(today, race).key).toBe(key);
  });
});

// The week the Cycling Coach plan had on 2026-11-14: long ride Sat, base Sun, rest Mon,
// tempo Tue (key), base Wed, rest Thu.
const COACH: PlannedSession[] = [
  ["2026-11-14", "Long Ride", 5400, true, false],
  ["2026-11-15", "Base", 5400, false, false],
  ["2026-11-16", null, null, false, true],
  ["2026-11-17", "Tempo", 3720, true, false],
  ["2026-11-18", "Base", 3180, false, false],
  ["2026-11-19", null, null, false, true],
  ["2026-11-20", "Anaerobic", 4140, true, false],
].map(([local_date, name, duration_s, key_workout, rest_day], i) => ({
  workout_uuid: `c${i}`,
  local_date: local_date as string,
  sport: rest_day ? null : "cycling",
  name: name as string | null,
  duration_s: duration_s as number | null,
  key_workout: key_workout as boolean,
  rest_day: rest_day as boolean,
  plan_name: "2027 Fitness Plan",
  source: "garmin" as const,
}));

const RECENT = [
  { local_date: "2026-11-09", activity_type: "running", duration_s: 32 * 60 },
  { local_date: "2026-11-07", activity_type: "running", duration_s: 34 * 60 },
  { local_date: "2026-11-04", activity_type: "running", duration_s: 20 * 60 },
  { local_date: "2026-11-12", activity_type: "indoor_cycling", duration_s: 21 * 60 },
];

// A rider with a 7 h week, for the ride and hour-limit rules.
const RIDER = parseWorkoutSettings({ weekly_hours_max: 7, features: { ride: true } });

describe("weekPlan", () => {
  it("suggests nothing for a sport that's switched off", () => {
    const off = weekPlan({ today: "2026-11-14", planned: [], recent: RECENT, settings: parseWorkoutSettings({ features: { swim: false } }) });
    expect(off.suggestions.map((s) => s.sport)).not.toContain("swim");
    expect(off.suggestions.map((s) => s.sport)).not.toContain("ride");
  });

  const plan = weekPlan({ today: "2026-11-14", planned: COACH, recent: RECENT, settings: RIDER });

  it("sees cycling as coached", () => {
    expect(coachedSports(COACH, "2026-11-14")).toEqual(["ride"]);
    expect(plan.coached).toEqual(["ride"]);
  });

  it("suggests a Sunday swim, an easy run on the first rest day and a brick after the long ride, no rides", () => {
    const byKey = plan.suggestions.map((s) => `${s.date} ${s.sport} ${s.kind}`);
    expect(byKey).toContain("2026-11-15 swim auto");
    expect(byKey).toContain("2026-11-16 run easy");
    expect(byKey).toContain("2026-11-14 run brick");
    expect(plan.suggestions.some((s) => s.sport === "ride")).toBe(false);
  });

  it("keeps the last rest day of the week fully off", () => {
    expect(plan.suggestions.some((s) => s.date === "2026-11-19")).toBe(false);
  });

  it("reads recent running", () => {
    expect(plan.longestRecent.run).toBe(34);
    expect(plan.typicalRecent.run).toBe(32);
  });

  it("warns about hard efforts before a key session, the hour limit and big jumps", () => {
    const warnings = warningsFor({ sport: "run", date: "2026-11-16", effort: 4, minutes: 60 }, plan);
    expect(warnings.join(" ")).toMatch(/next day has a key Coach session \(Tempo\)/);
    expect(warnings.join(" ")).toMatch(/rest day/);
    expect(warnings.join(" ")).toMatch(/over your 7 h limit/);
    expect(warnings.join(" ")).toMatch(/Longer than any run/);
  });

  it("treats a running Coach plan the other way round", () => {
    const running = COACH.map((s) => ({ ...s, sport: s.sport ? "running" : null }));
    const p = weekPlan({ today: "2026-11-14", planned: running, recent: RECENT, settings: RIDER });
    expect(p.coached).toEqual(["run"]);
    expect(p.suggestions.some((s) => s.sport === "ride")).toBe(true);
    expect(p.suggestions.some((s) => s.sport === "run")).toBe(false);
  });

  it("plans rides and a swim around a Runna running week", () => {
    // The Runna week imported on 2026-11-17: easy Wed, tempo Fri, long run Sun, no rest rows.
    const runna: PlannedSession[] = [
      ["2026-11-18", "Easy Run", 2160, false],
      ["2026-11-20", "Tempo", 2160, true],
      ["2026-11-22", "Long Run", 3240, true],
    ].map(([local_date, name, duration_s, key_workout], i) => ({
      workout_uuid: `r${i}`, local_date: local_date as string, sport: "running", name: name as string, duration_s: duration_s as number,
      key_workout: key_workout as boolean, rest_day: false, plan_name: "10k Plan", provider: "Runna", duration_estimated: true, source: "garmin" as const,
    }));
    const p = weekPlan({ today: "2026-11-17", planned: runna, recent: RECENT, settings: RIDER });
    expect(p.coached).toEqual(["run"]);
    expect(planLabel(runna[0])).toBe("Runna");
    expect(plannedMinutes(runna[0])).toBe("~36 min");
    expect(coachedBy(runna, "2026-11-17")).toEqual({ run: "Runna (10k Plan)" });
    const byKey = p.suggestions.map((s) => `${s.date} ${s.sport} ${s.kind}`);
    expect(byKey).toEqual(["2026-11-17 ride endurance", "2026-11-18 swim auto", "2026-11-21 ride outdoor", "2026-11-22 swim auto"]);
    // Nothing hard the day before the tempo.
    expect(warningsFor({ sport: "ride", date: "2026-11-19", effort: 4, minutes: 45 }, p).join(" ")).toMatch(/next day has a key Runna session \(Tempo\)/);
  });

  it("moves the outdoor ride to a dry day, or inside when the whole weekend is bad", () => {
    const runna: PlannedSession[] = [
      { workout_uuid: "t", local_date: "2026-11-20", sport: "running", name: "Tempo", duration_s: 2160, key_workout: true, rest_day: false, plan_name: "10k Plan", provider: "Runna", source: "garmin" },
    ];
    const day = (date: string, over: Partial<DayWeather> = {}): DayWeather => {
      const d = { highF: 70, lowF: 55, rainChance: 0, rainIn: 0, windMph: 8, ...over };
      return { date, ...d, problem: rideProblem(d) };
    };
    const settings = RIDER;
    const wetSaturday = weekPlan({ today: "2026-11-17", planned: runna, recent: RECENT, settings, weather: [day("2026-11-21", { rainChance: 80 }), day("2026-11-22")] });
    const outdoor = wetSaturday.suggestions.find((s) => s.kind === "outdoor")!;
    expect(outdoor.date).toBe("2026-11-22");
    expect(outdoor.why).toContain("a high of 70°F, dry");
    const badWeekend = weekPlan({ today: "2026-11-17", planned: runna, recent: RECENT, settings, weather: [day("2026-11-21", { windMph: 25 }), day("2026-11-22", { highF: 100 })] });
    expect(badWeekend.suggestions.some((s) => s.kind === "outdoor")).toBe(false);
    expect(badWeekend.suggestions.find((s) => s.date === "2026-11-21" && s.sport === "ride")!.why).toMatch(/wind to 25 mph, so the weekend ride moves inside/);
  });

  it("parses Open-Meteo's daily forecast", () => {
    const days = parseForecast({
      daily: {
        time: ["2026-11-21", "2026-11-22"],
        temperature_2m_max: [68.4, null],
        temperature_2m_min: [51, null],
        precipitation_probability_max: [65, null],
        precipitation_sum: [0.2, null],
        wind_speed_10m_max: [9.6, null],
      },
    });
    expect(days).toEqual([{ date: "2026-11-21", highF: 68, lowF: 51, rainChance: 65, rainIn: 0.2, windMph: 10, problem: "65% chance of rain" }]);
  });

  it("lets each plan own its sport, and counts workouts made in Garmin Connect from two on", () => {
    const session = (local_date: string, sport: string, over: Partial<PlannedSession> = {}): PlannedSession => ({
      workout_uuid: `${local_date}-${sport}`, local_date, sport, name: "Workout", duration_s: 3600, key_workout: false, rest_day: false,
      plan_name: null, provider: null, source: "garmin", ...over,
    });
    const runna = session("2026-11-18", "running", { provider: "Runna", plan_name: "10k Plan" });
    const coach = session("2026-11-19", "cycling", { provider: "Garmin Coach", plan_name: "Getting into cycling" });
    const both = weekPlan({ today: "2026-11-17", planned: [runna, coach], recent: RECENT, settings: RIDER });
    expect(both.coached).toEqual(["ride", "run"]);
    expect(new Set(both.suggestions.map((s) => s.sport))).toEqual(new Set(["swim"]));
    expect(coachedBy([runna, coach], "2026-11-17")).toEqual({ run: "Runna (10k Plan)", ride: "Garmin Coach (Getting into cycling)" });

    // One swim made in Garmin Connect is a one-off; two in the next two weeks are a plan.
    const swim1 = session("2026-11-20", "lap_swimming");
    expect(coachedSports([swim1], "2026-11-17")).toEqual([]);
    expect(planLabel(swim1)).toBe("Calendar");
    expect(coachedSports([swim1, session("2026-11-27", "lap_swimming")], "2026-11-17")).toEqual(["swim"]);
    // The tracker's own workouts never make a sport coached.
    expect(coachedSports([session("2026-11-20", "ride", { source: "self" }), session("2026-11-21", "ride", { source: "self" })], "2026-11-17")).toEqual([]);
  });
});
