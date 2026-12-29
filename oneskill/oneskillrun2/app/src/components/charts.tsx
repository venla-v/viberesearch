import React, { useState } from 'react';
import { Platform, View, type LayoutChangeEvent, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { useTheme } from '@/theme';
import { Button, T } from './ui';
import { s } from '@/i18n';

/**
 * Lightweight SVG charts (work on iOS, Android and web via react-native-svg).
 * Accessibility: every chart has a text summary label, a legend for ≥ 2 series with
 * line keys (dashed = estimate, so meaning is not carried by colour alone), a tap/hover
 * readout and a table view (NFR-6).
 */

export interface SeriesPoint {
  t: number;
  value: number;
}

export interface LineSeries {
  key: string;
  label: string;
  color: string;
  points: SeriesPoint[];
  dashed?: boolean;
  band?: { t: number; low: number; high: number }[];
}

const FONT = Platform.select({ web: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif', default: undefined });
const PAD = { top: 12, right: 12, bottom: 28, left: 44 };

function niceTicks(min: number, max: number, count = 4, integer = false): number[] {
  const nonNegative = min >= 0;
  if (min === max) {
    const d = Math.abs(min) * 0.1 || 1;
    min -= d;
    max += d;
  }
  // Never show a negative axis for data that cannot be negative.
  if (nonNegative) min = Math.max(0, min);
  const span = max - min;
  const step0 = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const norm = step0 / mag;
  let step = (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag;
  if (integer) step = Math.max(1, Math.round(step));
  const start = Math.floor(min / step) * step;
  const out: number[] = [];
  for (let v = start; v <= max + step * 0.5 && out.length < 12; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

function shortDate(t: number, withYear: boolean) {
  return new Date(t).toLocaleDateString(undefined, withYear ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' });
}

function useWidth(): [number, (e: LayoutChangeEvent) => void] {
  const [w, setW] = useState(0);
  return [w, (e) => setW(Math.round(e.nativeEvent.layout.width))];
}

function Legend({ series }: { series: { label: string; color: string; dashed?: boolean }[] }) {
  if (series.length < 2) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }} accessibilityRole="summary">
      {series.map((x) => (
        <View key={x.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Svg width={22} height={10}>
            <Line x1={1} y1={5} x2={21} y2={5} stroke={x.color} strokeWidth={2.5} strokeDasharray={x.dashed ? '4 3' : undefined} strokeLinecap="round" />
          </Svg>
          <T kind="small">{x.label}</T>
        </View>
      ))}
    </View>
  );
}

function pointerX(e: GestureResponderEvent): number {
  return e.nativeEvent.locationX;
}

export function LineChart({
  series,
  height = 200,
  format,
  summary,
  tableValueLabel,
}: {
  series: LineSeries[];
  height?: number;
  format: (v: number) => string;
  /** Text alternative for screen readers. */
  summary: string;
  tableValueLabel?: string;
}) {
  const th = useTheme();
  const [width, onLayout] = useWidth();
  const [hoverT, setHoverT] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  const all = series.flatMap((x) => [...x.points.map((p) => p.value), ...(x.band ?? []).flatMap((b) => [b.low, b.high])]);
  const ts = series.flatMap((x) => x.points.map((p) => p.t));
  // Cheap to compute (tens of points), so no memoisation.
  const geom = (() => {
    if (!ts.length || width <= 0) return null;
    const tMin = Math.min(...ts);
    const tMax = Math.max(...ts);
    const ticks = niceTicks(Math.min(...all), Math.max(...all));
    const yMin = ticks[0];
    const yMax = ticks[ticks.length - 1];
    const plotW = width - PAD.left - PAD.right;
    const plotH = height - PAD.top - PAD.bottom;
    const x = (t: number) => PAD.left + (tMax === tMin ? plotW / 2 : ((t - tMin) / (tMax - tMin)) * plotW);
    const y = (v: number) => PAD.top + plotH - ((v - yMin) / (yMax - yMin || 1)) * plotH;
    return { tMin, tMax, ticks, x, y, plotW, plotH };
  })();

  const uniqueTs = [...new Set(ts)].sort((a, b) => a - b);
  const nearestT = (px: number) => {
    if (!geom || !uniqueTs.length) return null;
    let best = uniqueTs[0];
    for (const t of uniqueTs) if (Math.abs(geom.x(t) - px) < Math.abs(geom.x(best) - px)) best = t;
    return best;
  };

  const withYear = geom ? geom.tMax - geom.tMin > 300 * 86400000 : false;
  const readout =
    hoverT !== null
      ? series
          .map((x) => ({ x, p: x.points.find((p) => p.t === hoverT) }))
          .filter((r) => r.p)
          .map((r) => `${r.x.label}: ${format(r.p!.value)}`)
      : [];

  return (
    <View style={{ gap: 8 }}>
      <Legend series={series} />
      <View
        onLayout={onLayout}
        style={{ height }}
        accessible
        accessibilityLabel={summary}
        accessibilityRole="image"
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => setHoverT(nearestT(pointerX(e)))}
        onResponderMove={(e) => setHoverT(nearestT(pointerX(e)))}
        // Mouse hover on web.
        {...({ onPointerMove: (e: { nativeEvent: { offsetX?: number; locationX?: number } }) => setHoverT(nearestT(e.nativeEvent.offsetX ?? e.nativeEvent.locationX ?? 0)), onPointerLeave: () => setHoverT(null) } as object)}
      >
        {geom ? (
          <Svg width={width} height={height}>
            {geom.ticks.map((v) => (
              <G key={v}>
                <Line x1={PAD.left} x2={width - PAD.right} y1={geom.y(v)} y2={geom.y(v)} stroke={th.grid} strokeWidth={1} />
                <SvgText fontFamily={FONT} x={PAD.left - 6} y={geom.y(v) + 4} fontSize={11} fill={th.muted} textAnchor="end">
                  {format(v).replace(/ (kg|lb|min)$/, '')}
                </SvgText>
              </G>
            ))}
            {[geom.tMin, geom.tMax].filter((t, i, a) => a.indexOf(t) === i).map((t, i) => (
              <SvgText fontFamily={FONT} key={t} x={geom.x(t)} y={height - 8} fontSize={11} fill={th.muted} textAnchor={i === 0 ? 'start' : 'end'}>
                {shortDate(t, withYear)}
              </SvgText>
            ))}
            {series.map((x) =>
              x.band && x.band.length > 1 ? (
                <Path
                  key={x.key + '-band'}
                  d={
                    x.band.map((b, i) => `${i ? 'L' : 'M'}${geom.x(b.t)},${geom.y(b.high)}`).join(' ') +
                    ' ' +
                    [...x.band].reverse().map((b) => `L${geom.x(b.t)},${geom.y(b.low)}`).join(' ') +
                    ' Z'
                  }
                  fill={x.color}
                  opacity={0.14}
                />
              ) : null,
            )}
            {series.map((x) =>
              x.points.length > 1 ? (
                <Path
                  key={x.key}
                  d={x.points.map((p, i) => `${i ? 'L' : 'M'}${geom.x(p.t)},${geom.y(p.value)}`).join(' ')}
                  stroke={x.color}
                  strokeWidth={2}
                  fill="none"
                  strokeDasharray={x.dashed ? '6 4' : undefined}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ) : null,
            )}
            {series.map((x) =>
              !x.dashed
                ? x.points.map((p) => (
                    <Circle key={x.key + p.t} cx={geom.x(p.t)} cy={geom.y(p.value)} r={x.points.length > 60 ? 2 : 4} fill={x.color} stroke={th.card} strokeWidth={2} />
                  ))
                : null,
            )}
            {hoverT !== null ? (
              <Line x1={geom.x(hoverT)} x2={geom.x(hoverT)} y1={PAD.top} y2={PAD.top + geom.plotH} stroke={th.muted} strokeWidth={1} />
            ) : null}
          </Svg>
        ) : null}
      </View>
      <T kind="small" accessibilityLiveRegion="polite" style={{ minHeight: 18 }}>
        {hoverT !== null ? `${shortDate(hoverT, true)} · ${readout.join(' · ')}` : ' '}
      </T>
      <Button
        compact
        variant="ghost"
        title={showTable ? s.common.hideTable : s.common.showTable}
        onPress={() => setShowTable(!showTable)}
        style={{ alignSelf: 'flex-start' }}
      />
      {showTable ? <DataTable series={series} format={format} valueLabel={tableValueLabel} /> : null}
    </View>
  );
}

function DataTable({ series, format }: { series: LineSeries[]; format: (v: number) => string; valueLabel?: string }) {
  const th = useTheme();
  const times = [...new Set(series.flatMap((x) => x.points.map((p) => p.t)))].sort((a, b) => b - a);
  return (
    <View style={{ borderTopWidth: 1, borderColor: th.border }}>
      <View style={{ flexDirection: 'row', paddingVertical: 6 }}>
        <T kind="label" style={{ flex: 1.2 }}>
          {s.common.date}
        </T>
        {series.map((x) => (
          <T key={x.key} kind="label" style={{ flex: 1, textAlign: 'right' }}>
            {x.label}
          </T>
        ))}
      </View>
      {times.slice(0, 200).map((t) => (
        <View key={t} style={{ flexDirection: 'row', paddingVertical: 4, borderTopWidth: 1, borderColor: th.grid }}>
          <T kind="small" style={{ flex: 1.2 }}>
            {new Date(t).toLocaleDateString()}
          </T>
          {series.map((x) => {
            const p = x.points.find((q) => q.t === t);
            return (
              <T key={x.key} style={{ flex: 1, textAlign: 'right', fontSize: 14 }}>
                {p ? format(p.value) : '–'}
              </T>
            );
          })}
        </View>
      ))}
    </View>
  );
}

export function BarChart({
  buckets,
  height = 180,
  color,
  format,
  bucketLabel,
  summary,
  label,
}: {
  buckets: { start: number; value: number }[];
  height?: number;
  color: string;
  format: (v: number) => string;
  bucketLabel: (start: number) => string;
  summary: string;
  label: string;
}) {
  const th = useTheme();
  const [width, onLayout] = useWidth();
  const [sel, setSel] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const max = Math.max(1, ...buckets.map((b) => b.value));
  const ticks = niceTicks(0, max, 3, true);
  const top = ticks[ticks.length - 1];
  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = height - PAD.top - PAD.bottom;
  const slot = buckets.length ? plotW / buckets.length : 0;
  const barW = Math.max(2, Math.min(36, slot - 2));
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;
  const pick = (px: number) => {
    const i = Math.floor((px - PAD.left) / (slot || 1));
    setSel(i >= 0 && i < buckets.length ? i : null);
  };

  return (
    <View style={{ gap: 8 }}>
      <View
        onLayout={onLayout}
        style={{ height }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={summary}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => pick(pointerX(e))}
        onResponderMove={(e) => pick(pointerX(e))}
        {...({ onPointerMove: (e: { nativeEvent: { offsetX?: number; locationX?: number } }) => pick(e.nativeEvent.offsetX ?? e.nativeEvent.locationX ?? 0), onPointerLeave: () => setSel(null) } as object)}
      >
        {width > 0 ? (
          <Svg width={width} height={height}>
            {ticks.map((v) => (
              <G key={v}>
                <Line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke={th.grid} strokeWidth={1} />
                <SvgText fontFamily={FONT} x={PAD.left - 6} y={y(v) + 4} fontSize={11} fill={th.muted} textAnchor="end">
                  {String(v)}
                </SvgText>
              </G>
            ))}
            {buckets.map((b, i) => {
              const h = Math.max(0, y(0) - y(b.value));
              const x = PAD.left + i * slot + (slot - barW) / 2;
              if (h <= 0) return null;
              const r = Math.min(4, barW / 2, h);
              // Rounded top, square base anchored to the baseline.
              const d = `M${x},${y(0)} L${x},${y(b.value) + r} Q${x},${y(b.value)} ${x + r},${y(b.value)} L${x + barW - r},${y(b.value)} Q${x + barW},${y(b.value)} ${x + barW},${y(b.value) + r} L${x + barW},${y(0)} Z`;
              return <Path key={b.start} d={d} fill={color} opacity={sel === null || sel === i ? 1 : 0.45} />;
            })}
            {buckets.length > 0 ? (
              <>
                <SvgText fontFamily={FONT} x={PAD.left} y={height - 8} fontSize={11} fill={th.muted} textAnchor="start">
                  {bucketLabel(buckets[0].start)}
                </SvgText>
                <SvgText fontFamily={FONT} x={width - PAD.right} y={height - 8} fontSize={11} fill={th.muted} textAnchor="end">
                  {bucketLabel(buckets[buckets.length - 1].start)}
                </SvgText>
              </>
            ) : null}
            {sel !== null ? <Rect x={PAD.left + sel * slot} y={PAD.top} width={slot} height={plotH} fill={th.muted} opacity={0.08} /> : null}
          </Svg>
        ) : null}
      </View>
      <T kind="small" accessibilityLiveRegion="polite" style={{ minHeight: 18 }}>
        {sel !== null && buckets[sel] ? `${bucketLabel(buckets[sel].start)} · ${label}: ${format(buckets[sel].value)}` : ' '}
      </T>
      <Button compact variant="ghost" title={showTable ? s.common.hideTable : s.common.showTable} onPress={() => setShowTable(!showTable)} style={{ alignSelf: 'flex-start' }} />
      {showTable ? (
        <View style={{ borderTopWidth: 1, borderColor: th.border }}>
          {buckets
            .slice()
            .reverse()
            .map((b) => (
              <View key={b.start} style={{ flexDirection: 'row', paddingVertical: 4, borderTopWidth: 1, borderColor: th.grid }}>
                <T kind="small" style={{ flex: 1 }}>
                  {bucketLabel(b.start)}
                </T>
                <T style={{ fontSize: 14 }}>{format(b.value)}</T>
              </View>
            ))}
        </View>
      ) : null}
    </View>
  );
}
