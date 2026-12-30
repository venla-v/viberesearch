// Minimal SVG charts: line (with optional dashed estimate series) and bar. Tap/hover reads a value; a table view is one tap away.
import { useState, type ReactNode } from 'react';
import { Platform, View, type LayoutChangeEvent, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { formatShortDate, t } from '@/i18n';
import type { Point } from '@/lib/predict';
import { Button, T } from './components';
import { useColors } from './theme';

export interface Series {
  label: string;
  points: Point[];
  dashed?: boolean; // dashed = estimate, so identity is not carried by colour alone
}

const FONT = Platform.OS === 'web' ? 'system-ui, sans-serif' : undefined;
const PAD = { l: 44, r: 12, t: 12, b: 24 };

function niceRange(values: number[]): [number, number] {
  let lo = Math.min(...values), hi = Math.max(...values);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.1;
  return [Math.max(0, lo - pad), hi + pad];
}

function Frame({ title, children, readout, table, height }: {
  title: string; children: (w: number) => ReactNode; readout: string; table: string[][]; height: number;
}) {
  const [w, setW] = useState(0);
  const [showTable, setShowTable] = useState(false);
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <T v="small" accessibilityLiveRegion="polite">{readout || ' '}</T>
      <View onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} style={{ height }}
        accessible accessibilityRole="image" accessibilityLabel={title}>
        {w > 0 && children(w)}
      </View>
      <Button v="ghost" label={showTable ? t('chart.hideTable') : t('chart.showTable')} onPress={() => setShowTable(!showTable)} />
      {showTable && (
        <View style={{ borderTopWidth: 1, borderColor: c.border }}>
          {table.map((r, i) => (
            <View key={i} style={{ flexDirection: 'row', paddingVertical: 4, borderBottomWidth: 1, borderColor: c.border }}>
              {r.map((cell, j) => <T key={j} v={i === 0 ? 'label' : 'small'} style={{ flex: 1 }}>{cell}</T>)}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const pointerX = (e: GestureResponderEvent) => {
  const n = e.nativeEvent as unknown as { offsetX?: number; locationX: number };
  return n.offsetX ?? n.locationX;
};

export function LineChart({ series, format, title, height = 200 }: {
  series: Series[]; format: (v: number) => string; title: string; height?: number;
}) {
  const c = useColors();
  const [sel, setSel] = useState<number | null>(null);
  const all = series.flatMap((s) => s.points);
  if (!all.length) return <T v="muted">{t('stats.noData')}</T>;
  const ts = all.map((p) => p.t);
  const t0 = Math.min(...ts), t1 = Math.max(...ts) === t0 ? t0 + 1 : Math.max(...ts);
  const [y0, y1] = niceRange(all.map((p) => p.v));
  const solid = series.filter((s) => !s.dashed);
  const times = [...new Set(solid.flatMap((s) => s.points.map((p) => p.t)))].sort((a, b) => a - b);
  const selT = sel == null ? null : times[sel];
  const readout = selT == null ? '' : `${formatShortDate(selT)}: ` + solid
    .map((s) => { const p = s.points.find((q) => q.t === selT); return p ? `${s.label} ${format(p.v)}` : null; })
    .filter(Boolean).join(' · ');
  const table = [[t('chart.date'), ...series.map((s) => s.label)],
    ...[...new Set(series.flatMap((s) => s.points.map((p) => p.t)))].sort((a, b) => a - b).map((tt) => [
      formatShortDate(tt), ...series.map((s) => { const p = s.points.find((q) => q.t === tt); return p ? format(p.v) : ''; }),
    ])];

  return (
    <View style={{ gap: 6 }}>
      {series.length > 1 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
          {series.map((s, i) => (
            <View key={s.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Svg width={22} height={8}><Line x1={0} y1={4} x2={22} y2={4} stroke={c.series[i % 2]} strokeWidth={2} strokeDasharray={s.dashed ? '5 3' : undefined} /></Svg>
              <T v="small">{s.label}</T>
            </View>
          ))}
        </View>
      )}
      <Frame title={`${title}. ${t('stats.chartSummary', { title, count: all.length, min: format(Math.min(...all.map((p) => p.v))), max: format(Math.max(...all.map((p) => p.v))) })}`}
        readout={readout} table={table} height={height}>
        {(w) => {
          const x = (tt: number) => PAD.l + ((tt - t0) / (t1 - t0)) * (w - PAD.l - PAD.r);
          const y = (v: number) => PAD.t + (1 - (v - y0) / (y1 - y0)) * (height - PAD.t - PAD.b);
          const pick = (e: GestureResponderEvent) => {
            const px = pointerX(e);
            let best = 0;
            times.forEach((tt, i) => { if (Math.abs(x(tt) - px) < Math.abs(x(times[best]) - px)) best = i; });
            setSel(times.length ? best : null);
          };
          return (
            <View onStartShouldSetResponder={() => true} onResponderGrant={pick} onResponderMove={pick}
              // @ts-expect-error web-only pointer hover
              onPointerMove={pick}>
              <Svg width={w} height={height}>
                {[y0, (y0 + y1) / 2, y1].map((v) => (
                  <G key={v}>
                    <Line x1={PAD.l} x2={w - PAD.r} y1={y(v)} y2={y(v)} stroke={c.border} strokeWidth={1} />
                    <SvgText x={PAD.l - 6} y={y(v) + 4} fontSize={11} fontFamily={FONT} fill={c.muted} textAnchor="end">{format(v)}</SvgText>
                  </G>
                ))}
                <SvgText x={PAD.l} y={height - 6} fontSize={11} fontFamily={FONT} fill={c.muted}>{formatShortDate(t0)}</SvgText>
                <SvgText x={w - PAD.r} y={height - 6} fontSize={11} fontFamily={FONT} fill={c.muted} textAnchor="end">{formatShortDate(t1)}</SvgText>
                {selT != null && <Line x1={x(selT)} x2={x(selT)} y1={PAD.t} y2={height - PAD.b} stroke={c.muted} strokeWidth={1} />}
                {series.map((s, i) => {
                  const pts = [...s.points].sort((a, b) => a.t - b.t);
                  const d = pts.map((p, j) => `${j ? 'L' : 'M'}${x(p.t)},${y(p.v)}`).join(' ');
                  const color = c.series[i % 2];
                  return (
                    <G key={s.label}>
                      <Path d={d} stroke={color} strokeWidth={2} fill="none" strokeDasharray={s.dashed ? '6 4' : undefined} strokeLinejoin="round" />
                      {!s.dashed && pts.length <= 60 && pts.map((p) => (
                        <Circle key={p.t} cx={x(p.t)} cy={y(p.v)} r={p.t === selT ? 5 : 4} fill={color} stroke={c.card} strokeWidth={2} />
                      ))}
                    </G>
                  );
                })}
              </Svg>
            </View>
          );
        }}
      </Frame>
    </View>
  );
}

export function BarChart({ data, title, formatX, height = 160 }: {
  data: { t: number; v: number }[]; title: string; formatX: (t: number) => string; height?: number;
}) {
  const c = useColors();
  const [sel, setSel] = useState<number | null>(null);
  if (!data.length) return <T v="muted">{t('stats.noData')}</T>;
  const max = Math.max(1, ...data.map((d) => d.v));
  const readout = sel == null ? '' : `${formatX(data[sel].t)}: ${data[sel].v}`;
  const table = [[t('chart.period'), title], ...data.map((d) => [formatX(d.t), String(d.v)])];
  return (
    <Frame title={`${title}. ${t('stats.chartSummary', { title, count: data.length, min: Math.min(...data.map((d) => d.v)), max })}`}
      readout={readout} table={table} height={height}>
      {(w) => {
        const slot = (w - PAD.l - PAD.r) / data.length;
        const bw = Math.max(2, slot - 2); // 2px gap between bars
        const y = (v: number) => PAD.t + (1 - v / max) * (height - PAD.t - PAD.b);
        const pick = (e: GestureResponderEvent) => {
          const i = Math.floor((pointerX(e) - PAD.l) / slot);
          setSel(i >= 0 && i < data.length ? i : null);
        };
        return (
          <View onStartShouldSetResponder={() => true} onResponderGrant={pick} onResponderMove={pick}
            // @ts-expect-error web-only pointer hover
            onPointerMove={pick}>
            <Svg width={w} height={height}>
              {[0, max].map((v) => (
                <G key={v}>
                  <Line x1={PAD.l} x2={w - PAD.r} y1={y(v)} y2={y(v)} stroke={c.border} strokeWidth={1} />
                  <SvgText x={PAD.l - 6} y={y(v) + 4} fontSize={11} fontFamily={FONT} fill={c.muted} textAnchor="end">{v}</SvgText>
                </G>
              ))}
              {data.map((d, i) => d.v > 0 && (
                <Rect key={d.t} x={PAD.l + i * slot + 1} y={y(d.v)} width={bw} height={Math.max(0, y(0) - y(d.v))}
                  rx={Math.min(4, bw / 2)} fill={c.series[0]} opacity={sel == null || sel === i ? 1 : 0.55} />
              ))}
              <SvgText x={PAD.l} y={height - 6} fontSize={11} fontFamily={FONT} fill={c.muted}>{formatX(data[0].t)}</SvgText>
              <SvgText x={w - PAD.r} y={height - 6} fontSize={11} fontFamily={FONT} fill={c.muted} textAnchor="end">{formatX(data[data.length - 1].t)}</SvgText>
            </Svg>
          </View>
        );
      }}
    </Frame>
  );
}
