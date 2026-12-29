import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { niceTicks } from '../core/chartScale';
import type { Point } from '../core/stats';
import { formatShortDate, t } from '../i18n';
import { useTheme } from './theme';

export interface Series {
  label: string;
  points: Point[];
  color: string;
  dashed?: boolean;
  /** Marker shape, so series are distinguishable without colour (NFR-6). */
  marker?: 'circle' | 'square' | 'none';
}

const PAD = { left: 48, right: 14, top: 12, bottom: 28 };

function useWidth(): [number, (e: LayoutChangeEvent) => void] {
  const [w, setW] = useState(0);
  return [w, (e) => setW(Math.round(e.nativeEvent.layout.width))];
}

function DataTable({ rows, formatY }: { rows: { series: string; t: number; value: number }[]; formatY: (v: number) => string }) {
  const th = useTheme();
  return (
    <View style={{ marginTop: 8 }}>
      {rows.map((r, i) => (
        <View key={i} style={[styles.tableRow, { borderColor: th.border }]} accessible accessibilityLabel={`${r.series}, ${formatShortDate(r.t)}: ${formatY(r.value)}`}>
          <Text style={[styles.cell, { color: th.text, flex: 1.4 }]}>{r.series}</Text>
          <Text style={[styles.cell, { color: th.text }]}>{formatShortDate(r.t)}</Text>
          <Text style={[styles.cell, { color: th.text, textAlign: 'right' }]}>{formatY(r.value)}</Text>
        </View>
      ))}
    </View>
  );
}

function TableToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const th = useTheme();
  return (
    <Pressable onPress={onToggle} accessibilityRole="button" style={styles.toggle}>
      <Text style={{ color: th.primary, fontWeight: '600', fontSize: 15 }}>{open ? t('common.hideData') : t('common.showData')}</Text>
    </Pressable>
  );
}

export function LineChart({
  title,
  series,
  height = 200,
  formatY = (v) => String(Math.round(v * 10) / 10),
}: {
  title: string;
  series: Series[];
  height?: number;
  formatY?: (v: number) => string;
}) {
  const th = useTheme();
  const [width, onLayout] = useWidth();
  const [showTable, setShowTable] = useState(false);
  const all = series.flatMap((s) => s.points);

  const geo = useMemo(() => {
    if (all.length === 0 || width === 0) return null;
    let x0 = Math.min(...all.map((p) => p.t));
    let x1 = Math.max(...all.map((p) => p.t));
    if (x0 === x1) {
      x0 -= 86400000;
      x1 += 86400000;
    }
    const vals = all.map((p) => p.value);
    const ticks = niceTicks(Math.min(...vals), Math.max(...vals));
    const y0 = ticks[0];
    const y1 = ticks[ticks.length - 1];
    const iw = width - PAD.left - PAD.right;
    const ih = height - PAD.top - PAD.bottom;
    const x = (tv: number) => PAD.left + ((tv - x0) / (x1 - x0)) * iw;
    const y = (v: number) => PAD.top + ih - ((v - y0) / (y1 - y0 || 1)) * ih;
    return { x0, x1, ticks, x, y, iw, ih };
  }, [all, width, height]);

  const summary =
    all.length === 0
      ? t('stats.chartEmpty', { title })
      : `${t('stats.chartSummary', {
          title,
          count: all.length,
          first: formatShortDate(Math.min(...all.map((p) => p.t))),
          last: formatShortDate(Math.max(...all.map((p) => p.t))),
        })} ${series
          .filter((s) => s.points.length)
          .map((s) => `${s.label}: ${formatY(s.points[s.points.length - 1].value)}`)
          .join('; ')}`;

  return (
    <View>
      <View onLayout={onLayout} accessible accessibilityRole="image" accessibilityLabel={summary} style={{ height }}>
        {geo && (
          <Svg width={width} height={height}>
            {geo.ticks.map((v) => (
              <G key={v}>
                <Line x1={PAD.left} x2={width - PAD.right} y1={geo.y(v)} y2={geo.y(v)} stroke={th.chart.grid} strokeWidth={1} />
                <SvgText x={PAD.left - 6} y={geo.y(v) + 4} fontSize={11} fill={th.textMuted} textAnchor="end">
                  {formatY(v)}
                </SvgText>
              </G>
            ))}
            {[geo.x0, (geo.x0 + geo.x1) / 2, geo.x1].map((tv, i) => (
              <SvgText
                key={i}
                x={geo.x(tv)}
                y={height - 8}
                fontSize={11}
                fill={th.textMuted}
                textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}
              >
                {formatShortDate(tv)}
              </SvgText>
            ))}
            {series.map((s) => {
              if (s.points.length === 0) return null;
              const d = s.points.map((p, i) => `${i ? 'L' : 'M'}${geo.x(p.t).toFixed(1)},${geo.y(p.value).toFixed(1)}`).join(' ');
              return (
                <G key={s.label}>
                  <Path d={d} stroke={s.color} strokeWidth={2.5} fill="none" strokeDasharray={s.dashed ? '7,5' : undefined} />
                  {s.marker !== 'none' &&
                    s.points.length <= 60 &&
                    s.points.map((p, i) =>
                      s.marker === 'square' ? (
                        <Rect key={i} x={geo.x(p.t) - 3.5} y={geo.y(p.value) - 3.5} width={7} height={7} fill={s.color} />
                      ) : (
                        <Circle key={i} cx={geo.x(p.t)} cy={geo.y(p.value)} r={3.5} fill={s.color} />
                      ),
                    )}
                </G>
              );
            })}
          </Svg>
        )}
        {all.length === 0 && (
          <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
            <Text style={{ color: th.textMuted, fontSize: 16 }}>{t('stats.noData')}</Text>
          </View>
        )}
      </View>
      <Legend series={series} />
      {all.length > 0 && <TableToggle open={showTable} onToggle={() => setShowTable((v) => !v)} />}
      {showTable && (
        <DataTable
          formatY={formatY}
          rows={series.flatMap((s) => s.points.map((p) => ({ series: s.label, t: p.t, value: p.value })))}
        />
      )}
    </View>
  );
}

