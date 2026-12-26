import type { DashboardData, KpiTone } from "@/lib/dashboard/types";
import { addDays, diffDays, mondayOf, weekdayOf, type LocalDate } from "@/lib/dates/calendar";
import { sportOf } from "@/lib/sport";
import { sessionSport } from "@/lib/workouts/plan";
import { toPlannedSession } from "@/lib/workouts/session";
import type { ProgressWeek } from "./week";

/**
 * The week's plan and scorecard: what's done against what's aimed for, where the lifts and swims
 * fit around the running plan, a training-time target built from recent weeks, and one thing to
 * do next. Pure, unit-tested (week-plan.test.ts).
 */

export const LIFTS_PER_WEEK = 2;
export const SWIMS_PER_WEEK = 2;
/** A lift logged by hand counts this long toward training time. */
export const LOGGED_LIFT_HOURS = 0.75;
/** A night at least this long counts, and a week averaging under SHORT_SLEEP_H holds the ramp. */
export const SLEEP_GOAL_H = 7;
const SHORT_SLEEP_H = 6;
/** The most one week's training target rises over the recent average. */
const RAMP_STEP_H = 0.75;
const MIN_TARGET_H = 3;
/** Weekly loss inside this range is on track; past the top is too fast. */
const LOSS_MIN_LB = 0.5;
const LOSS_MAX_LB = 2;
/** A planned run this long is the long run: no lifting on it. */
const LONG_RUN_S = 60 * 60;

export interface ScoreRow {
  key: "hours" | "run" | "lift" | "swim" | "sleep" | "weight";
  label: string;
  value: string;
  sub: string;
  tone: KpiTone;
}

export interface WeekScore {
  rows: ScoreRow[];
  /** Days still open this week for what's left, current week only. */
  suggested: { lift: LocalDate[]; swim: LocalDate[] };
  /** One instruction, current week only. */
  next: string | null;
}

type Input = Pick<DashboardData, "activities" | "planHistory" | "sleep" | "weightTrend" | "profile">;

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const weekdayShort = (date: LocalDate) => WEEKDAY[weekdayOf(date)];

const between = (date: LocalDate, from: LocalDate, to: LocalDate) => date >= from && date <= to;
const round1 = (n: number) => Math.round(n * 10) / 10;

/** The days with a lift: recorded on the watch, or logged by hand. */
export function liftDays(activities: readonly { activity_type: string; local_date: LocalDate }[], logged: readonly LocalDate[]): Set<LocalDate> {
  return new Set([...activities.filter((a) => a.activity_type.includes("strength")).map((a) => a.local_date), ...logged]);
}

function hoursBetween(data: Input, from: LocalDate, to: LocalDate): number {
  const acts = data.activities.filter((a) => between(a.local_date, from, to));
  const recorded = acts.reduce((s, a) => s + (a.moving_duration_s ?? a.duration_s), 0) / 3600;
  const onWatch = liftDays(acts, []);
  const byHand = data.profile.workout_settings.lift_days.filter((d) => between(d, from, to) && !onWatch.has(d));
  return recorded + byHand.length * LOGGED_LIFT_HOURS;
}

function averageSleepH(data: Input, from: LocalDate, to: LocalDate): number | null {
  const nights = data.sleep.filter((s) => between(s.local_date, from, to) && s.duration_s !== null);
  return nights.length ? nights.reduce((sum, s) => sum + s.duration_s!, 0) / nights.length / 3600 : null;
}

/** This week's training time target: the last three full weeks' average plus one step, never
 * past the weekly limit, and no step up while sleep is short. */
export function hoursTarget(data: Input, monday: LocalDate): { target: number; base: number; held: boolean } {
  const base = hoursBetween(data, addDays(monday, -21), addDays(monday, -1)) / 3;
  const sleep = averageSleepH(data, addDays(monday, -7), addDays(monday, -1));
  const held = sleep !== null && sleep < SHORT_SLEEP_H;
  const raw = Math.max(MIN_TARGET_H, held ? base : base + RAMP_STEP_H);
  const target = Math.min(data.profile.workout_settings.weekly_hours_max, Math.round(raw * 2) / 2);
  return { target, base, held };
}

/** Picks up to `count` days, keeping them apart when there's room to. */
function spread(days: LocalDate[], count: number, taken: readonly LocalDate[]): LocalDate[] {
  const picked: LocalDate[] = [];
  const near = (d: LocalDate) => [...taken, ...picked].some((x) => Math.abs(diffDays(d, x)) <= 1);
  for (const d of days) if (picked.length < count && !near(d)) picked.push(d);
  for (const d of days) if (picked.length < count && !picked.includes(d) && !taken.includes(d)) picked.push(d);
  return picked.sort();
}

