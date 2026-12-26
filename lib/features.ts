import { z } from "zod";

/**
 * The parts of the dashboard the owner can switch off. An off feature hides its cards, key
 * numbers and workout suggestions; its data is still imported and kept. Saved in
 * profiles.workout_settings.features, so every device shows the same. Pure, unit-tested.
 */
export const FEATURE_KEYS = ["run", "swim", "ride", "lift", "weight", "recovery"] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  run: "Run",
  swim: "Swim",
  ride: "Bike",
  lift: "Lift",
  weight: "Weight",
  recovery: "Recovery",
};

export const featuresSchema = z.object({
  run: z.boolean().default(true),
  swim: z.boolean().default(true),
  ride: z.boolean().default(false),
  lift: z.boolean().default(true),
  weight: z.boolean().default(true),
  recovery: z.boolean().default(true),
});
export type Features = z.infer<typeof featuresSchema>;

/** Which features a key-number card belongs to; all must be on. Unlisted cards always show. */
const KPI_FEATURES: Record<string, readonly FeatureKey[]> = {
  "weekly-miles": ["run"],
  "easy-pace": ["run"],
  "race-5k": ["run"],
  "race-10k": ["run"],
  vo2max: ["run"],
  ftp: ["ride"],
  "vo2max-cycling": ["ride"],
  "ride-miles": ["ride"],
  "ride-hours": ["ride"],
  "swim-hours": ["swim"],
  "todays-weight": ["weight"],
  "seven-day-average": ["weight"],
  "weekly-rate": ["weight"],
  "progress-to-goal": ["weight"],
  "body-fat": ["weight"],
  "logging-streak": ["weight"],
  "climb-gain": ["weight", "ride"],
  "sleep-score": ["recovery"],
  "sleep-debt": ["recovery"],
  hrv: ["recovery"],
  "resting-hr": ["recovery"],
};

export function visibleKpis(ids: readonly string[], features: Features): string[] {
  return ids.filter((id) => (KPI_FEATURES[id] ?? []).every((f) => features[f]));
}
