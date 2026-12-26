import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { UNMATCHED_COLOR, categoryLabel, unmatchedLabel, type InfraCategory } from '@bce/shared';
import type { RouteAnalysis } from '@bce/geo';
import { useI18n } from '../i18n';
import { fmtKm, fmtPct } from '../services/format';
import { ChartFills, chartFill } from './ChartFills';
import { useChartStyle } from './chartStyle';

/** Kilometres of a route by type of infrastructure. In a file of its own: the chart library is big. */
export function CategoryChart({ analysis }: { analysis: RouteAnalysis }) {
  const { t, lang } = useI18n();
  const chart = useChartStyle();
  const data = analysis.byCategory.map((c) => ({
    key: c.key,
    name: c.key === 'unmatched' ? unmatchedLabel(lang) : categoryLabel(c.key as InfraCategory, lang),
    km: c.length / 1000,
    share: c.share,
    color: c.key === 'unmatched' ? UNMATCHED_COLOR : chartFill(c.key as InfraCategory, chart.dark),
  }));
  return (
    <>
      <ChartFills />
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 0, right: 12, top: 0, bottom: 0 }} barCategoryGap={2}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="name" width={150} tick={{ fill: chart.axis, fontSize: 13 }} axisLine={false} tickLine={false} />
          <Tooltip
            {...chart.tooltip}
            formatter={(_v: number, _n: string, item: { payload?: { km: number; share: number } }) => [
              `${fmtKm((item.payload?.km ?? 0) * 1000)} (${fmtPct(item.payload?.share ?? 0)})`,
              t('stats.route.length'),
            ]}
          />
          <Bar dataKey="km" radius={[0, 4, 4, 0]} isAnimationActive={false}>
            {data.map((d) => (
              <Cell key={d.key} fill={d.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </>
  );
}