export function weekScore(data: Input, week: ProgressWeek, today: LocalDate): WeekScore {
  const settings = data.profile.workout_settings;
  const { features } = settings;
  const inWeek = (d: LocalDate) => between(d, week.monday, week.through);
  const current = week.monday === mondayOf(today);
  const rows: ScoreRow[] = [];

  const hours = hoursBetween(data, week.monday, week.through);
  const target = hoursTarget(data, week.monday);
  rows.push({
    key: "hours",
    label: "Training time",
    value: `${round1(hours)} / ${target.target} h`,
    sub: target.held ? "held: short sleep" : `lately ${round1(target.base)} h a week`,
    tone: hours >= target.target ? "good" : "neutral",
  });

  const sessions = data.planHistory.filter((s) => !s.rest_day);
  const planned = sessions.map(toPlannedSession).filter((s) => between(s.local_date, week.monday, week.sunday));
  const runsPlanned = planned.filter((s) => sessionSport(s) === "run").length;
  const done = (sport: "run" | "swim") => data.activities.filter((a) => inWeek(a.local_date) && sportOf(a.activity_type) === sport);
  const count = (key: ScoreRow["key"], label: string, n: number, of: number, sub: string) =>
    rows.push({ key, label, value: `${n} / ${of}`, sub, tone: n >= of ? "good" : "neutral" });

  if (features.run) {
    const runs = done("run").length;
    if (runsPlanned) count("run", "Runs", runs, runsPlanned, "from your plan");
    else rows.push({ key: "run", label: "Runs", value: String(runs), sub: "no run plan this week", tone: "neutral" });
  }

  const lifted = liftDays(data.activities, settings.lift_days);
  const lifts = [...lifted].filter(inWeek).sort();
  if (features.lift) count("lift", "Lifts", lifts.length, LIFTS_PER_WEEK, lifts.map(weekdayShort).join(", ") || "none yet");
  const swims = [...new Set(done("swim").map((a) => a.local_date))].sort();
  if (features.swim) count("swim", "Swims", swims.length, SWIMS_PER_WEEK, swims.map(weekdayShort).join(", ") || "none yet");

  const nights = data.sleep.filter((s) => inWeek(s.local_date) && s.duration_s !== null);
  const sleepAvg = averageSleepH(data, week.monday, week.through);
  if (features.recovery && sleepAvg !== null) {
    const good = nights.filter((s) => s.duration_s! >= SLEEP_GOAL_H * 3600).length;
    rows.push({
      key: "sleep",
      label: `Nights of ${SLEEP_GOAL_H} h+`,
      value: `${good} / ${nights.length}`,
      sub: `average ${round1(sleepAvg)} h`,
      tone: sleepAvg < SHORT_SLEEP_H ? "warn" : good >= nights.length / 2 ? "good" : "neutral",
    });
  }

  let lost: number | null = null;
  if (features.weight) {
    const at = (date: LocalDate) => data.weightTrend.filter((r) => r.local_date <= date).at(-1);
    const end = at(week.through);
    const start = at(addDays(week.through, -7));
    if (end && start && diffDays(end.local_date, start.local_date) >= 4) {
      lost = ((start.avg7_lb - end.avg7_lb) / diffDays(end.local_date, start.local_date)) * 7;
      rows.push({
        key: "weight",
        label: "Weight, 7 days",
        value: `${lost > 0 ? "−" : "+"}${Math.abs(lost).toFixed(1)} lb`,
        sub: lost > LOSS_MAX_LB ? "too fast" : lost >= LOSS_MIN_LB ? "on track" : "flat",
        tone: lost > LOSS_MAX_LB ? "warn" : lost >= LOSS_MIN_LB ? "good" : "neutral",
      });
    }
  }

  const suggested: WeekScore["suggested"] = { lift: [], swim: [] };
  if (!current) return { rows, suggested, next: null };

  const open = Array.from({ length: diffDays(week.sunday, today) + 1 }, (_, i) => addDays(today, i));
  const all = sessions.map(toPlannedSession);
  const on = (date: LocalDate) => all.filter((s) => s.local_date === date);
  const isLong = (date: LocalDate) =>
    on(date).some((s) => sessionSport(s) === "run" && ((s.duration_s ?? 0) >= LONG_RUN_S || /long/i.test(s.name ?? "")));
  const isKey = (date: LocalDate) => on(date).some((s) => s.key_workout);
  if (features.lift) {
    // Legs stay fresh for the next day's key session; a hard day is a good day to lift on.
    const days = open.filter((d) => !lifted.has(d) && !isLong(d) && !isKey(addDays(d, 1)));
    days.sort((a, b) => Number(isKey(b)) - Number(isKey(a)) || a.localeCompare(b));
    suggested.lift = spread(days, LIFTS_PER_WEEK - lifts.length, lifts);
  }
  if (features.swim) {
    const days = open.filter((d) => !swims.includes(d));
    const preferred = (d: LocalDate) => Number(settings.swim_days.includes(weekdayOf(d)));
    days.sort((a, b) => preferred(b) - preferred(a) || a.localeCompare(b));
    suggested.swim = spread(days, SWIMS_PER_WEEK - swims.length, swims);
  }

  const name = (d: LocalDate) => (d === today ? "today" : weekdayShort(d));
  const lastWeekSleep = features.recovery ? averageSleepH(data, addDays(today, -6), today) : null;
  const what = [
    suggested.lift[0] && { date: suggested.lift[0], text: "lift" },
    suggested.swim[0] && { date: suggested.swim[0], text: "swim" },
  ].filter((x): x is { date: LocalDate; text: string } => Boolean(x));
  what.sort((a, b) => a.date.localeCompare(b.date));
  const next =
    lastWeekSleep !== null && lastWeekSleep < SHORT_SLEEP_H
      ? `Sleep first: you're averaging ${round1(lastWeekSleep)} h. Get to bed earlier and add nothing extra.`
      : lost !== null && lost > LOSS_MAX_LB
        ? "You're losing weight too fast to train well. Eat more around your runs."
        : what.length
          ? `Next to add: ${what[0].text} ${name(what[0].date)}.`
          : "Nothing left to add this week. Stick to the run plan.";
  return { rows, suggested, next };
}
