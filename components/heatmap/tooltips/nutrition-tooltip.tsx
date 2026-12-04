import { TooltipEmpty, TooltipShell, type TooltipRow } from "@/components/heatmap/tooltip-shell";
import type { HeatmapCell } from "@/lib/dashboard/types";
import { fmtDate } from "@/lib/dates/format";
import type { NutritionTooltipData } from "@/lib/heatmap/modes/nutrition";

const STATUS_WORD = { tracked: "Tracked", partial: "Partial", missing: "Not logged" } as const;

const grams = (v: number | null, target: number | null | undefined) =>
  v === null ? "–" : `${Math.round(v)} g${target ? ` / ${Math.round(target)}` : ""}`;

export function NutritionTooltip({ cell }: { cell: HeatmapCell }) {
  const data = cell.tooltip as NutritionTooltipData | null;
  if (!data) return <TooltipEmpty date={fmtDate(cell.date)} text="Before nutrition tracking" />;
  const { row, target, status } = data;
  if (!row || status === "missing") {
    return <TooltipEmpty date={fmtDate(cell.date)} text={cell.state === "none" ? "Not synced yet" : "Nothing logged"} />;
  }
  const rows: TooltipRow[] = [
    { key: "Status", value: STATUS_WORD[status], dot: cell.fill ?? undefined },
    {
      key: "Calories",
      value: `${Math.round(row.calories).toLocaleString("en-US")}${target ? ` / ${Math.round(target.calories).toLocaleString("en-US")}` : ""} kcal`,
    },
    { key: "Protein", value: grams(row.protein_g, target?.protein_g) },
    { key: "Carbs", value: grams(row.carbs_g, target?.carbs_g) },
    { key: "Fat", value: grams(row.fat_g, target?.fat_g) },
  ];
  return <TooltipShell date={fmtDate(cell.date)} rows={rows} />;
}
