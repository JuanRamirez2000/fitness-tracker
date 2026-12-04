import { NutritionTooltip } from "@/components/heatmap/tooltips/nutrition-tooltip";
import type { DashboardData, HeatmapCell, HeatmapMode, LegendItem, ModeContext } from "@/lib/dashboard/types";
import type { DailyNutrition, NutritionTarget } from "@/lib/data/nutrition";
import { cellDateState, isInRange } from "@/lib/heatmap/cell-state";
import { CELL_NO_DATA } from "@/lib/heatmap/colors";
import { nutritionDays, type NutritionStatus } from "@/lib/nutrition/status";
import type { Palette } from "@/lib/theme/palette";

/** What the nutrition mode's Tooltip reads back out of HeatmapCell.tooltip. */
export interface NutritionTooltipData {
  status: NutritionStatus;
  row: DailyNutrition | null;
  target: NutritionTarget | null;
}

/** A logged day's fill by its status: tracked, partial, or missed. */
export function nutritionFill(status: NutritionStatus, palette: Palette): string {
  return { tracked: palette.good, partial: palette.warn, missing: palette.missed }[status];
}

/**
 * Each day colored by whether food got logged (lib/nutrition/status.ts). Days before the first
 * sync are "no data", not missed: the Shortcut didn't exist yet. Today stays "no data" until
 * the next morning's run sends it.
 */
export const NUTRITION_MODE: HeatmapMode = {
  id: "nutrition",
  label: "Nutrition",
  toCells(data: DashboardData, ctx: ModeContext): HeatmapCell[] {
    const { window } = data.heatmap;
    const since = data.nutrition.days.find((d) => d.calories > 0)?.local_date ?? null;
    const days = nutritionDays(data.nutrition.days, data.nutrition.targets, window.from, window.to);
    return days.map(({ date, status, row, target }) => {
      const dateState = cellDateState(date, data.programStart, data.today);
      const inRange = isInRange(date, ctx.range);
      if (dateState !== "in_program") return { date, fill: null, state: dateState, inRange, tooltip: null };
      const tooltip: NutritionTooltipData = { status, row, target };
      if (status === "missing" && (since === null || date < since || date === data.today)) {
        return { date, fill: CELL_NO_DATA, state: "none", inRange, tooltip: date === data.today ? tooltip : null };
      }
      return { date, fill: nutritionFill(status, ctx.palette), state: "data", inRange, tooltip };
    });
  },
  legend(ctx: ModeContext): LegendItem[] {
    return [
      { label: "tracked", swatch: nutritionFill("tracked", ctx.palette) },
      { label: "partial", swatch: nutritionFill("partial", ctx.palette) },
      { label: "missed", swatch: nutritionFill("missing", ctx.palette) },
      { label: "no data", swatch: CELL_NO_DATA },
      { label: "future", swatch: "transparent" },
    ];
  },
  Tooltip: NutritionTooltip,
};
