import "server-only";
import { db } from "@/lib/db";
import type { DayWindow } from "@/lib/dates/calendar";
import { activityRowSchema, type Activity } from "./activities";
import { activityDetailRowSchema, activityEffortsSchema, type ActivityDetail, type RunEfforts } from "./activity-details";
import { injectionRowSchema, type Injection } from "./injections";
import { isEmptyLog, moodLogRowSchema, type MoodLog, type MoodLogInput } from "./mood";
import {
  dailyNutritionRowSchema,
  nutritionTargetRowSchema,
  type DailyNutrition,
  type NutritionDayInput,
  type NutritionTarget,
  type NutritionTargetInput,
} from "./nutrition";
import { profileSchema, type Profile, type ProfileSettings } from "./profiles";
import {
  dailyRecoveryRowSchema,
  sleepNightRowSchema,
  type DailyRecovery,
  type SleepNight,
} from "./recovery";
import { dailyTrainingRowSchema, type DailyTraining } from "./training";
import { dailyStepsRowSchema, type DailySteps } from "./steps";
import { bodyCompositionDaySchema, weighInRowSchema, type BodyCompositionDay, type WeighIn, type WeighInInput } from "./weigh-ins";
import { dailyWeightRowSchema, weightTrendRowSchema, type DailyWeight, type WeightTrendRow } from "./weight-trend";

// Every database query lives here, apart from the pure schemas next to them, so a client
// component can import a schema without pulling the Postgres driver into the browser bundle.
// "server-only" turns any such accidental import into a build error instead.

/** The app has exactly one athlete: the first (and only) profile row. */
export async function fetchOwnerProfile(): Promise<Profile | null> {
  const [row] = await db()`
    select id, display_name, timezone, program_start_date,
           goal_weight_lb, goal_pace_lb_per_week, start_weight_lb, shot_weekday, hr_zone_bounds, hr_zone_bounds_cycling,
           workout_settings
    from profiles order by created_at limit 1`;
  return row ? profileSchema.parse(row) : null;
}

/**
 * The dashboard's first query: the owner's profile and their first recorded day (weight_trend's
 * first row, as firstDailyWeight reads it), together. That's enough to resolve the date range
 * and render the header in one round trip, before the active tab's rows.
 */
export async function fetchOwnerProfileAndFirstWeight(): Promise<{ profile: Profile; firstWeighIn: DailyWeight | null } | null> {
  const [row] = await db()`
    select p.id, p.display_name, p.timezone, p.program_start_date, p.goal_weight_lb, p.goal_pace_lb_per_week,
           p.start_weight_lb, p.shot_weekday, p.hr_zone_bounds, p.hr_zone_bounds_cycling, p.workout_settings,
           fw.local_date as first_local_date, fw.weight_lb as first_weight_lb
    from profiles p
    left join lateral (
      select local_date, weight_lb from weight_trend where user_id = p.id order by local_date limit 1
    ) fw on true
    order by p.created_at limit 1`;
  if (!row) return null;
  const profile = profileSchema.parse(row);
  const firstWeighIn =
    row.first_local_date === null
      ? null
      : dailyWeightRowSchema.parse({ user_id: profile.id, local_date: row.first_local_date, weight_lb: row.first_weight_lb });
  return { profile, firstWeighIn };
}

export async function updateProfile(id: string, values: ProfileSettings): Promise<void> {
  await db()`update profiles set ${db()(values)} where id = ${id}`;
}

/**
 * Every weigh-in in `range`, including several on one day (the table edits raw rows),
 * newest first. For the one that counts per day, see weight_trend.
 */
export async function fetchWeighIns(userId: string, range: DayWindow): Promise<WeighIn[]> {
  const rows = await db()`
    select * from weigh_ins
    where user_id = ${userId} and local_date between ${range.from} and ${range.to}
    order by local_date desc, measured_at desc`;
  return rows.map((row) => weighInRowSchema.parse(row));
}

