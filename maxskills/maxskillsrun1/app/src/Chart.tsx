import React, { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { useTheme } from './theme';
import { Button, Txt } from './ui';
import { t } from './i18n';

export type Point = { t: number; value: number };
export type Series = { label: string; points: Point[]; color: string; dashed?: boolean };

const H = 180;
const PAD = { l: 44, r: 12, t: 12, b: 24 };
const fmtDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const fmtVal = (v: number) => (Math.round(v * 10) / 10).toString();

/**
 * Minimal line/bar chart. One y-axis, legend for >1 series, tap/drag to read values,
 * and a table toggle so no information is carried by the graphic alone (NFR-6).
 */
export function Chart({ series, bars, unit = '' }: { series: Series[]; bars?: boolean; unit?: string }) {
  const th = useTheme();
  const [w, setW] = useState(320);
  const [sel, setSel] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const all = series.flatMap((s) => s.points);
  if (!all.length) return <Txt muted>{t.stats.noData}</Txt>;

  const ts = all.map((p) => p.t);
  const vs = all.map((p) => p.value);
  const tMin = Math.min(...ts), tMax = Math.max(...ts);
  const vMax = Math.max(...vs);
  const vMin = bars ? 0 : Math.min(...vs);
  const span = vMax - vMin || Math.max(1, vMax * 0.1);
  // Bars count whole things, so use an even integer top for whole-number ticks; lines never dip below 0 for positive data.
  const lo = bars ? 0 : Math.max(vMin >= 0 ? 0 : -Infinity, vMin - span * 0.1);
  const hi = bars ? Math.max(2, 2 * Math.ceil(vMax / 2)) : vMax + span * 0.1;
  const plotW = w - PAD.l - PAD.r, plotH = H - PAD.t - PAD.b;
  const x = (tt: number) => PAD.l + (tMax === tMin ? plotW / 2 : ((tt - tMin) / (tMax - tMin)) * plotW);
  const y = (v: number) => PAD.t + plotH - ((v - lo) / (hi - lo || 1)) * plotH;
  const main = series[0].points;
  const barW = Math.max(3, Math.min(28, plotW / Math.max(main.length, 1) - 2));

  const pick = (lx: number) => {
    let best = 0;
    main.forEach((p, i) => { if (Math.abs(x(p.t) - lx) < Math.abs(x(main[best].t) - lx)) best = i; });
    setSel(best);
  };
  const summary = series
    .map((s) => `${s.label}: ${s.points.length} points` + (s.points.length ? `, latest ${fmtVal(s.points.at(-1)!.value)} ${unit}` : ''))
    .join('. ');

  return (
    <View>
      {series.length > 1 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 6 }}>
          {series.map((s) => (
            <View key={s.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Svg width={22} height={10}><Line x1={0} y1={5} x2={22} y2={5} stroke={s.color} strokeWidth={3} strokeDasharray={s.dashed ? '5,4' : undefined} /></Svg>
              <Txt style={{ fontSize: 14 }}>{s.label}</Txt>
            </View>
          ))}
        </View>
      )}
      <View
        onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="image"
        accessibilityLabel={summary}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => pick(e.nativeEvent.locationX)}
        onResponderMove={(e) => pick(e.nativeEvent.locationX)}
      >
        <Svg width={w} height={H} pointerEvents="none">
          {[lo, (lo + hi) / 2, hi].map((v) => (
            <React.Fragment key={v}>
              <Line x1={PAD.l} x2={w - PAD.r} y1={y(v)} y2={y(v)} stroke={th.border} strokeWidth={1} />
              <SvgText x={PAD.l - 6} y={y(v) + 4} fontSize={11} fill={th.muted} textAnchor="end">{fmtVal(v)}</SvgText>
            </React.Fragment>
          ))}
          <SvgText x={PAD.l} y={H - 6} fontSize={11} fill={th.muted}>{fmtDate(tMin)}</SvgText>
          <SvgText x={w - PAD.r} y={H - 6} fontSize={11} fill={th.muted} textAnchor="end">{fmtDate(tMax)}</SvgText>
          {series.map((s) =>
            bars ? (
              s.points.map((p) => (
                <Rect key={p.t} x={x(p.t) - barW / 2} y={y(p.value)} width={barW} height={Math.max(0, y(0) - y(p.value))} rx={Math.min(4, barW / 2)} fill={s.color} />
              ))
            ) : (
              <React.Fragment key={s.label}>
                <Path
                  d={s.points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t)},${y(p.value)}`).join(' ')}
                  stroke={s.color} strokeWidth={2} fill="none" strokeDasharray={s.dashed ? '6,5' : undefined}
                />
                {!s.dashed && s.points.length <= 40 && s.points.map((p) => <Circle key={p.t} cx={x(p.t)} cy={y(p.value)} r={4} fill={s.color} stroke={th.card} strokeWidth={2} />)}
              </React.Fragment>
            ),
          )}
          {sel !== null && main[sel] && <Line x1={x(main[sel].t)} x2={x(main[sel].t)} y1={PAD.t} y2={PAD.t + plotH} stroke={th.muted} strokeWidth={1} />}
        </Svg>
      </View>
      {sel !== null && main[sel] && (
        <Txt style={{ fontSize: 14 }}>
          {fmtDate(main[sel].t)}: {series.map((s) => { const p = s.points.find((q) => q.t === main[sel].t); return p ? `${s.label} ${fmtVal(p.value)} ${unit}` : null; }).filter(Boolean).join(' · ')}
        </Txt>
      )}
      <Button small variant="ghost" label={table ? t.stats.hideTable : t.stats.tableView} onPress={() => setTable(!table)} style={{ alignSelf: 'flex-start' }} />
      {table && series.map((s) => (
        <View key={s.label} style={{ marginBottom: 8 }}>
          <Txt style={{ fontWeight: '600' }}>{s.label}{s.dashed ? ` (${t.stats.estimate})` : ''}</Txt>
          {s.points.map((p) => <Txt key={p.t} style={{ fontSize: 14 }}>{new Date(p.t).toLocaleDateString()}: {fmtVal(p.value)} {unit}</Txt>)}
        </View>
      ))}
    </View>
  );
}
