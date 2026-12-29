import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import type { SeriesPoint } from '@gym/core';
import { fmtShortDate, formatNumber } from '../lib/format';
import { useTheme } from '../lib/theme';

export interface ChartSeries {
  label: string;
  points: SeriesPoint[];
  /** Dashed line, used for predictions so they don't rely on colour alone (NFR-6). */
  dashed?: boolean;
  band?: { lower: SeriesPoint[]; upper: SeriesPoint[] };
  showDots?: boolean;
}

const H = 200;
const PAD = { l: 44, r: 12, t: 12, b: 28 };

function niceRange(min: number, max: number): [number, number] {
  if (min === max) return [Math.max(0, min - 1), max + 1];
  const pad = (max - min) * 0.1;
  return [Math.max(0, min - pad), max + pad];
}

/** Accessible summary + optional data table, so the chart isn't the only way to read the data. */
function DataTable({ rows, unit }: { rows: { label: string; t: number; value: number }[]; unit: string }) {
  const theme = useTheme();
  return (
    <View style={{ gap: 2 }}>
      {rows.map((r, i) => (
        <Text key={i} style={{ color: theme.text, fontSize: 15 }}>
          {fmtShortDate(r.t)} · {r.label}: {formatNumber(r.value, 1)} {unit}
        </Text>
      ))}
    </View>
  );
}

