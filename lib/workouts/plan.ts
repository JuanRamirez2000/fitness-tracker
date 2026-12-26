import { addDays, diffDays, weekdayOf, type LocalDate } from "@/lib/dates/calendar";
import { SPORTS, sportOf, type ActiveSport } from "@/lib/sport";
import type { WorkoutSettings } from "./settings";
import type { DayWeather } from "./weather";
import type { Effort, WorkoutRequest } from "./types";

/**
 * The week around a planned workout: which sport a training plan owns, what's on each day, the
 * training phase toward the A race, and suggested sessions for the sports nobody is coaching.
 * Whatever is on the Garmin calendar decides it (coachedSports): a Garmin Coach plan, an app's
 * plan such as Runna (running since Nov 17 2026), or workouts made in Garmin Connect, each owning
 * its sport. The tracker supplements the rest, inside the athlete's weekly hour limit. Pure, so the modal and the CLI share it.
 */

/** A planned_workouts row, as much of it as planning needs. */
export interface PlannedSession {
  workout_uuid: string;
  local_date: LocalDate;
  sport: string | null; // Garmin's sportTypeKey for plan rows; ride | run | swim for own rows
  name: string | null;
  duration_s: number | null;
  rest_day: boolean;
  key_workout: boolean;
  plan_name: string | null;
  source: "garmin" | "self";
  /** Who planned it: "Garmin Coach", the app that pushed it ("Runna"...), or null for a workout
   * made in Garmin Connect (migration 019; older rows have none). */
  provider?: string | null;
  /** duration_s was worked out by the import (steps or distance), not given by Garmin. */
  duration_estimated?: boolean;
}

export interface RecentActivity {
  local_date: LocalDate;
  activity_type: string;
  duration_s: number;
}

export type PhaseKey = "base" | "build" | "taper" | "race" | "recovery" | "offseason" | "none";

export interface Phase {
  key: PhaseKey;
  label: string;
  /** Whole weeks to the race (null without one or after it). */
  weeksToRace: number | null;
  race: { name: string; date: LocalDate } | null;
}

export const BUILD_WEEKS = 14;
export const TAPER_DAYS = 13;

export function phaseOn(today: LocalDate, race: WorkoutSettings["race"]): Phase {
  if (!race) return { key: "none", label: "General fitness", weeksToRace: null, race: null };
  const days = diffDays(race.date, today);
  const weeks = days >= 0 ? Math.floor(days / 7) : null;
  if (days < 0) {
    return -days <= 14
      ? { key: "recovery", label: "Recovering from the race", weeksToRace: null, race }
      : { key: "offseason", label: "Off-season", weeksToRace: null, race };
  }
  if (days === 0) return { key: "race", label: "Race day", weeksToRace: 0, race };
  if (days <= TAPER_DAYS) return { key: "taper", label: "Taper", weeksToRace: weeks, race };
  if (days <= BUILD_WEEKS * 7) return { key: "build", label: "Build", weeksToRace: weeks, race };
  return { key: "base", label: "Base", weeksToRace: weeks, race };
}

/** The tracker's sport for a planned row (plan rows carry Garmin's key, own rows ours). */
export function sessionSport(s: PlannedSession): ActiveSport | null {
  if (!s.sport) return null;
  if ((SPORTS as readonly string[]).includes(s.sport)) return s.sport as ActiveSport;
  const sport = sportOf(s.sport);
  return sport === "other" ? null : sport;
}

export const COACH_PROVIDER = "Garmin Coach";

/** Who planned a session, in a word: the app that pushed it ("Runna"), "Coach" (a Garmin Coach
 * plan), "Calendar" (a workout made in Garmin Connect) or "Yours" (the tracker's own). */
export function planLabel(s: Pick<PlannedSession, "source" | "plan_name" | "provider">): string {
  if (s.source === "self") return "Yours";
  if (s.provider) return s.provider === COACH_PROVIDER ? "Coach" : s.provider;
  // Rows from before migration 019: only Garmin Coach rows had a plan name.
  return s.plan_name ? "Coach" : "Calendar";
}

/** A planned time for display: "~39 min" when the import worked it out, "" without one. */
export function plannedMinutes(s: Pick<PlannedSession, "duration_s" | "duration_estimated">): string {
  return s.duration_s ? `${s.duration_estimated ? "~" : ""}${Math.round(s.duration_s / 60)} min` : "";
}

