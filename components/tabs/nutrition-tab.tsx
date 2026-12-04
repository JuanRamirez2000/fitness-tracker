import { NutritionChart } from "@/components/charts/nutrition-chart";
import { KpiCards } from "@/components/dashboard/kpi-cards";
import { CardGrid, Cell, Section, SectionHeading, SectionHeadingRow, SectionLabel } from "@/components/dashboard/layout";
import { RangeControl } from "@/components/dashboard/range-control";
import { NutritionHeatmap } from "@/components/heatmap/heatmaps";
import { NUTRITION_CONSISTENCY_KPIS, NUTRITION_DAY_KPIS } from "@/dashboard.config";
import type { DashboardData } from "@/lib/dashboard/types";

/**
 * Nutrition: is food getting logged, and how does it compare to target? MacroFactor's day totals
 * arrive each morning from an iOS Shortcut (docs/nutrition-shortcut.md). The year of logging first,
 * then the latest day and the consistency numbers, then calories and protein over the range.
 */
export function NutritionTab({ data }: { data: DashboardData }) {
  return (
    <>
      <Section id="nutrition-logging">
        <SectionHeading n="01">Did I log?</SectionHeading>
        <CardGrid>
          <Cell span={12}>
            <NutritionHeatmap data={data} />
          </Cell>
        </CardGrid>
      </Section>
      <Section id="nutrition-stats">
        <SectionHeadingRow n="02" control={<RangeControl current={data.dateRange} tab="nutrition" sport="all" today={data.today} />}>
          How am I eating?
        </SectionHeadingRow>
        <SectionLabel>Latest day</SectionLabel>
        <KpiCards data={data} ids={NUTRITION_DAY_KPIS} columns={4} />
        <SectionLabel>Consistency</SectionLabel>
        <KpiCards data={data} ids={NUTRITION_CONSISTENCY_KPIS} />
      </Section>
      <Section id="nutrition-trends">
        <SectionHeading n="03">Trends</SectionHeading>
        <CardGrid>
          <Cell span={6}>
            <NutritionChart data={data} series="calories" />
          </Cell>
          <Cell span={6}>
            <NutritionChart data={data} series="protein_g" />
          </Cell>
        </CardGrid>
      </Section>
    </>
  );
}
