import React, { useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import type { Point } from './logic/types';
import { useTheme } from './theme';

export interface Series { label: string; points: Point[]; color: string; dashed?: boolean; dots?: boolean }

const shortDate = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const fmt = (v: number) => (Math.abs(v) >= 100 ? Math.round(v).toString() : (Math.round(v * 10) / 10).toString());
const PAD = { l: 44, r: 12, t: 10, b: 26 };

/** Line or bar chart. Series are told apart by line style and a text legend, not only by colour. */
export function Chart({ series, title, unit = '', bars, height = 180 }: { series: Series[]; title: string; unit?: string; bars?: boolean; height?: number }) {
  const th = useTheme();
  const [w, setW] = useState(0);
  const all = series.flatMap((s) => s.points);
  if (!all.length) return <Text style={{ color: th.muted }}>No data for this period yet.</Text>;

  const ts = all.map((p) => p.t), vs = all.map((p) => p.value);
  let t0 = Math.min(...ts), t1 = Math.max(...ts);
  if (t0 === t1) { t0 -= 86400000; t1 += 86400000; }
  let v0 = bars ? 0 : Math.min(...vs), v1 = Math.max(...vs);
  if (v0 === v1) { v0 = Math.max(0, v0 - 1); v1 += 1; }
  const iw = Math.max(1, w - PAD.l - PAD.r), ih = height - PAD.t - PAD.b;
  const x = (t: number) => PAD.l + ((t - t0) / (t1 - t0)) * iw;
  const y = (v: number) => PAD.t + ih - ((v - v0) / (v1 - v0)) * ih;

  const main = series[0].points;
  const summary = `${title}. ${series.map((s) => `${s.label}: ${s.points.length} points, latest ${fmt(s.points[s.points.length - 1]?.value ?? 0)} ${unit}`).join('. ')}. Range ${fmt(v0)} to ${fmt(v1)} ${unit}, ${shortDate(t0)} to ${shortDate(t1)}.`;
  const barW = Math.max(4, Math.min(28, iw / Math.max(1, main.length) - 4));

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={summary} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <Text style={{ color: th.muted, fontSize: 13, marginBottom: 2 }}>{title}</Text>
      {w > 0 && (
        <Svg width={w} height={height}>
          {[v0, (v0 + v1) / 2, v1].map((v, i) => (
            <React.Fragment key={i}>
              <Line x1={PAD.l} x2={w - PAD.r} y1={y(v)} y2={y(v)} stroke={th.border} strokeWidth={1} />
              <SvgText x={PAD.l - 6} y={y(v) + 4} fontSize={11} fill={th.muted} textAnchor="end">{fmt(v)}</SvgText>
            </React.Fragment>
          ))}
          <SvgText x={PAD.l} y={height - 6} fontSize={11} fill={th.muted}>{shortDate(t0)}</SvgText>
          <SvgText x={w - PAD.r} y={height - 6} fontSize={11} fill={th.muted} textAnchor="end">{shortDate(t1)}</SvgText>
          {bars
            ? main.map((p, i) => <Rect key={i} x={x(p.t) - barW / 2} y={y(p.value)} width={barW} height={Math.max(1, y(v0) - y(p.value))} fill={series[0].color} rx={3} />)
            : series.map((s, si) => (
              <React.Fragment key={si}>
                <Polyline points={s.points.map((p) => `${x(p.t)},${y(p.value)}`).join(' ')} fill="none" stroke={s.color}
                  strokeWidth={2.5} strokeDasharray={s.dashed ? '6 5' : undefined} />
                {s.dots !== false && !s.dashed && s.points.map((p, i) => <Circle key={i} cx={x(p.t)} cy={y(p.value)} r={3.5} fill={s.color} />)}
              </React.Fragment>
            ))}
        </Svg>
      )}
      {series.length > 1 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 4 }}>
          {series.map((s) => (
            <Text key={s.label} style={{ color: th.text, fontSize: 13 }}>
              <Text style={{ color: s.color, fontWeight: '900' }}>{s.dashed ? '- - -' : '———'}</Text> {s.label}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}
