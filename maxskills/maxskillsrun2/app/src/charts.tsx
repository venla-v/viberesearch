import React, { useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { useTheme } from './theme';
import { t } from './i18n';
import { Btn, Muted } from './ui';
import { Point } from './core/stats';

export interface Series { label: string; color: string; points: Point[]; dashed?: boolean }

export const shortDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const PAD = { l: 44, r: 12, t: 10, b: 24 };

/**
 * Minimal SVG chart: lines (one shared y-axis) or a single bar series.
 * Drag or tap to inspect a point; a table view and a text summary make it usable without seeing it (NFR-6).
 */
export function Chart({ series, type = 'line', title, formatY = v => `${+v.toFixed(1)}`, formatX = shortDate, height = 180 }: {
  series: Series[]; type?: 'line' | 'bar'; title: string; formatY?: (v: number) => string; formatX?: (x: number) => string; height?: number;
}) {
  const c = useTheme();
  const [width, setWidth] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const [table, setTable] = useState(false);

  const all = series.flatMap(s => s.points);
  if (!all.length || all.every(p => p.y === 0 && type === 'line')) return <Muted>{t.stats.noData}</Muted>;

  const xs = [...new Set(all.map(p => p.x))].sort((a, b) => a - b);
  let x0 = xs[0], x1 = xs[xs.length - 1];
  if (x0 === x1) { x0 -= 86400000; x1 += 86400000; }
  const ys = all.map(p => p.y);
  let y0 = type === 'bar' ? 0 : Math.min(...ys), y1 = Math.max(...ys);
  const pad = (y1 - y0) * 0.1 || 1;
  if (type === 'line') y0 = Math.max(0, y0 - pad);
  y1 += type === 'bar' ? 0 : pad;
  if (y1 === y0) y1 = y0 + 1;
  if (y1 - y0 > 5) { y0 = Math.floor(y0); y1 = Math.ceil(y1); if ((y1 - y0) % 2) y1++; } // whole-number ticks

  const pw = Math.max(1, width - PAD.l - PAD.r), ph = height - PAD.t - PAD.b;
  const barSlot = type === 'bar' ? pw / xs.length : 0;
  const sx = (x: number) => type === 'bar'
    ? PAD.l + barSlot * (xs.indexOf(x) + 0.5)
    : PAD.l + ((x - x0) / (x1 - x0)) * pw;
  const sy = (y: number) => PAD.t + ph - ((y - y0) / (y1 - y0)) * ph;
  const ticks = [y0, (y0 + y1) / 2, y1];

  const pick = (px: number) => {
    let best = 0;
    xs.forEach((x, i) => { if (Math.abs(sx(x) - px) < Math.abs(sx(xs[best]) - px)) best = i; });
    setSel(best);
  };
  const valuesAt = (x: number) => series
    .map(s => ({ s, p: s.points.find(p => p.x === x) }))
    .filter(v => v.p)
    .map(v => `${v.s.label}${v.s.dashed ? ` (${t.stats.projected})` : ''}: ${formatY(v.p!.y)}`)
    .join(' · ');
  const last = series[0]?.points[series[0].points.length - 1];
  const summary = `${title}. ${all.length} values. ${last ? `Latest ${formatX(last.x)}: ${formatY(last.y)}` : ''}`;

  return (
    <View style={{ gap: 6 }}>
      {series.length > 1 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {series.map(s => (
            <View key={s.label + s.dashed} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Svg width={20} height={8}><Line x1={0} y1={4} x2={20} y2={4} stroke={s.color} strokeWidth={2} strokeDasharray={s.dashed ? '4 3' : undefined} /></Svg>
              <Text style={{ color: c.text, fontSize: 14 }}>{s.label}{s.dashed ? ` (${t.stats.projected})` : ''}</Text>
            </View>
          ))}
        </View>
      )}
      <Text style={{ color: c.text, fontSize: 14, minHeight: 20 }} accessibilityLiveRegion="polite">
        {sel !== null && xs[sel] !== undefined ? `${formatX(xs[sel])} — ${valuesAt(xs[sel])}` : ' '}
      </Text>
      <View
        onLayout={e => setWidth(e.nativeEvent.layout.width)}
        accessible accessibilityLabel={summary}
        onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
        onResponderGrant={e => pick(e.nativeEvent.locationX)} onResponderMove={e => pick(e.nativeEvent.locationX)}
        style={{ height }}>
        {width > 0 && (
          <Svg width={width} height={height} pointerEvents="none">
            {ticks.map((v, i) => (
              <Line key={i} x1={PAD.l} x2={width - PAD.r} y1={sy(v)} y2={sy(v)} stroke={c.grid} strokeWidth={1} />
            ))}
            {sel !== null && xs[sel] !== undefined && <Line x1={sx(xs[sel])} x2={sx(xs[sel])} y1={PAD.t} y2={PAD.t + ph} stroke={c.muted} strokeWidth={1} />}
            {type === 'bar'
              ? series[0].points.map(p => {
                const w = Math.min(24, barSlot * 0.7), h = sy(0) - sy(p.y);
                return h > 0 ? <Rect key={p.x} x={sx(p.x) - w / 2} y={sy(p.y)} width={w} height={h} rx={Math.min(4, w / 2)} fill={series[0].color} /> : null;
              })
              : series.map(s => (
                <React.Fragment key={s.label + s.dashed}>
                  <Path d={s.points.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x)},${sy(p.y)}`).join(' ')}
                    stroke={s.color} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? '6 4' : undefined} />
                  {!s.dashed && s.points.length <= 60 && s.points.map(p => (
                    <Circle key={p.x} cx={sx(p.x)} cy={sy(p.y)} r={4} fill={s.color} stroke={c.card} strokeWidth={2} />
                  ))}
                </React.Fragment>
              ))}
          </Svg>
        )}
        {width > 0 && ticks.map((v, i) => (
          <Text key={i} style={{ position: 'absolute', left: 0, width: PAD.l - 6, top: sy(v) - 9, textAlign: 'right', color: c.muted, fontSize: 12 }}>{formatY(v)}</Text>
        ))}
        {width > 0 && (
          <View style={{ position: 'absolute', left: PAD.l, right: PAD.r, bottom: 0, flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: c.muted, fontSize: 12 }}>{formatX(xs[0])}</Text>
            {xs.length > 1 && <Text style={{ color: c.muted, fontSize: 12 }}>{formatX(xs[xs.length - 1])}</Text>}
          </View>
        )}
      </View>
      <Btn small kind="plain" label={table ? t.common.hideTable : t.common.showTable} onPress={() => setTable(!table)} style={{ alignSelf: 'flex-start' }} />
      {table && xs.map(x => (
        <Text key={x} style={{ color: c.text, fontSize: 14 }}>{formatX(x)} — {valuesAt(x)}</Text>
      ))}
    </View>
  );
}
