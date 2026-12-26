"use client";

import { useOptimistic, useTransition } from "react";
import { setFeature } from "@/app/actions";
import { FEATURE_KEYS, FEATURE_LABELS, type Features } from "@/lib/features";

/** The switches in Settings for what the dashboard shows. A tap flips at once, then saves. */
export function FeatureToggles({ features }: { features: Features }) {
  const [shown, setShown] = useOptimistic(features);
  const [, startTransition] = useTransition();
  return (
    <div role="group" aria-label="What to show" className="flex flex-wrap items-center gap-1.5">
      <span className="w-full font-mono text-[10px] uppercase tracking-[0.12em] text-muted-2">Show on the dashboard · saves on tap</span>
      {FEATURE_KEYS.map((key) => {
        const on = shown[key];
        return (
          <button
            key={key}
            type="button"
            aria-pressed={on}
            onClick={() =>
              startTransition(async () => {
                setShown({ ...shown, [key]: !on });
                await setFeature(key, !on);
              })
            }
            className={`min-h-8 rounded-full px-3 font-mono text-[11px] ${
              on ? "bg-accent text-bg" : "border border-field-border bg-raised text-muted-2"
            }`}
          >
            {FEATURE_LABELS[key]}
          </button>
        );
      })}
    </div>
  );
}
