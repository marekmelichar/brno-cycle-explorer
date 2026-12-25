import { CATEGORIES, CATEGORY_ORDER, type InfraCategory } from '@bce/shared';
import { useChartStyle } from './chartStyle';

/** On the map, categories of one colour differ by width and dashes; in charts the second and third of them by texture. */
const TEXTURE: Partial<Record<InfraCategory, 'stripes' | 'dots'>> = { shared_path: 'stripes', protective_lane: 'stripes', pictogram: 'stripes', no_motor_traffic: 'dots' };

/** CSS stripes for bars that are not SVG. */
export const stripes = (gap: string) => `repeating-linear-gradient(45deg, transparent 0 4px, ${gap} 4px 6px)`;

export const chartFill = (c: InfraCategory, dark: boolean) => (TEXTURE[c] ? `url(#bce-fill-${c})` : CATEGORIES[c][dark ? 'colorDark' : 'color']);

/** Patterns behind `chartFill`; render once next to the charts. */
export function ChartFills() {
  const chart = useChartStyle();
  return (
    <svg width={0} height={0} aria-hidden="true" style={{ position: 'absolute' }}>
      <defs>
        {CATEGORY_ORDER.filter((c) => TEXTURE[c]).map((c) => (
          <pattern key={c} id={`bce-fill-${c}`} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform={TEXTURE[c] === 'stripes' ? 'rotate(45)' : undefined}>
            <rect width={6} height={6} fill={CATEGORIES[c][chart.dark ? 'colorDark' : 'color']} />
            {TEXTURE[c] === 'stripes' ? <rect width={2} height={6} fill={chart.paper} /> : <circle cx={3} cy={3} r={1.4} fill={chart.paper} />}
          </pattern>
        ))}
      </defs>
    </svg>
  );
}
