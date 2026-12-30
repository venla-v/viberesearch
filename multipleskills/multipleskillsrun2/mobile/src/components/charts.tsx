import { useMemo, useState, type ReactNode } from 'react';
import { Platform, Pressable, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import type { Point } from '@/core/stats';
import { formatDate, t } from '@/i18n';
import { space, useTheme } from '@/theme';
import { Row, Text } from './ui';

const FONT = Platform.OS === 'web' ? 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif' : undefined;
const PAD = { top: 12, right: 16, bottom: 26, left: 44 };

function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) {
    const d = Math.abs(min) * 0.1 || 1;
    min -= d;
    max += d;
  }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 0.5; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return ticks;
}

const shortDate = (ts: number) => formatDate(ts, { day: 'numeric', month: 'short' });

export interface Series {
  key: string;
  label: string;
  color: string;
  points: Point[];
  dashed?: boolean;
  /** Hide from the legend and tooltip (e.g. the fitted trend line). */
  quiet?: boolean;
}

/** Wraps a chart with a title, a summary line, and a chart/table switch (NFR-6). */
export function ChartCard({
  title, summary, children, table, testID, right,
}: { title: string; summary?: ReactNode; children: ReactNode; table: { columns: string[]; rows: (string | number)[][] }; testID?: string; right?: ReactNode }) {
  const { c } = useTheme();
  const [asTable, setAsTable] = useState(false);
  return (
    <View testID={testID} style={{ backgroundColor: c.surface, borderRadius: 16, padding: space.lg, gap: space.md, borderColor: c.border, borderWidth: 0.5 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text variant="heading" style={{ flex: 1 }}>{title}</Text>
        {right}
      </Row>
      {summary ? (typeof summary === 'string' ? <Text variant="muted">{summary}</Text> : summary) : null}
      {asTable ? <DataTable {...table} /> : children}
      <Pressable role="button" onPress={() => setAsTable((v) => !v)} style={{ minHeight: 44, justifyContent: 'center' }} accessibilityLabel={`${asTable ? t('common.showChart') : t('common.showTable')}: ${title}`}>
        <Text variant="label" style={{ color: c.text, textDecorationLine: 'underline' }}>{asTable ? t('common.showChart') : t('common.showTable')}</Text>
      </Pressable>
    </View>
  );
}

export function DataTable({ columns, rows }: { columns: string[]; rows: (string | number)[][] }) {
  const { c } = useTheme();
  if (!rows.length) return <Text variant="muted">{t('progress.noData')}</Text>;
  return (
    <View role="table" style={{ borderColor: c.border, borderWidth: 0.5, borderRadius: 8 }}>
      <View role="row" style={{ flexDirection: 'row', backgroundColor: c.surface2 }}>
        {columns.map((col) => (
          <Text key={col} role="columnheader" variant="label" style={{ flex: 1, padding: 8, fontSize: 13 }}>{col}</Text>
        ))}
      </View>
      {rows.map((r, i) => (
        <View role="row" key={i} style={{ flexDirection: 'row', borderTopColor: c.border, borderTopWidth: 0.5 }}>
          {r.map((cell, j) => (
            <Text key={j} role="cell" style={{ flex: 1, padding: 8, fontSize: 14, fontVariant: ['tabular-nums'] }}>{String(cell)}</Text>
          ))}
        </View>
      ))}
    </View>
  );
}

function Legend({ series }: { series: Series[] }) {
  const { c } = useTheme();
  const shown = series.filter((s) => !s.quiet);
  if (shown.length < 2) return null;
  return (
    <Row style={{ flexWrap: 'wrap', gap: space.lg }}>
      {shown.map((s) => (
        <Row key={s.key} style={{ gap: 6 }}>
          <Svg width={22} height={10} aria-hidden>
            <Line x1={1} y1={5} x2={21} y2={5} stroke={s.color} strokeWidth={2.5} strokeDasharray={s.dashed ? '5 3' : undefined} strokeLinecap="round" />
          </Svg>
          <Text variant="small" style={{ color: c.text }}>{s.label}</Text>
        </Row>
      ))}
    </Row>
  );
}

function useWidth(): [number, (e: LayoutChangeEvent) => void] {
  const [w, setW] = useState(0);
  return [w, (e) => setW(Math.round(e.nativeEvent.layout.width))];
}

/**
 * Line chart over time. Lines are 2px with ≥8px markers; `estimateFrom` shades the area to the
 * right and labels it "Estimate" (FR-29), so a projection is never read as real data.
 */
export function TimeChart({
  series, format, height = 200, estimateFrom, accessibilityLabel, xDomain,
}: { series: Series[]; format: (v: number) => string; height?: number; estimateFrom?: number; accessibilityLabel: string; xDomain?: [number, number] }) {
  const { c } = useTheme();
  const [width, onLayout] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const all = series.flatMap((s) => s.points);

  const geo = useMemo(() => {
    if (!all.length || !width) return null;
    const ts = all.map((p) => p.t);
    const vs = all.map((p) => p.value);
    const t0 = xDomain?.[0] ?? Math.min(...ts);
    const t1 = Math.max(xDomain?.[1] ?? -Infinity, ...ts);
    const ticks = niceTicks(Math.min(...vs), Math.max(...vs));
    const y0 = ticks[0];
    const y1 = ticks[ticks.length - 1];
    const iw = width - PAD.left - PAD.right;
    const ih = height - PAD.top - PAD.bottom;
    const x = (t: number) => PAD.left + (t1 === t0 ? iw / 2 : ((t - t0) / (t1 - t0)) * iw);
    const y = (v: number) => PAD.top + ih - ((v - y0) / (y1 - y0 || 1)) * ih;
    return { t0, t1, ticks, x, y, iw, ih };
  }, [all, width, height, xDomain]);

  const times = useMemo(() => [...new Set(series.filter((s) => !s.quiet).flatMap((s) => s.points.map((p) => p.t)))].sort((a, b) => a - b), [series]);

  function pick(px: number) {
    if (!geo || !times.length) return;
    let best = times[0];
    for (const tt of times) if (Math.abs(geo.x(tt) - px) < Math.abs(geo.x(best) - px)) best = tt;
    setHover(best);
  }

  const hovered = hover == null ? [] : series.filter((s) => !s.quiet).map((s) => ({ s, p: s.points.find((p) => p.t === hover) })).filter((h) => h.p);

  return (
    <View style={{ gap: space.sm }}>
      <Legend series={series} />
      <View
        onLayout={onLayout}
        style={{ height }}
        accessible
        role="img"
        accessibilityLabel={accessibilityLabel}
        onPointerMove={(e) => pick(e.nativeEvent.offsetX)}
        onPointerDown={(e) => pick(e.nativeEvent.offsetX)}
        onPointerLeave={() => setHover(null)}
      >
        {geo ? (
          <Svg width={width} height={height}>
            {estimateFrom != null && estimateFrom < geo.t1 ? (
              <G>
                <Rect x={geo.x(estimateFrom)} y={PAD.top} width={PAD.left + geo.iw - geo.x(estimateFrom)} height={geo.ih} fill={c.surface2} />
                <SvgText fontFamily={FONT} x={geo.x(estimateFrom) + 6} y={PAD.top + 14} fill={c.textMuted} fontSize={12} fontWeight="700">{t('progress.estimate').toUpperCase()}</SvgText>
              </G>
            ) : null}
            {geo.ticks.map((v) => (
              <G key={v}>
                <Line x1={PAD.left} x2={PAD.left + geo.iw} y1={geo.y(v)} y2={geo.y(v)} stroke={c.grid} strokeWidth={1} />
                <SvgText fontFamily={FONT} x={PAD.left - 6} y={geo.y(v) + 4} fill={c.textMuted} fontSize={11} textAnchor="end">{format(v)}</SvgText>
              </G>
            ))}
            {[geo.t0, geo.t1].filter((v, i, a) => a.indexOf(v) === i).map((tt, i) => (
              <SvgText fontFamily={FONT} key={tt} x={geo.x(tt)} y={height - 8} fill={c.textMuted} fontSize={11} textAnchor={i === 0 ? 'start' : 'end'}>{shortDate(tt)}</SvgText>
            ))}
            {series.map((s) => {
              if (!s.points.length) return null;
              const d = s.points.map((p, i) => `${i ? 'L' : 'M'}${geo.x(p.t).toFixed(1)},${geo.y(p.value).toFixed(1)}`).join(' ');
              return (
                <G key={s.key}>
                  <Path d={d} stroke={s.color} strokeWidth={s.quiet ? 1.5 : 2} fill="none" strokeDasharray={s.dashed ? '6 4' : undefined} strokeLinejoin="round" strokeLinecap="round" opacity={s.quiet ? 0.6 : 1} />
                  {!s.dashed && !s.quiet && s.points.length <= 60
                    ? s.points.map((p) => <Circle key={p.t} cx={geo.x(p.t)} cy={geo.y(p.value)} r={4} fill={s.color} stroke={c.surface} strokeWidth={2} />)
                    : null}
                </G>
              );
            })}
            {hover != null ? <Line x1={geo.x(hover)} x2={geo.x(hover)} y1={PAD.top} y2={PAD.top + geo.ih} stroke={c.textMuted} strokeWidth={1} /> : null}
          </Svg>
        ) : null}
      </View>
      <View style={{ minHeight: 20 }} aria-live="polite">
        {hovered.length ? (
          <Text variant="small" style={{ color: c.text }}>
            {shortDate(hover!)} · {hovered.map((h) => `${h.s.label} ${format(h.p!.value)}`).join(' · ')}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** Bars per time bucket. 4px rounded tops anchored to the baseline, 2px gaps between bars. */
export function BarChart({
  buckets, format, label, height = 170, accessibilityLabel, color,
}: { buckets: { start: number; value: number }[]; format: (v: number) => string; label: (start: number) => string; height?: number; accessibilityLabel: string; color?: string }) {
  const { c } = useTheme();
  const [width, onLayout] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const fill = color ?? c.series1;
  const max = Math.max(1, ...buckets.map((b) => b.value));
  const ticks = niceTicks(0, max, 3).filter((v) => v >= 0);
  const top = ticks[ticks.length - 1] || 1;
  const iw = Math.max(0, width - PAD.left - PAD.right);
  const ih = height - PAD.top - PAD.bottom;
  const slot = buckets.length ? iw / buckets.length : 0;
  const bw = Math.max(2, Math.min(36, slot - 2));
  const y = (v: number) => PAD.top + ih - (v / top) * ih;
  const pick = (px: number) => {
    const i = Math.floor((px - PAD.left) / (slot || 1));
    setHover(i >= 0 && i < buckets.length ? i : null);
  };
  const labelEvery = Math.max(1, Math.ceil(buckets.length / 6));

  return (
    <View style={{ gap: space.sm }}>
      <View
        onLayout={onLayout}
        style={{ height }}
        accessible
        role="img"
        accessibilityLabel={accessibilityLabel}
        onPointerMove={(e) => pick(e.nativeEvent.offsetX)}
        onPointerDown={(e) => pick(e.nativeEvent.offsetX)}
        onPointerLeave={() => setHover(null)}
      >
        {width ? (
          <Svg width={width} height={height}>
            {ticks.map((v) => (
              <G key={v}>
                <Line x1={PAD.left} x2={PAD.left + iw} y1={y(v)} y2={y(v)} stroke={c.grid} strokeWidth={1} />
                <SvgText fontFamily={FONT} x={PAD.left - 6} y={y(v) + 4} fill={c.textMuted} fontSize={11} textAnchor="end">{format(v)}</SvgText>
              </G>
            ))}
            {buckets.map((b, i) => {
              const x = PAD.left + i * slot + (slot - bw) / 2;
              const h = Math.max(0, PAD.top + ih - y(b.value));
              const r = Math.min(4, bw / 2, h);
              const yy = PAD.top + ih - h;
              // Path with rounded top corners only, flat on the baseline.
              const d = h > 0
                ? `M${x},${PAD.top + ih} L${x},${yy + r} Q${x},${yy} ${x + r},${yy} L${x + bw - r},${yy} Q${x + bw},${yy} ${x + bw},${yy + r} L${x + bw},${PAD.top + ih} Z`
                : '';
              return (
                <G key={b.start}>
                  {hover === i ? <Rect x={PAD.left + i * slot} y={PAD.top} width={slot} height={ih} fill={c.surface2} /> : null}
                  {d ? <Path d={d} fill={fill} /> : null}
                  {i % labelEvery === 0 ? (
                    <SvgText fontFamily={FONT} x={x + bw / 2} y={height - 8} fill={c.textMuted} fontSize={11} textAnchor="middle">{label(b.start)}</SvgText>
                  ) : null}
                </G>
              );
            })}
          </Svg>
        ) : null}
      </View>
      <View style={{ minHeight: 20 }} aria-live="polite">
        {hover != null && buckets[hover] ? (
          <Text variant="small" style={{ color: c.text }}>{label(buckets[hover].start)} · {format(buckets[hover].value)}</Text>
        ) : null}
      </View>
    </View>
  );
}