/** `measuredAt` comes from defaultMeasuredAt() (lib/dates/timezone.ts) — the caller owns
 * timezone handling, this module stays timezone-agnostic. */
export async function insertWeighIn(userId: string, values: WeighInInput, measuredAt: Date): Promise<void> {
  await db()`
    insert into weigh_ins (user_id, local_date, weight_lb, measured_at, source)
    values (${userId}, ${values.local_date}, ${values.weight_lb}, ${measuredAt.toISOString()}, 'manual')`;
}

export async function updateWeighIn(userId: string, id: string, values: WeighInInput): Promise<void> {
  await db()`
    update weigh_ins set local_date = ${values.local_date}, weight_lb = ${values.weight_lb}
    where id = ${id} and user_id = ${userId}`;
}

export async function deleteWeighIn(userId: string, id: string): Promise<void> {
  await db()`delete from weigh_ins where id = ${id} and user_id = ${userId}`;
}

/** The user's whole history, oldest first. The view's window functions see every row, so
 * deltas and averages are correct at any date a caller later slices at. */
export async function fetchWeightTrend(userId: string): Promise<WeightTrendRow[]> {
  const rows = await db()`select * from weight_trend where user_id = ${userId} order by local_date`;
  return rows.map((row) => weightTrendRowSchema.parse(row));
}

/** Every shot, oldest first. About one a week, so never windowed: matching a shot to the
 * schedule needs to see shots just outside any window too. */
export async function fetchInjections(userId: string): Promise<Injection[]> {
  const rows = await db()`select * from injections where user_id = ${userId} order by local_date`;
  return rows.map((row) => injectionRowSchema.parse(row));
}

/** Marks `localDate` as a shot day, or clears it. At most one shot per day. */
export async function setShot(userId: string, localDate: string, taken: boolean): Promise<void> {
  if (taken) {
    await db()`insert into injections (user_id, local_date) values (${userId}, ${localDate})
               on conflict (user_id, local_date) do nothing`;
  } else {
    await db()`delete from injections where user_id = ${userId} and local_date = ${localDate}`;
  }
}

/** Every mood log, oldest first. One short row a day, so never windowed: the Daily feel chart,
 * the chart markers and the summaries each take the days they need. */
export async function fetchMoodLogs(userId: string): Promise<MoodLog[]> {
  const rows = await db()`select * from mood_logs where user_id = ${userId} order by local_date`;
  return rows.map((row) => moodLogRowSchema.parse(row));
}

/** Saves a day's log, replacing that day's earlier answers; an empty log removes the row. */
export async function saveMoodLog(userId: string, log: MoodLogInput): Promise<void> {
  if (isEmptyLog(log)) {
    await db()`delete from mood_logs where user_id = ${userId} and local_date = ${log.local_date}`;
    return;
  }
  await db()`
    insert into mood_logs (user_id, local_date, mood, energy, soreness, sore_areas, motivation, sick, injured, updated_at)
    values (${userId}, ${log.local_date}, ${log.mood}, ${log.energy}, ${log.soreness}, ${log.sore_areas},
            ${log.motivation}, ${log.sick}, ${log.injured}, now())
    on conflict (user_id, local_date) do update set
      mood = excluded.mood, energy = excluded.energy, soreness = excluded.soreness,
      sore_areas = excluded.sore_areas, motivation = excluded.motivation,
      sick = excluded.sick, injured = excluded.injured, updated_at = now()`;
}

/** Each day's step count inside `range`, oldest first. Days with no row had no data. */
export async function fetchSteps(userId: string, range: DayWindow): Promise<DailySteps[]> {
  const rows = await db()`
    select * from daily_steps
    where user_id = ${userId} and local_date between ${range.from} and ${range.to}
    order by local_date`;
  return rows.map((row) => dailyStepsRowSchema.parse(row));
}

/** Every activity, oldest first. Never windowed: a few hundred rows a year, and the running
 * KPIs compare the latest weeks against the ones before any selected range. */