/** How many of a sport's own Garmin Connect workouts ahead make it a planned sport. */
const CALENDAR_PLAN_MIN = 2;
const PLAN_LOOKAHEAD_DAYS = 14;

/**
 * Sports something else is planning, from today on: any sport with a session from a plan
 * (Garmin Coach, or an app such as Runna pushing to the Garmin calendar), or with at least two
 * workouts made in Garmin Connect in the next two weeks. Several plans can each own a sport;
 * the tracker suggests sessions only for the rest.
 */
export function coachedSports(planned: PlannedSession[], today: LocalDate): ActiveSport[] {
  const fromPlan = new Set<ActiveSport>();
  const calendar = new Map<ActiveSport, number>();
  const until = addDays(today, PLAN_LOOKAHEAD_DAYS - 1);
  for (const s of planned) {
    if (s.source !== "garmin" || s.local_date < today || s.rest_day) continue;
    const sport = sessionSport(s);
    if (!sport) continue;
    if (planLabel(s) !== "Calendar") fromPlan.add(sport);
    else if (s.local_date <= until) calendar.set(sport, (calendar.get(sport) ?? 0) + 1);
  }
  return SPORTS.filter((s) => fromPlan.has(s) || (calendar.get(s) ?? 0) >= CALENDAR_PLAN_MIN);
}

/** Who plans each coached sport, in words: { run: "Runna (10k Plan)" }. */
export function coachedBy(planned: PlannedSession[], today: LocalDate): Partial<Record<ActiveSport, string>> {
  const out: Partial<Record<ActiveSport, string>> = {};
  for (const sport of coachedSports(planned, today)) {
    const s = planned.find((x) => x.source === "garmin" && !x.rest_day && x.local_date >= today && sessionSport(x) === sport);
    if (!s) continue;
    const label = planLabel(s);
    const who = label === "Coach" ? "Garmin Coach" : label === "Calendar" ? "workouts they made in Garmin Connect" : label;
    out[sport] = s.plan_name && s.plan_name !== s.provider && label !== "Calendar" ? `${who} (${s.plan_name})` : who;
  }
  return out;
}

export interface DayInfo {
  date: LocalDate;
  weekday: number;
  coach: PlannedSession[];
  restDay: boolean;
  keyDay: boolean;
  own: PlannedSession[];
  minutes: number;
}

export function daysFrom(today: LocalDate, count: number, planned: PlannedSession[]): DayInfo[] {
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(today, i);
    const rows = planned.filter((s) => s.local_date === date);
    const coach = rows.filter((s) => s.source === "garmin" && !s.rest_day);
    const own = rows.filter((s) => s.source === "self");
    return {
      date,
      weekday: weekdayOf(date),
      coach,
      restDay: rows.some((s) => s.source === "garmin" && s.rest_day) && coach.length === 0,
      keyDay: coach.some((s) => s.key_workout),
      own,
      minutes: Math.round(rows.reduce((sum, s) => sum + (s.duration_s ?? 0), 0) / 60),
    };
  });
}

export interface Suggestion extends WorkoutRequest {
  why: string;
}

export interface WeekPlan {
  today: LocalDate;
  days: DayInfo[];
  coached: ActiveSport[];
  phase: Phase;
  /** Planned minutes over the next 7 days: plan sessions plus own workouts. */
  weekMinutes: number;
  budgetMinutes: number;
  /** Minutes per week by sport over the last 28 days. */
  recentWeeklyMinutes: Record<ActiveSport, number>;
  /** Longest single session by sport over the last 28 days, in minutes. */
  longestRecent: Record<ActiveSport, number>;
  /** Typical (median) session length by sport over the last 28 days, in minutes. */
  typicalRecent: Record<ActiveSport, number>;
  suggestions: Suggestion[];
  /** The forecast for the days ahead, when there is one (lib/workouts/weather.ts). */
  weather: DayWeather[];
}

