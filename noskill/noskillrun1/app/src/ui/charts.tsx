import { useState } from 'react';
import { Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import type { Point } from '../core/stats';
import { formatDate, strings } from '../i18n';
import { Small } from './components';
import { useTheme } from './theme';

/**
 * Lightweight SVG charts (react-native-svg works on iOS, Android and web).
 * Series are told apart by line style and marker shape as well as colour, and
 * every chart has a text summary for screen readers (NFR-6).
 */

export interface LineSeries {
  label: string;
  points: Point[];
  color: string;
  dashed?: boolean;
  marker?: 'circle' | 'square' | 'none';
}

const PAD = { left: 44, right: 12, top: 12, bottom: 28 };

function useWidth(): [number, (e: LayoutChangeEvent) => void] {
  const [w, setW] = useState(0);
  return [w, (e) => setW(Math.round(e.nativeEvent.layout.width))];
}

function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) {
    const d = Math.abs(min) * 0.1 || 1;
    min -= d;
    max += d;
  }
  const span = max - min;
  const step0 = span / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) ?? step0;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  let v = start;
  ticks.push(Number(v.toFixed(6)));
  while (v < max - 1e-9) {
    v += step;
    ticks.push(Number(v.toFixed(6)));
  }
  return ticks;
}

function shortDate(t: number, spanDays: number): string {
  if (spanDays > 400) return formatDate(t, { month: 'short', year: '2-digit' });
  return formatDate(t, { day: 'numeric', month: 'short' });
}

