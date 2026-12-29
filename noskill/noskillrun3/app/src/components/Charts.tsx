// Lightweight SVG charts. Accessibility (NFR-6): every chart has a text
// summary for screen readers and an optional data table; series are told
// apart by line style and marker shape as well as colour.

import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { formatDate, t } from '../i18n';
import { spacing, useTheme } from '../theme/theme';
import { T } from './ui';
import { niceTicks } from '../core/chartScale';

export interface ChartPoint {
  t: number;
  value: number;
}

export interface LineSeries {
  label: string;
  points: ChartPoint[];
  dashed?: boolean;
  marker?: 'circle' | 'square' | 'none';
  color?: number; // palette index
}

function useWidth(): [number, (e: LayoutChangeEvent) => void] {
  const [w, setW] = useState(0);
  return [w, (e) => setW(Math.round(e.nativeEvent.layout.width))];
}

const PAD = { left: 48, right: 12, top: 10, bottom: 26 };

function shortDate(t: number, spanDays: number): string {
  return spanDays > 300
    ? formatDate(t, { month: 'short', year: '2-digit' })
    : formatDate(t, { day: 'numeric', month: 'short' });
}

function TableToggle({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const c = useTheme();
  return (
    <View>
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={styles.tableToggle}
      >
        <T variant="small" color={c.primary} style={styles.link}>
          {open ? t('stats.hideTable') : t('stats.showTable')}
        </T>
      </Pressable>
      {open ? <View style={[styles.table, { borderColor: c.border }]}>{children}</View> : null}
    </View>
  );
}

function TableRow({ cells, header }: { cells: string[]; header?: boolean }) {
  const c = useTheme();
  return (
    <View style={[styles.tableRow, { borderColor: c.border }]}>
      {cells.map((cell, i) => (
        <T
          key={i}
          variant="small"
          color={header ? c.textMuted : c.text}
          style={[styles.tableCell, header && styles.bold]}
        >
          {cell}
        </T>
      ))}
    </View>
  );
}

export function LineChart({
  title,
  series,
  yFormat,
  height = 200,
  domain,
  emptyText,
}: {
  title: string;
  series: LineSeries[];
  yFormat: (v: number) => string;
  height?: number;
  domain?: { from: number; to: number };
  emptyText?: string;
}) {
  const c = useTheme();
  const [width, onLayout] = useWidth();
  const all = series.flatMap((s) => s.points);

  const geom = useMemo(() => {
    if (all.length === 0) return null;
    let tMin = domain?.from ?? Math.min(...all.map((p) => p.t));
    let tMax = domain?.to ?? Math.max(...all.map((p) => p.t));
    if (tMin === tMax) {
      tMin -= 86400000;
      tMax += 86400000;
    }
    const vals = all.map((p) => p.value);
    const ticks = niceTicks(Math.min(...vals), Math.max(...vals));
    const vMin = ticks[0] as number;
    const vMax = ticks[ticks.length - 1] as number;
    const plotW = Math.max(10, width - PAD.left - PAD.right);
    const plotH = height - PAD.top - PAD.bottom;
    const x = (t: number) => PAD.left + ((t - tMin) / (tMax - tMin)) * plotW;
    const y = (v: number) => PAD.top + plotH - ((v - vMin) / (vMax - vMin || 1)) * plotH;
    const spanDays = (tMax - tMin) / 86400000;
    const xTicks = [tMin, tMin + (tMax - tMin) / 2, tMax];
    return { x, y, ticks, xTicks, spanDays, plotW, plotH };
  }, [all, width, height, domain]);

  if (all.length === 0) {
    return <T variant="muted">{emptyText ?? t('stats.noData')}</T>;
  }

  const first = series.find((s) => s.points.length);
  const summary = series
    .filter((s) => s.points.length)
    .map((s) => {
      const pts = s.points;
      return t('stats.chartSummaryLine', {
        title: s.label,
        count: pts.length,
        from: formatDate(pts[0]!.t),
        to: formatDate(pts[pts.length - 1]!.t),
        latest: yFormat(pts[pts.length - 1]!.value),
      });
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
        {width > 0 && geom && first ? (
          <Svg width={width} height={height}>
            {geom.ticks.map((v) => (
              <G key={`y${v}`}>
                <Line
                  x1={PAD.left}
                  x2={width - PAD.right}
                  y1={geom.y(v)}
                  y2={geom.y(v)}
                  stroke={c.border}
                  strokeWidth={1}
                />
                <SvgText x={PAD.left - 6} y={geom.y(v) + 4} fontSize={11} fill={c.textMuted} textAnchor="end">
                  {yFormat(v)}
                </SvgText>
              </G>
            ))}
            {geom.xTicks.map((tt, i) => (
              <SvgText
                key={`x${i}`}
                x={geom.x(tt)}
                y={height - 6}
                fontSize={11}
                fill={c.textMuted}
                textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}
              >
                {shortDate(tt, geom.spanDays)}
              </SvgText>
            ))}
            {series.map((s, si) => {
              if (!s.points.length) return null;
              const color = c.chart[s.color ?? si] ?? c.primary;
              const d = s.points
                .map((p, i) => `${i === 0 ? 'M' : 'L'}${geom.x(p.t).toFixed(1)},${geom.y(p.value).toFixed(1)}`)
                .join(' ');
              const showMarkers = s.marker !== 'none' && s.points.length <= 80;
              return (
                <G key={si}>
                  <Path
                    d={d}
                    stroke={color}
                    strokeWidth={2.5}
                    fill="none"
                    strokeDasharray={s.dashed ? '7,5' : undefined}
                  />
                  {showMarkers &&
                    s.points.map((p, i) =>
                      s.marker === 'square' ? (
                        <Rect
                          key={i}
                          x={geom.x(p.t) - 3.5}
                          y={geom.y(p.value) - 3.5}
                          width={7}
                          height={7}
                          fill={color}
                        />
                      ) : (
                        <Circle key={i} cx={geom.x(p.t)} cy={geom.y(p.value)} r={3.5} fill={color} />
                      ),
                    )}
                </G>
              );
            })}
          </Svg>
        ) : null}
      </View>
      {series.length > 1 ? (
        <View style={styles.legend}>
          {series.map((s, si) => {
            const color = c.chart[s.color ?? si] ?? c.primary;
            return (
              <View key={si} style={styles.legendItem}>
                <Svg width={30} height={12}>
                  <Line
                    x1={0}
                    x2={30}
                    y1={6}
                    y2={6}
                    stroke={color}
                    strokeWidth={2.5}
                    strokeDasharray={s.dashed ? '6,4' : undefined}
                  />
                  {s.marker === 'square' ? (
                    <Rect x={11.5} y={2.5} width={7} height={7} fill={color} />
                  ) : s.marker !== 'none' ? (
                    <Circle cx={15} cy={6} r={3.5} fill={color} />
                  ) : null}
                </Svg>
                <T variant="small">{s.label}</T>
              </View>
            );
          })}
        </View>
      ) : null}
      <TableToggle>
        <TableRow header cells={[t('stats.date'), ...series.map((s) => s.label)]} />
        {mergeByTime(series).map((r) => (
          <TableRow key={r.t} cells={[formatDate(r.t), ...r.values.map((v) => (v === null ? '–' : yFormat(v)))]} />
        ))}
      </TableToggle>
    </View>
  );
}

function mergeByTime(series: LineSeries[]): { t: number; values: (number | null)[] }[] {
  const map = new Map<number, (number | null)[]>();
  series.forEach((s, si) => {
    for (const p of s.points) {
      const t = Math.round(p.t);
      const row = map.get(t) ?? series.map(() => null);
      row[si] = p.value;
      map.set(t, row);
    }
  });
  return [...map.entries()].sort((a, b) => b[0] - a[0]).map(([t, values]) => ({ t, values }));
}

export interface Bar {
  label: string; // short axis label
  longLabel: string; // for table / screen reader
  value: number;
  value2?: number; // optional second series (grouped bars)
}

export function BarChart({
  title,
  bars,
  yFormat = (v) => String(v),
  height = 180,
  seriesLabels,
}: {
  title: string;
  bars: Bar[];
  yFormat?: (v: number) => string;
  height?: number;
  seriesLabels?: [string, string];
}) {
  const c = useTheme();
  const [width, onLayout] = useWidth();
  const grouped = bars.some((b) => b.value2 !== undefined);
  const max = Math.max(1, ...bars.map((b) => Math.max(b.value, b.value2 ?? 0)));
  const ticks = niceTicks(0, max, 3);
  const vMax = ticks[ticks.length - 1] as number;
  const plotW = Math.max(10, width - PAD.left - PAD.right);
  const plotH = height - PAD.top - PAD.bottom;
  const slot = bars.length ? plotW / bars.length : plotW;
  const barW = Math.max(2, Math.min(36, slot * 0.7));
  const labelEvery = Math.max(1, Math.ceil(bars.length / Math.max(1, Math.floor(plotW / 44))));
  const y = (v: number) => PAD.top + plotH - (v / vMax) * plotH;
  const total = bars.reduce((n, b) => n + b.value, 0);

  return (
    <View>
      <View
        onLayout={onLayout}
        style={{ height }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${title}. ${t('stats.chartSummaryBar', { title, total: yFormat(total), count: bars.length })}`}
      >
        {width > 0 ? (
          <Svg width={width} height={height}>
            {ticks.map((v) => (
              <G key={v}>
                <Line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke={c.border} strokeWidth={1} />
                <SvgText x={PAD.left - 6} y={y(v) + 4} fontSize={11} fill={c.textMuted} textAnchor="end">
                  {yFormat(v)}
                </SvgText>
              </G>
            ))}
            {bars.map((b, i) => {
              const cx = PAD.left + slot * i + slot / 2;
              const w = grouped ? barW / 2 : barW;
              return (
                <G key={i}>
                  <Rect
                    x={grouped ? cx - w : cx - w / 2}
                    y={y(b.value)}
                    width={w}
                    height={Math.max(0, y(0) - y(b.value))}
                    fill={c.chart[0]}
                    rx={2}
                  />
                  {grouped ? (
                    <Rect
                      x={cx}
                      y={y(b.value2 ?? 0)}
                      width={w}
                      height={Math.max(0, y(0) - y(b.value2 ?? 0))}
                      fill={c.chart[1]}
                      rx={2}
                      opacity={0.9}
                    />
                  ) : null}
                  {i % labelEvery === 0 ? (
                    <SvgText x={cx} y={height - 6} fontSize={11} fill={c.textMuted} textAnchor="middle">
                      {b.label}
                    </SvgText>
                  ) : null}
                </G>
              );
            })}
          </Svg>
        ) : null}
      </View>
      {grouped && seriesLabels ? (
        <View style={styles.legend}>
          {seriesLabels.map((l, i) => (
            <View key={l} style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: c.chart[i] }]} />
              <T variant="small">{`${l} (${i === 0 ? t('stats.leftBar') : t('stats.rightBar')})`}</T>
            </View>
          ))}
        </View>
      ) : null}
      <TableToggle>
        <TableRow header cells={['', ...(seriesLabels ?? [title])]} />
        {bars.map((b, i) => (
          <TableRow
            key={i}
            cells={[b.longLabel, yFormat(b.value), ...(b.value2 !== undefined ? [yFormat(b.value2)] : [])]}
          />
        ))}
      </TableToggle>
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  swatch: { width: 14, height: 14, borderRadius: 3 },
  tableToggle: { minHeight: 40, justifyContent: 'center' },
  link: { textDecorationLine: 'underline', fontWeight: '600' },
  table: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, maxHeight: 320, overflow: 'scroll' },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  tableCell: { flex: 1 },
  bold: { fontWeight: '700' },
});