function zeroBySport(): Record<ActiveSport, number> {
  return { ride: 0, run: 0, swim: 0 };
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function round5(minutes: number): number {
  return Math.round(minutes / 5) * 5;
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function weekPlan(input: {
  today: LocalDate;
  planned: PlannedSession[];
  recent: RecentActivity[];
  settings: WorkoutSettings;
  /** The forecast: an outdoor ride goes to a dry, calm day, or inside when there's none. */
  weather?: DayWeather[];
}): WeekPlan {
  const { today, planned, recent, settings } = input;
  const weather = input.weather ?? [];
  const days = daysFrom(today, 7, planned);
  const coached = coachedSports(planned, today);
  const phase = phaseOn(today, settings.race);
  const weekMinutes = days.reduce((sum, d) => sum + d.minutes, 0);
  const budgetMinutes = Math.round(settings.weekly_hours_max * 60);

  const since = addDays(today, -28);
  const bySport: Record<ActiveSport, number[]> = { ride: [], run: [], swim: [] };
  for (const a of recent) {
    const sport = sportOf(a.activity_type);
    if (sport === "other" || a.local_date < since || a.local_date >= today) continue;
    bySport[sport].push(a.duration_s / 60);
  }
  const recentWeeklyMinutes = zeroBySport();
  const longestRecent = zeroBySport();
  const typicalRecent = zeroBySport();
  for (const sport of SPORTS) {
    recentWeeklyMinutes[sport] = Math.round(bySport[sport].reduce((a, b) => a + b, 0) / 4);
    longestRecent[sport] = Math.round(Math.max(0, ...bySport[sport]));
    typicalRecent[sport] = Math.round(median(bySport[sport]));
  }

  const plan: WeekPlan = {
    today, days, coached, phase, weekMinutes, budgetMinutes, recentWeeklyMinutes, longestRecent, typicalRecent, suggestions: [], weather,
  };
  if (phase.key === "race" || phase.key === "recovery") return plan;

  const taken = new Set<string>(); // `${sport}:${date}` already suggested or planned
  for (const d of days) for (const s of d.own) taken.add(`${sessionSport(s)}:${d.date}`);
  const ownCount = (sport: ActiveSport) => days.reduce((n, d) => n + d.own.filter((s) => sessionSport(s) === sport).length, 0);
  const suggest = (s: Suggestion) => {
    taken.add(`${s.sport}:${s.date}`);
    plan.suggestions.push(s);
  };
  // One plan rest day a week stays completely off; the first one may carry an easy session.
  const restDays = days.filter((d) => d.restDay && d.own.length === 0);
  const usableRest = restDays.length > 1 ? restDays.slice(0, restDays.length - 1) : [];
  const longRideDay = days.find(
    (d) => settings.long_days.includes(d.weekday) && d.coach.some((s) => sessionSport(s) === "ride" && (s.duration_s ?? 0) >= 75 * 60),
  );
  const dayBeforeKey = (d: DayInfo) => days.find((x) => x.date === addDays(d.date, 1))?.keyDay ?? false;
  const free = (sport: ActiveSport, d: DayInfo) => !taken.has(`${sport}:${d.date}`);

  for (const sport of SPORTS) {
    if (coached.includes(sport) || !settings.features[sport]) continue;

    if (sport === "swim") {
      const want = 2;
      let left = want - ownCount("swim");
      const swimDays = days.filter((d) => settings.swim_days.includes(d.weekday) && free("swim", d));
      const fallback = days.filter((d) => !d.keyDay && free("swim", d) && !swimDays.includes(d));
      for (const d of [...swimDays, ...fallback]) {
        if (left <= 0) break;
        suggest({
          sport, date: d.date, kind: "auto", effort: 2, minutes: settings.swim_stage === 0 ? 25 : 30,
          why: settings.swim_days.includes(d.weekday)
            ? `Your ${DAY_NAMES[d.weekday]} swim. Short and frequent beats long and rare while you learn.`
            : "A second swim this week: comfort in the water grows fastest with frequent short sessions.",
        });
        left -= 1;
      }
    }

    if (sport === "run") {
      let left = 2 - ownCount("run");
      const easyMinutes = round5(Math.min(40, Math.max(20, typicalRecent.run || 30)));
      const easyDay = [...usableRest, ...days.filter((d) => !d.keyDay && !dayBeforeKey(d) && d.coach.length > 0)].find((d) => free("run", d));
      if (left > 0 && easyDay) {
        suggest({
          sport, date: easyDay.date, kind: "easy", effort: 2, minutes: easyMinutes,
          why: easyDay.restDay
            ? "An easy run on a plan rest day keeps running in the week without adding bike fatigue. The other rest day stays fully off."
            : "An easy run alongside a lighter planned ride: keeps your legs used to running.",
        });
        left -= 1;
      }
      if (left > 0 && longRideDay && free("run", longRideDay)) {
        suggest({
          sport, date: longRideDay.date, kind: "brick", effort: phase.key === "build" ? 3 : 2, minutes: phase.key === "build" ? 15 : 10,
          why: "A short brick right after the long ride practices the bike-to-run switch for race day.",
        });
        left -= 1;
      }
      if (left > 0) {
        const d = days.find((x) => free("run", x) && !x.keyDay && !dayBeforeKey(x) && !x.restDay);
        if (d) suggest({
          sport, date: d.date, kind: "strides", effort: 2, minutes: Math.max(25, easyMinutes),
          why: "Easy running with strides keeps leg speed while the bike gets the hard work.",
        });
      }
    }

    if (sport === "ride") {
      let left = 2 - ownCount("ride");
      const weekends = days.filter((d) => settings.long_days.includes(d.weekday) && free("ride", d) && !d.keyDay);
      const forecast = (d: DayInfo) => weather.find((w) => w.date === d.date) ?? null;
      const outside = weekends.find((d) => !forecast(d)?.problem);
      if (left > 0 && outside) {
        const w = forecast(outside);
        suggest({
          sport, date: outside.date, kind: "outdoor", effort: 2, minutes: 60,
          why: `An easy outdoor ride on the bike you'll race: handling, shifting and drinking on the move.${w ? ` Forecast: a high of ${w.highF}°F, ${w.rainChance < 20 ? "dry" : `${w.rainChance}% chance of rain`}, wind to ${w.windMph} mph.` : ""}`,
        });
        left -= 1;
      } else if (left > 0 && weekends.length) {
        // Every long day looks wet, windy, hot or cold: the long ride moves inside.
        const d = weekends[0];
        suggest({
          sport, date: d.date, kind: "endurance", effort: 2, minutes: 60,
          why: `${DAY_NAMES[d.weekday]}'s forecast has ${forecast(d)!.problem}, so the weekend ride moves inside: an hour steady on the Kickr.`,
        });
        left -= 1;
      }
      const midweek = [...usableRest, ...days.filter((d) => !d.keyDay && !dayBeforeKey(d))].find((d) => free("ride", d) && !settings.long_days.includes(d.weekday));
      if (left > 0 && midweek) {
        suggest({
          sport, date: midweek.date, kind: "endurance", effort: 2, minutes: 45,
          why: "A steady Kickr ride in ERG keeps your bike fitness while running is coached.",
        });
      }
    }
  }
  plan.suggestions.sort((a, b) => a.date.localeCompare(b.date));
  return plan;
}

/** Plain warnings for one request against the week: hard days, rest days, the hour limit, a
 * session much longer than anything recent, the taper. */
export function warningsFor(request: Pick<WorkoutRequest, "sport" | "date" | "effort" | "minutes">, plan: WeekPlan): string[] {
  const out: string[] = [];
  const day = plan.days.find((d) => d.date === request.date);
  const next = plan.days.find((d) => d.date === addDays(request.date, 1));
  const hard = request.effort >= 4;
  const key = (d: DayInfo) => {
    const s = d.coach.find((x) => x.key_workout);
    return `a key ${s ? planLabel(s) : "plan"} session (${s?.name ?? "key workout"})`;
  };
  if (day?.keyDay && hard) out.push(`That day already has ${key(day)}. Keep this one easy.`);
  else if (next?.keyDay && hard) out.push(`The next day has ${key(next)}. A hard effort today will blunt it.`);
  if (day?.restDay) out.push("That's a plan rest day. Fine for something easy, but keep at least one day a week fully off.");
  if (day && day.own.some((s) => sessionSport(s) === request.sport)) out.push(`You already have a ${request.sport} planned that day.`);
  if (day) {
    const total = plan.weekMinutes + request.minutes;
    if (total > plan.budgetMinutes) {
      // Rounded up, so a few minutes over never reads as "7.0 h, over your 7 h limit".
      const hours = (Math.ceil(total / 6) / 10).toFixed(1);
      out.push(`This puts the next 7 days at ${hours} h, over your ${(plan.budgetMinutes / 60).toFixed(0)} h limit. Consider shortening it or another session.`);
    }
  }
  const longest = plan.longestRecent[request.sport];
  if (longest > 0 && request.minutes > Math.max(longest * 1.25, longest + 10)) {
    out.push(`Longer than any ${request.sport} in the last 4 weeks (${longest} min). Build up gradually.`);
  }
  if (plan.phase.key === "taper" && hard) out.push("You're in the taper before the race: keep hard efforts short.");
  return out;
}

export function isEffort(n: number): n is Effort {
  return Number.isInteger(n) && n >= 1 && n <= 5;
}