export function Legend({ series }: { series: Series[] }) {
  const th = useTheme();
  if (series.length < 2) return null;
  return (
    <View style={styles.legend}>
      {series.map((s) => (
        <View key={s.label} style={styles.legendItem} accessible={false}>
          <Svg width={30} height={12}>
            <Line x1={1} x2={29} y1={6} y2={6} stroke={s.color} strokeWidth={2.5} strokeDasharray={s.dashed ? '5,4' : undefined} />
            {s.marker === 'square' ? <Rect x={11.5} y={2.5} width={7} height={7} fill={s.color} /> : s.marker === 'none' ? null : <Circle cx={15} cy={6} r={3.5} fill={s.color} />}
          </Svg>
          <Text style={{ color: th.text, fontSize: 14, marginLeft: 6 }}>{s.label}</Text>
        </View>
      ))}
    </View>
  );
}

export function BarChart({
  title,
  bars,
  height = 180,
  formatX,
}: {
  title: string;
  bars: { t: number; value: number }[];
  height?: number;
  formatX: (t: number) => string;
}) {
  const th = useTheme();
  const [width, onLayout] = useWidth();
  const [showTable, setShowTable] = useState(false);
  const max = Math.max(1, ...bars.map((b) => b.value));
  const ticks = niceTicks(0, max, 3).filter((v) => v >= 0 && Number.isInteger(v));
  const top = ticks[ticks.length - 1] || 1;
  const iw = Math.max(0, width - PAD.left - PAD.right);
  const ih = height - PAD.top - PAD.bottom;
  const bw = bars.length ? iw / bars.length : 0;
  const labelEvery = Math.max(1, Math.ceil(bars.length / Math.max(1, Math.floor(iw / 56))));
  const total = bars.reduce((n, b) => n + b.value, 0);
  const summary = `${title}: ${bars.map((b) => `${formatX(b.t)} ${b.value}`).join(', ')}. Total ${total}.`;
  return (
    <View>
      <View onLayout={onLayout} accessible accessibilityRole="image" accessibilityLabel={summary} style={{ height }}>
        {width > 0 && (
          <Svg width={width} height={height}>
            {ticks.map((v) => {
              const y = PAD.top + ih - (v / top) * ih;
              return (
                <G key={v}>
                  <Line x1={PAD.left} x2={width - PAD.right} y1={y} y2={y} stroke={th.chart.grid} strokeWidth={1} />
                  <SvgText x={PAD.left - 6} y={y + 4} fontSize={11} fill={th.textMuted} textAnchor="end">
                    {v}
                  </SvgText>
                </G>
              );
            })}
            {bars.map((b, i) => {
              const h = (b.value / top) * ih;
              const x = PAD.left + i * bw;
              return (
                <G key={b.t}>
                  {b.value > 0 && <Rect x={x + bw * 0.15} y={PAD.top + ih - h} width={Math.max(1, bw * 0.7)} height={h} rx={2} fill={th.chart.bar} />}
                  {i % labelEvery === 0 && (
                    <SvgText x={x + bw / 2} y={height - 8} fontSize={11} fill={th.textMuted} textAnchor="middle">
                      {formatX(b.t)}
                    </SvgText>
                  )}
                </G>
              );
            })}
          </Svg>
        )}
      </View>
      <TableToggle open={showTable} onToggle={() => setShowTable((v) => !v)} />
      {showTable && (
        <View style={{ marginTop: 8 }}>
          {bars.map((b) => (
            <View key={b.t} style={[styles.tableRow, { borderColor: th.border }]}>
              <Text style={[styles.cell, { color: th.text }]}>{formatX(b.t)}</Text>
              <Text style={[styles.cell, { color: th.text, textAlign: 'right' }]}>{b.value}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', marginRight: 16, marginBottom: 4 },
  toggle: { minHeight: 44, justifyContent: 'center' },
  tableRow: { flexDirection: 'row', paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  cell: { flex: 1, fontSize: 14 },
});