export async function fetchActivities(userId: string): Promise<Activity[]> {
  const rows = await db()`select * from activities where user_id = ${userId} order by started_at`;
  return rows.map((row) => activityRowSchema.parse(row));
}

/** Every run's best efforts (migration 012), oldest first: only runs whose detail has them. */
export async function fetchRunEfforts(userId: string): Promise<RunEfforts[]> {
  const rows = await db()`
    select a.id as activity_id, a.local_date, a.name, d.efforts
    from activities a join activity_details d on d.activity_id = a.id
    where a.user_id = ${userId} and a.activity_type like '%running' and d.efforts is not null
    order by a.started_at`;
  return rows.map((r) => ({
    activity_id: String(r.activity_id),
    local_date: String(r.local_date),
    name: r.name === null ? null : String(r.name),
    efforts: activityEffortsSchema.parse(r.efforts),
  }));
}

/** An activity's samples and splits (migration 010), or null if never fetched. */
export async function fetchActivityDetail(userId: string, activityId: string): Promise<ActivityDetail | null> {
  const [row] = await db()`select * from activity_details where user_id = ${userId} and activity_id = ${activityId}`;
  return row ? activityDetailRowSchema.parse(row) : null;
}

export interface ActivitySummary {
  text: string;
  model: string;
  generated_at: string;
}

/** An activity's AI summary (migration 011), or null if none was written. */
export async function fetchActivitySummary(userId: string, activityId: string): Promise<ActivitySummary | null> {
  const [row] = await db()`
    select text, model, generated_at from activity_summaries where user_id = ${userId} and activity_id = ${activityId}`;
  return row ? { text: String(row.text), model: String(row.model), generated_at: String(row.generated_at) } : null;
}

export async function saveActivitySummary(userId: string, activityId: string, text: string, model: string): Promise<ActivitySummary> {
  const [row] = await db()`
    insert into activity_summaries (activity_id, user_id, text, model, generated_at)
    values (${activityId}, ${userId}, ${text}, ${model}, now())
    on conflict (activity_id) do update set text = excluded.text, model = excluded.model, generated_at = excluded.generated_at
    returning text, model, generated_at`;
  return { text: String(row.text), model: String(row.model), generated_at: String(row.generated_at) };
}

/** Activities starting in `range` that have no AI summary yet, oldest first. */
export async function fetchActivityIdsWithoutSummary(userId: string, range: DayWindow): Promise<string[]> {
  const rows = await db()`
    select a.id from activities a
    left join activity_summaries s on s.activity_id = a.id
    where a.user_id = ${userId} and a.local_date between ${range.from} and ${range.to} and s.activity_id is null
    order by a.started_at`;
  return rows.map((r) => String(r.id));
}

/** Each day's recovery row inside `range`, oldest first. */
export async function fetchRecovery(userId: string, range: DayWindow): Promise<DailyRecovery[]> {
  const rows = await db()`
    select user_id, local_date, resting_hr, hrv_ms, hrv_baseline_low, hrv_baseline_high, hrv_status,
           body_battery_high, body_battery_low, body_battery_wake, avg_stress,
           readiness_score, readiness_level, readiness_factors, readiness_at,
           readiness_morning_score, recovery_hours
    from daily_recovery
    where user_id = ${userId} and local_date between ${range.from} and ${range.to}
    order by local_date`;
  return rows.map((row) => dailyRecoveryRowSchema.parse(row));
}

/** Each night inside `range` (by wake-up day), oldest first. */
export async function fetchSleepNights(userId: string, range: DayWindow): Promise<SleepNight[]> {
  const rows = await db()`
    select user_id, local_date, bedtime, wake_time, duration_s, deep_s, rem_s, light_s, awake_s, score, need_s
    from sleep_nights
    where user_id = ${userId} and local_date between ${range.from} and ${range.to}
    order by local_date`;
  return rows.map((row) => sleepNightRowSchema.parse(row));
}