export function LineChart({
  title,
  series,
  band,
  formatY,
  height = 200,
  emptyText,
}: {
  title: string;
  series: LineSeries[];
  band?: { lower: Point[]; upper: Point[] };
  formatY: (v: number) => string;
  height?: number;
  emptyText?: string;
}) {
  const theme = useTheme();
  const [width, onLayout] = useWidth();
  const all = series.flatMap((s) => s.points).concat(band ? [...band.lower, ...band.upper] : []);
  if (all.length === 0) {
    return <Small style={{ paddingVertical: 16 }}>{emptyText ?? strings.stats.noWorkouts}</Small>;
  }
  let tMin = Math.min(...all.map((p) => p.t));
  let tMax = Math.max(...all.map((p) => p.t));
  if (tMin === tMax) {
    tMin -= 86_400_000;
    tMax += 86_400_000;
  }
  const values = all.map((p) => p.value);
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const plotW = Math.max(1, width - PAD.left - PAD.right);
  const plotH = height - PAD.top - PAD.bottom;
  const x = (t: number) => PAD.left + ((t - tMin) / (tMax - tMin)) * plotW;
  const y = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin || 1)) * plotH;
  const spanDays = (tMax - tMin) / 86_400_000;
  const xTicks = [tMin, tMin + (tMax - tMin) / 2, tMax];

  const summary = series
    .filter((s) => s.points.length > 0)
    .map((s) => {
      const vs = s.points.map((p) => p.value);
      return strings.stats.chartSummary(s.label, s.points.length, formatY(Math.min(...vs)), formatY(Math.max(...vs)));
    })
    .join(' ');

  return (
    <View>
      <View
        onLayout={onLayout}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${title}. ${summary}`}
        style={{ height }}
      >
        {width > 0 ? (
          <Svg width={width} height={height}>
            {ticks.map((v) => (
              <G key={`y${v}`}>
                <Line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke={theme.border} strokeWidth={1} />
                <SvgText x={PAD.left - 6} y={y(v) + 4} fontSize={11} fill={theme.muted} textAnchor="end">
                  {formatY(v)}
                </SvgText>
              </G>
            ))}
            {xTicks.map((t, i) => (
              <SvgText
                key={`x${i}`}
                x={x(t)}
                y={height - 8}
                fontSize={11}
                fill={theme.muted}
                textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}
              >
                {shortDate(t, spanDays)}
              </SvgText>
            ))}
            {band && band.lower.length > 1 ? (
              <Polygon
                points={[...band.upper, ...[...band.lower].reverse()].map((p) => `${x(p.t)},${y(p.value)}`).join(' ')}
                fill={theme.band}
              />
            ) : null}
            {series.map((s, si) => {
              if (s.points.length === 0) return null;
              const d = s.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.t).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
              return (
                <G key={si}>
                  <Path d={d} stroke={s.color} strokeWidth={2.5} fill="none" strokeDasharray={s.dashed ? '6,5' : undefined} />
                  {s.marker !== 'none' && s.points.length <= 120
                    ? s.points.map((p, i) =>
                        s.marker === 'square' ? (
                          <Rect key={i} x={x(p.t) - 3.5} y={y(p.value) - 3.5} width={7} height={7} fill={s.color} />
                        ) : (
                          <Circle key={i} cx={x(p.t)} cy={y(p.value)} r={3.5} fill={s.color} />
                        ),
                      )
                    : null}
                </G>
              );
            })}
          </Svg>
        ) : null}
      </View>
      <Legend series={series} band={!!band} />
    </View>
  );
}

function Legend({ series, band }: { series: LineSeries[]; band: boolean }) {
  const theme = useTheme();
  if (series.length < 2 && !band && !series.some((s) => s.dashed)) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 6 }} importantForAccessibility="no-hide-descendants">
      {series.map((s, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Svg width={30} height={12}>
            <Line x1={0} x2={30} y1={6} y2={6} stroke={s.color} strokeWidth={2.5} strokeDasharray={s.dashed ? '6,5' : undefined} />
            {s.marker === 'square' ? <Rect x={11.5} y={2.5} width={7} height={7} fill={s.color} /> : null}
            {s.marker === 'circle' || s.marker === undefined ? <Circle cx={15} cy={6} r={3.5} fill={s.color} /> : null}
          </Svg>
          <Text style={{ color: theme.text, fontSize: 13, marginLeft: 6 }}>{s.label}</Text>
        </View>
      ))}
      {band ? (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ width: 22, height: 12, backgroundColor: theme.band }} />
          <Text style={{ color: theme.text, fontSize: 13, marginLeft: 6 }}>{strings.common.estimate} range</Text>
        </View>
      ) : null}
    </View>
  );
}

export interface Bar {
  t: number;
  value: number;
}

export function BarChart({
  title,
  bars,
  color,
  formatY = (v) => String(Math.round(v)),
  labelFor,
  height = 180,
}: {
  title: string;
  bars: Bar[];
  color: string;
  formatY?: (v: number) => string;
  labelFor: (t: number) => string;
  height?: number;
}) {
  const theme = useTheme();
  const [width, onLayout] = useWidth();
  if (bars.length === 0) return <Small style={{ paddingVertical: 16 }}>{strings.stats.noWorkouts}</Small>;
  const max = Math.max(1, ...bars.map((b) => b.value));
  const ticks = niceTicks(0, max, 3);
  const yMax = ticks[ticks.length - 1];
  const plotW = Math.max(1, width - PAD.left - PAD.right);
  const plotH = height - PAD.top - PAD.bottom;
  const slot = plotW / bars.length;
  const barW = Math.max(2, Math.min(40, slot * 0.7));
  const y = (v: number) => PAD.top + (1 - v / yMax) * plotH;
  const labelEvery = Math.max(1, Math.ceil(bars.length / Math.max(1, Math.floor(plotW / 56))));
  const total = bars.reduce((s, b) => s + b.value, 0);
  const nonZero = bars.filter((b) => b.value > 0);
  const summary = `${title}. ${bars.length} periods, total ${formatY(total)}, highest ${formatY(max)}${
    nonZero.length ? `, most recent ${labelFor(bars[bars.length - 1].t)}: ${formatY(bars[bars.length - 1].value)}` : ''
  }.`;
  return (
    <View onLayout={onLayout} accessible accessibilityRole="image" accessibilityLabel={summary} style={{ height }}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          {ticks.map((v) => (
            <G key={`y${v}`}>
              <Line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke={theme.border} strokeWidth={1} />
              <SvgText x={PAD.left - 6} y={y(v) + 4} fontSize={11} fill={theme.muted} textAnchor="end">
                {formatY(v)}
              </SvgText>
            </G>
          ))}
          {bars.map((b, i) => {
            const cx = PAD.left + slot * i + slot / 2;
            return (
              <G key={b.t}>
                {b.value > 0 ? (
                  <Rect x={cx - barW / 2} y={y(b.value)} width={barW} height={Math.max(1, y(0) - y(b.value))} fill={color} rx={2} />
                ) : null}
                {i % labelEvery === 0 ? (
                  <SvgText x={cx} y={height - 8} fontSize={11} fill={theme.muted} textAnchor="middle">
                    {labelFor(b.t)}
                  </SvgText>
                ) : null}
              </G>
            );
          })}
        </Svg>
      ) : null}
    </View>
  );
}
