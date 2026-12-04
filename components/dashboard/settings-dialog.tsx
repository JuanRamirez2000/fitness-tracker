"use client";

import { useEffect, useState, useTransition } from "react";
import { currentNutritionTarget, saveNutritionTargets, saveSettings } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, TextInput, inputClass } from "@/components/ui/field";
import { nutritionTargetInputSchema, type NutritionTarget } from "@/lib/data/nutrition";
import { profileSettingsSchema, type Profile } from "@/lib/data/profiles";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const optionalNumber = (v: FormDataEntryValue | null) => (v === null || v === "" ? null : Number(v));

export function SettingsDialog({ profile }: { profile: Profile }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // The targets in force today, read when the dialog opens: undefined while loading.
  const [target, setTarget] = useState<NutritionTarget | null | undefined>(undefined);

  useEffect(() => {
    if (!open) return;
    let live = true;
    currentNutritionTarget()
      .then((t) => live && setTarget(t))
      .catch(() => live && setTarget(null));
    return () => {
      live = false;
    };
  }, [open]);

  function submit(form: FormData) {
    const parsed = profileSettingsSchema.safeParse({
      display_name: form.get("display_name"),
      timezone: form.get("timezone"),
      program_start_date: form.get("program_start_date") || null,
      goal_weight_lb: optionalNumber(form.get("goal_weight_lb")),
      goal_pace_lb_per_week: optionalNumber(form.get("goal_pace_lb_per_week")),
      start_weight_lb: optionalNumber(form.get("start_weight_lb")),
      shot_weekday: Number(form.get("shot_weekday")),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the values and try again.");
      return;
    }
    // Targets: left blank, nothing changes; filled in, a new row from today, only when it differs.
    const targetValues = {
      calories: optionalNumber(form.get("target_calories")),
      protein_g: optionalNumber(form.get("target_protein_g")),
      carbs_g: optionalNumber(form.get("target_carbs_g")),
      fat_g: optionalNumber(form.get("target_fat_g")),
    };
    const touched = Object.values(targetValues).some((v) => v !== null);
    const targets = touched ? nutritionTargetInputSchema.safeParse(targetValues) : null;
    if (targets && !targets.success) {
      setError(targetValues.calories === null ? "Set a calorie target to save nutrition targets." : "Check the nutrition targets.");
      return;
    }
    const changed =
      targets?.success &&
      (!target || (["calories", "protein_g", "carbs_g", "fat_g"] as const).some((k) => targets.data[k] !== target[k]));
    setError(null);
    startTransition(async () => {
      try {
        await saveSettings(parsed.data);
        if (changed && targets?.success) await saveNutritionTargets(targets.data);
        setOpen(false);
      } catch {
        setError("Couldn't save settings. Try again.");
      }
    });
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="text-[12px] text-muted-2 hover:text-ink">
        Settings
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} labelledBy="settings-title" className="w-[min(420px,calc(100vw-32px))]">
        <form
          className="flex flex-col gap-4 px-6 py-5"
          onSubmit={(e) => {
            e.preventDefault();
            submit(new FormData(e.currentTarget));
          }}
        >
          <h2 id="settings-title" className="font-serif text-[18px]">Settings</h2>
          <Field label="Name" htmlFor="display_name">
            <TextInput id="display_name" name="display_name" defaultValue={profile.display_name} required />
          </Field>
          <Field label="Timezone" htmlFor="timezone">
            <TextInput id="timezone" name="timezone" defaultValue={profile.timezone} required />
          </Field>
          <Field label="Program start" htmlFor="program_start_date">
            <TextInput id="program_start_date" name="program_start_date" type="date" defaultValue={profile.program_start_date ?? ""} />
          </Field>
          <Field label="Shot day" htmlFor="shot_weekday">
            <select id="shot_weekday" name="shot_weekday" defaultValue={profile.shot_weekday} className={inputClass}>
              {WEEKDAYS.map((day, i) => (
                <option key={day} value={i}>{day}</option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Start lb" htmlFor="start_weight_lb">
              <TextInput id="start_weight_lb" name="start_weight_lb" type="number" step="0.1" defaultValue={profile.start_weight_lb ?? ""} />
            </Field>
            <Field label="Goal lb" htmlFor="goal_weight_lb">
              <TextInput id="goal_weight_lb" name="goal_weight_lb" type="number" step="0.1" defaultValue={profile.goal_weight_lb ?? ""} />
            </Field>
            <Field label="lb / week" htmlFor="goal_pace_lb_per_week">
              <TextInput id="goal_pace_lb_per_week" name="goal_pace_lb_per_week" type="number" step="0.1" defaultValue={profile.goal_pace_lb_per_week ?? ""} />
            </Field>
          </div>
          <fieldset key={target === undefined ? "loading" : "loaded"} disabled={target === undefined} className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-[12px] text-muted-2">Nutrition targets, from today on</legend>
            <div className="grid grid-cols-4 gap-3">
              <Field label="kcal" htmlFor="target_calories">
                <TextInput id="target_calories" name="target_calories" type="number" step="10" min="0" defaultValue={target?.calories ?? ""} />
              </Field>
              <Field label="Protein g" htmlFor="target_protein_g">
                <TextInput id="target_protein_g" name="target_protein_g" type="number" step="1" min="0" defaultValue={target?.protein_g ?? ""} />
              </Field>
              <Field label="Carbs g" htmlFor="target_carbs_g">
                <TextInput id="target_carbs_g" name="target_carbs_g" type="number" step="1" min="0" defaultValue={target?.carbs_g ?? ""} />
              </Field>
              <Field label="Fat g" htmlFor="target_fat_g">
                <TextInput id="target_fat_g" name="target_fat_g" type="number" step="1" min="0" defaultValue={target?.fat_g ?? ""} />
              </Field>
            </div>
          </fieldset>
          {error && <p role="alert" className="text-[12px] text-bad">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
