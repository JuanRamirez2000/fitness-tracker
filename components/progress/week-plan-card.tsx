"use client";

import { useState, useTransition } from "react";
import { setLiftDay } from "@/app/actions";
import { ChartCard } from "@/components/charts/chart-card";
import { Button } from "@/components/ui/button";
import { actionErrorMessage } from "@/components/workouts/action-error";
import { toneColor } from "@/lib/kpis/tone-color";
import { weekdayShort, type WeekScore } from "@/lib/progress/week-plan";

/** A day the owner can log a lift for. */
export interface LiftToggle {
  date: string;
  label: string;
  logged: boolean;
}

/**
 * The week at a glance: one thing to do next, done against aim, the days the remaining lifts and
 * swims fit, and (owner only) a tap to log a lift kept on paper.
 */
export function WeekPlanCard({ score, subtitle, toggles }: { score: WeekScore; subtitle: string; toggles: LiftToggle[] }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const days = (dates: string[]) => dates.map(weekdayShort).join(", ");
  const fits = [
    score.suggested.lift.length ? `Lift: ${days(score.suggested.lift)}` : "",
    score.suggested.swim.length ? `Swim: ${days(score.suggested.swim)}` : "",
  ].filter(Boolean);

  return (
    <ChartCard title="Week plan and score" subtitle={subtitle}>
      {score.next && <p className="rounded-lg border border-accent/30 bg-accent/6 px-3 py-2.5 text-[14px] text-ink">{score.next}</p>}
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3">
        {score.rows.map((r) => (
          <div key={r.key} className="flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-raised px-3 py-2.5">
            <span className="truncate font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-2">{r.label}</span>
            <span className="truncate font-mono text-[19px] leading-tight text-ink">{r.value}</span>
            <span className="truncate font-mono text-[10px]" style={{ color: toneColor(r.tone) }}>
              {r.sub}
            </span>
          </div>
        ))}
      </div>
      {fits.length > 0 && <p className="font-mono text-[11px] text-muted-1">Where they fit · {fits.join(" · ")}</p>}
      {toggles.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {toggles.map((t) => (
            <Button
              key={t.date}
              disabled={pending}
              aria-pressed={t.logged}
              onClick={() =>
                startTransition(async () => {
                  try {
                    setError(null);
                    await setLiftDay(t.date, !t.logged);
                  } catch (err) {
                    setError(actionErrorMessage(err, "That didn't save. Try again."));
                  }
                })
              }
            >
              {t.logged ? `✓ Lifted ${t.label} (undo)` : `I lifted ${t.label}`}
            </Button>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="text-[12px] text-bad">
          {error}
        </p>
      )}
    </ChartCard>
  );
}
