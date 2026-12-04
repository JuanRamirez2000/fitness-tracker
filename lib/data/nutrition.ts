import { z } from "zod";
import { localDateSchema, type LocalDate } from "@/lib/dates/calendar";
import { timestampSchema, uuidSchema } from "./common";

/**
 * Daily nutrition (db/schema.sql daily_nutrition and nutrition_targets): MacroFactor's day totals,
 * read from Apple Health by an iOS Shortcut and POSTed to /api/nutrition/ingest
 * (docs/nutrition-shortcut.md). Pure schemas, safe to import from client components.
 */

/** The most days one request may carry: a year's backfill, with room to spare. */
export const MAX_DAYS_PER_REQUEST = 400;
export const MAX_CALORIES = 10_000;
export const MAX_MACRO_G = 1_000;

/** The day fields the ingest route stores. Anything else in a day is ignored and reported. */
export const NUTRITION_DAY_KEYS = ["date", "calories", "protein_g", "carbs_g", "fat_g", "source"] as const;

/** Shortcuts can send a number as text when a variable's type drifts, sometimes with US
 * thousands separators ("2,150.5"); accept plain decimals in either form. */
const DECIMAL_TEXT = /^\s*(\d+|\d{1,3}(,\d{3})+)(\.\d+)?\s*$/;
const numeric = (max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" && DECIMAL_TEXT.test(v) ? Number(v.replaceAll(",", "")) : v),
    z.number().finite().min(0).max(max).transform((n) => Math.round(n * 10) / 10),
  );

/** One day as the Shortcut sends it. Macros may be left out (stored as null). */
export const nutritionDayInputSchema = z.object({
  date: localDateSchema,
  calories: numeric(MAX_CALORIES),
  protein_g: numeric(MAX_MACRO_G).nullish().transform((v) => v ?? null),
  carbs_g: numeric(MAX_MACRO_G).nullish().transform((v) => v ?? null),
  fat_g: numeric(MAX_MACRO_G).nullish().transform((v) => v ?? null),
  source: z.string().trim().min(1).max(40).default("apple_health"),
});

export type NutritionDayInput = z.infer<typeof nutritionDayInputSchema>;

export interface PayloadIssue {
  /** Dotted path into what was sent: "days.2.protein_g", "1.date", "calories". */
  path: string;
  message: string;
}

export type ParsedNutritionPayload =
  | { ok: true; days: NutritionDayInput[]; ignoredKeys: string[] }
  | { ok: false; issues: PayloadIssue[] };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Reads an ingest body in any of its three shapes: one day `{date, calories, ...}`, a batch
 * `{days: [...]}` (what a Shortcut sends, since its JSON body must be a dictionary), or a bare
 * array (curl). Every day must be on or before `today`, and a date may appear only once.
 */
export function parseNutritionPayload(body: unknown, today: LocalDate): ParsedNutritionPayload {
  let raw: unknown[];
  let prefix: string[];
  let single = false;
  const ignored = new Set<string>();

  if (Array.isArray(body)) {
    raw = body;
    prefix = [];
  } else if (isRecord(body) && "days" in body) {
    if (!Array.isArray(body.days)) return { ok: false, issues: [{ path: "days", message: "Expected an array of days" }] };
    for (const key of Object.keys(body)) if (key !== "days") ignored.add(key);
    raw = body.days;
    prefix = ["days"];
  } else if (isRecord(body)) {
    raw = [body];
    prefix = [];
    single = true;
  } else {
    return { ok: false, issues: [{ path: "", message: "Expected a day object, {days: [...]}, or an array of days" }] };
  }

  if (raw.length === 0) return { ok: false, issues: [{ path: prefix.join("."), message: "No days sent" }] };
  if (raw.length > MAX_DAYS_PER_REQUEST) {
    return { ok: false, issues: [{ path: prefix.join("."), message: `At most ${MAX_DAYS_PER_REQUEST} days per request (got ${raw.length})` }] };
  }

  for (const day of raw) {
    if (!isRecord(day)) continue;
    for (const key of Object.keys(day)) if (!(NUTRITION_DAY_KEYS as readonly string[]).includes(key)) ignored.add(key);
  }

  const issues: PayloadIssue[] = [];
  const pathOf = (index: number, rest: PropertyKey[]) =>
    [...prefix, ...(single ? [] : [String(index)]), ...rest.map(String)].join(".");

  const days: NutritionDayInput[] = [];
  const seen = new Map<string, number>();
  raw.forEach((day, i) => {
    const parsed = nutritionDayInputSchema.safeParse(day);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) issues.push({ path: pathOf(i, issue.path), message: issue.message });
      return;
    }
    const { date } = parsed.data;
    if (date > today) issues.push({ path: pathOf(i, ["date"]), message: `${date} is in the future (today is ${today})` });
    const first = seen.get(date);
    if (first !== undefined) issues.push({ path: pathOf(i, ["date"]), message: `${date} is also sent at index ${first}` });
    else seen.set(date, i);
    days.push(parsed.data);
  });

  return issues.length ? { ok: false, issues } : { ok: true, days, ignoredKeys: [...ignored].sort() };
}

/** A stored day (daily_nutrition). */
export const dailyNutritionRowSchema = z.object({
  user_id: uuidSchema,
  local_date: localDateSchema,
  calories: z.number(),
  protein_g: z.number().nullable(),
  carbs_g: z.number().nullable(),
  fat_g: z.number().nullable(),
  source: z.string(),
  received_at: timestampSchema,
  updated_at: timestampSchema,
});

export type DailyNutrition = z.infer<typeof dailyNutritionRowSchema>;

/** A stored target (nutrition_targets), in force from effective_from until the next one. */
export const nutritionTargetRowSchema = z.object({
  effective_from: localDateSchema,
  calories: z.number(),
  protein_g: z.number().nullable(),
  carbs_g: z.number().nullable(),
  fat_g: z.number().nullable(),
});

export type NutritionTarget = z.infer<typeof nutritionTargetRowSchema>;

const optionalGrams = z.number().min(0).max(MAX_MACRO_G).nullable();

/** What Settings sends: the targets from today on. */
export const nutritionTargetInputSchema = z.object({
  calories: z.number().min(500).max(MAX_CALORIES),
  protein_g: optionalGrams,
  carbs_g: optionalGrams,
  fat_g: optionalGrams,
});

export type NutritionTargetInput = z.infer<typeof nutritionTargetInputSchema>;