/**
 * Each day's body composition (the earliest weigh-in of the day that has one), oldest first.
 * Never windowed: the "since the first scale reading" stats need the very first one, and it
 * is one row a day.
 */
export async function fetchBodyComposition(userId: string): Promise<BodyCompositionDay[]> {
  const rows = await db()`
    select distinct on (local_date)
      local_date, weight_lb, body_fat_pct, muscle_mass_lb, bone_mass_lb, body_water_pct
    from weigh_ins
    where user_id = ${userId} and body_fat_pct is not null
    order by local_date, measured_at`;
  return rows.map((row) => bodyCompositionDaySchema.parse(row));
}

/** Every day's training snapshot up to `to`, oldest first. Unbounded at the start: VO2 max
 * compares against months back and charts its history; one small row a day. */
export async function fetchTraining(userId: string, to: string): Promise<DailyTraining[]> {
  const rows = await db()`
    select local_date, acute_load, chronic_load, chronic_low, chronic_high, acwr, status, focus, focus_feedback,
           vo2max, race_5k_s, race_10k_s, race_half_s, race_marathon_s, fitness_age, fitness_age_achievable, chronological_age,
           fitness_age_factors, vo2max_cycling, ftp_w
    from daily_training
    where user_id = ${userId} and local_date <= ${to}
    order by local_date`;
  return rows.map((row) => dailyTrainingRowSchema.parse(row));
}

/** The AI summary written for `tab` on `date`, if any. */


/** Every day's nutrition, oldest first. A day with no row was never sent. Never windowed, like
 * the mood log: one short row a day, and the longest streak looks back over all of them. */
export async function fetchNutrition(userId: string): Promise<DailyNutrition[]> {
  const rows = await db()`select * from daily_nutrition where user_id = ${userId} order by local_date`;
  return rows.map((row) => dailyNutritionRowSchema.parse(row));
}

/**
 * Writes the days the Shortcut sent, one statement for the whole batch. A day already stored is
 * overwritten (values, source, updated_at) and keeps its received_at, so re-sending is safe.
 */
export async function upsertNutritionDays(userId: string, days: readonly NutritionDayInput[]): Promise<void> {
  if (!days.length) return;
  const rows = days.map((d) => ({
    user_id: userId,
    local_date: d.date,
    calories: d.calories,
    protein_g: d.protein_g,
    carbs_g: d.carbs_g,
    fat_g: d.fat_g,
    source: d.source,
  }));
  const sql = db();
  await sql`
    insert into daily_nutrition ${sql(rows, "user_id", "local_date", "calories", "protein_g", "carbs_g", "fat_g", "source")}
    on conflict (user_id, local_date) do update set
      calories = excluded.calories, protein_g = excluded.protein_g, carbs_g = excluded.carbs_g,
      fat_g = excluded.fat_g, source = excluded.source, updated_at = now()`;
}

/** Every target, oldest first: a handful of rows, each in force until the next. */
export async function fetchNutritionTargets(userId: string): Promise<NutritionTarget[]> {
  const rows = await db()`
    select effective_from, calories, protein_g, carbs_g, fat_g from nutrition_targets
    where user_id = ${userId} order by effective_from`;
  return rows.map((row) => nutritionTargetRowSchema.parse(row));
}

/** Sets the targets from `from` on, replacing any set earlier that same day. */
export async function saveNutritionTarget(userId: string, from: string, t: NutritionTargetInput): Promise<void> {
  await db()`
    insert into nutrition_targets (user_id, effective_from, calories, protein_g, carbs_g, fat_g)
    values (${userId}, ${from}, ${t.calories}, ${t.protein_g}, ${t.carbs_g}, ${t.fat_g})
    on conflict (user_id, effective_from) do update set
      calories = excluded.calories, protein_g = excluded.protein_g, carbs_g = excluded.carbs_g,
      fat_g = excluded.fat_g, updated_at = now()`;
}