function ChartFrame({
  summary,
  tableRows,
  unit,
  children,
  legend,
}: {
  summary: string;
  tableRows: { label: string; t: number; value: number }[];
  unit: string;
  children: (width: number) => React.ReactNode;
  legend?: { label: string; color: string; dashed?: boolean }[];
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [width, setWidth] = useState(0);
  const [table, setTable] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={summary}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{ height: H }}
      >
        {width > 0 ? children(width) : null}
      </View>
      {legend && legend.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }} importantForAccessibility="no-hide-descendants">
          {legend.map((l) => (
            <View key={l.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Svg width={24} height={8}>
                <Line x1={0} y1={4} x2={24} y2={4} stroke={l.color} strokeWidth={3} strokeDasharray={l.dashed ? '5,4' : undefined} />
              </Svg>
              <Text style={{ color: theme.text, fontSize: 14 }}>{l.label}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <Pressable onPress={() => setTable((v) => !v)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text style={{ color: theme.primary, fontWeight: '600' }}>{table ? t('chart.hideTable') : t('chart.showTable')}</Text>
      </Pressable>
      {table ? <DataTable rows={tableRows} unit={unit} /> : null}
    </View>
  );
}

export function LineChart({ series, unit, summary }: { series: ChartSeries[]; unit: string; summary: string }) {
  const theme = useTheme();
  const all = series.flatMap((s) => [...s.points, ...(s.band?.lower ?? []), ...(s.band?.upper ?? [])]);
  const tableRows = series.flatMap((s) => s.points.map((p) => ({ label: s.label, ...p }))).sort((a, b) => a.t - b.t);
  if (!all.length) return null;
  const minT = Math.min(...all.map((p) => p.t));
  const maxT = Math.max(...all.map((p) => p.t));
  const [minV, maxV] = niceRange(Math.min(...all.map((p) => p.value)), Math.max(...all.map((p) => p.value)));

  return (
    <ChartFrame
      summary={summary}
      tableRows={tableRows}
      unit={unit}
      legend={series.map((s, i) => ({ label: s.label, color: theme.chart[i % theme.chart.length]!, dashed: s.dashed }))}
    >
      {(width) => {
        const x = (t: number) => PAD.l + (maxT === minT ? (width - PAD.l - PAD.r) / 2 : ((t - minT) / (maxT - minT)) * (width - PAD.l - PAD.r));
        const y = (v: number) => PAD.t + (1 - (v - minV) / (maxV - minV)) * (H - PAD.t - PAD.b);
        const path = (pts: SeriesPoint[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
        const ticks = [minV, (minV + maxV) / 2, maxV];
        return (
          <Svg width={width} height={H}>
            {ticks.map((v, i) => (
              <G key={i}>
                <Line x1={PAD.l} x2={width - PAD.r} y1={y(v)} y2={y(v)} stroke={theme.border} strokeWidth={1} />
                <SvgText x={PAD.l - 6} y={y(v) + 4} fontSize={11} fill={theme.textMuted} textAnchor="end">
                  {formatNumber(v, 0)}
                </SvgText>
              </G>
            ))}
            <SvgText x={PAD.l} y={H - 8} fontSize={11} fill={theme.textMuted}>
              {fmtShortDate(minT)}
            </SvgText>
            <SvgText x={width - PAD.r} y={H - 8} fontSize={11} fill={theme.textMuted} textAnchor="end">
              {fmtShortDate(maxT)}
            </SvgText>
            {series.map((s, i) => {
              const color = theme.chart[i % theme.chart.length]!;
              const band = s.band && s.band.upper.length > 1 ? `${path(s.band.upper)} ${[...s.band.lower].reverse().map((p) => `L${x(p.t)},${y(p.value)}`).join(' ')} Z` : null;
              return (
                <G key={s.label}>
                  {band ? <Path d={band} fill={color} opacity={0.15} /> : null}
                  {s.points.length > 1 ? (
                    <Path d={path(s.points)} stroke={color} strokeWidth={2.5} fill="none" strokeDasharray={s.dashed ? '6,5' : undefined} />
                  ) : null}
                  {(s.showDots ?? !s.dashed) && s.points.length < 60
                    ? s.points.map((p, j) => <Circle key={j} cx={x(p.t)} cy={y(p.value)} r={3.5} fill={color} />)
                    : null}
                </G>
              );
            })}
          </Svg>
        );
      }}
    </ChartFrame>
  );
}

export function BarChart({
  data,
  unit,
  summary,
  label,
}: {
  data: { start: number; value: number }[];
  unit: string;
  summary: string;
  label: string;
}) {
  const theme = useTheme();
  const tableRows = data.filter((d) => d.value > 0).map((d) => ({ label, t: d.start, value: d.value }));
  if (!data.length) return null;
  const maxV = Math.max(1, ...data.map((d) => d.value));
  return (
    <ChartFrame summary={summary} tableRows={tableRows} unit={unit}>
      {(width) => {
        const innerW = width - PAD.l - PAD.r;
        const bw = innerW / data.length;
        const y = (v: number) => PAD.t + (1 - v / maxV) * (H - PAD.t - PAD.b);
        return (
          <Svg width={width} height={H}>
            {[0, maxV / 2, maxV].map((v, i) => (
              <G key={i}>
                <Line x1={PAD.l} x2={width - PAD.r} y1={y(v)} y2={y(v)} stroke={theme.border} strokeWidth={1} />
                <SvgText x={PAD.l - 6} y={y(v) + 4} fontSize={11} fill={theme.textMuted} textAnchor="end">
                  {formatNumber(v, 0)}
                </SvgText>
              </G>
            ))}
            {data.map((d, i) => (
              <Rect
                key={i}
                x={PAD.l + i * bw + bw * 0.15}
                width={Math.max(1, bw * 0.7)}
                y={y(d.value)}
                height={Math.max(0, H - PAD.b - y(d.value))}
                fill={theme.chart[0]}
                rx={2}
              />
            ))}
            <SvgText x={PAD.l} y={H - 8} fontSize={11} fill={theme.textMuted}>
              {fmtShortDate(data[0]!.start)}
            </SvgText>
            <SvgText x={width - PAD.r} y={H - 8} fontSize={11} fill={theme.textMuted} textAnchor="end">
              {fmtShortDate(data[data.length - 1]!.start)}
            </SvgText>
          </Svg>
        );
      }}
    </ChartFrame>
  );
}
