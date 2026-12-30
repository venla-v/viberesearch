import { useState } from 'react';
import { Pressable, Text, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { Spacing, useTheme } from '@/constants/theme';
import { t } from '@/i18n';
import { Button, Row, T } from '@/ui';

export type Series = { label: string; color: string; points: { t: number; v: number }[]; dashed?: boolean };

const PAD = { l: 46, r: 12, t: 12, b: 26 };
const fmtDate = (ms: number) => new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short' });

function niceTicks(min: number, max: number, count = 4) {
  if (max === min) max = min + 1;
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const lo = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let v = lo; ticks.length < 2 || ticks[ticks.length - 1] < max; v += step) ticks.push(Math.round(v * 100) / 100);
  return ticks;
}

// Line or bar chart on one y-axis. Tap to read the nearest value; "Show table" lists every value.
export function Chart({ series, kind = 'line', height = 200, format = (v: number) => String(Math.round(v * 10) / 10), title, zeroBased = kind === 'bar', dateLabel = fmtDate }: {
  series: Series[]; kind?: 'line' | 'bar'; height?: number; format?: (v: number) => string; title: string; zeroBased?: boolean; dateLabel?: (t: number) => string;
}) {
  const c = useTheme();
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const all = series.flatMap((s) => s.points);
  if (all.length === 0) return <T kind="secondary">{t('No data in this time range yet.')}</T>;

  const ts = all.map((p) => p.t);
  const vs = all.map((p) => p.v);
  const ticks = niceTicks(zeroBased ? 0 : Math.min(...vs), Math.max(...vs));
  const [y0, y1] = [ticks[0], ticks[ticks.length - 1] || 1];
  const [t0, t1] = [Math.min(...ts), Math.max(...ts)];
  const w = Math.max(0, width - PAD.l - PAD.r);
  const h = height - PAD.t - PAD.b;
  const barCount = series[0]?.points.length ?? 1;
  const x = kind === 'bar'
    ? (_t: number, i: number) => PAD.l + (w / barCount) * (i + 0.5)
    : (tt: number) => PAD.l + (t1 === t0 ? w / 2 : ((tt - t0) / (t1 - t0)) * w);
  const y = (v: number) => PAD.t + h - ((v - y0) / (y1 - y0 || 1)) * h;

  // Selection is by index into the primary series' points.
  const primary = series[0].points;
  const pick = (e: GestureResponderEvent) => {
    const lx = e.nativeEvent.locationX;
    let best = 0;
    primary.forEach((p, i) => { if (Math.abs(x(p.t, i) - lx) < Math.abs(x(primary[best].t, best) - lx)) best = i; });
    setSelected(best);
  };
  const sel = selected != null && selected < primary.length ? primary[selected] : null;
  // Bars label their own slots; lines label the start, middle and end of the whole time span.
  const xTicks = kind === 'bar'
    ? (primary.length <= 1 ? primary : [primary[0], primary[Math.floor((primary.length - 1) / 2)], primary[primary.length - 1]]).map((p) => ({ t: p.t, i: primary.indexOf(p) }))
    : (t1 === t0 ? [t0] : [t0, (t0 + t1) / 2, t1]).map((tt) => ({ t: tt, i: 0 }));

  return (
    <View style={{ gap: Spacing.two }}>
      {series.length > 1 && (
        <Row gap={Spacing.four}>
          {series.map((s) => (
            <Row key={s.label} gap={6}>
              <Svg width={22} height={10}><Line x1={0} x2={22} y1={5} y2={5} stroke={s.color} strokeWidth={3} strokeDasharray={s.dashed ? '5,4' : undefined} /></Svg>
              <Text style={{ color: c.text, fontSize: 14 }}>{s.label}</Text>
            </Row>
          ))}
        </Row>
      )}
      <Text style={{ color: c.text, fontSize: 15, minHeight: 20 }} accessibilityLiveRegion="polite">
        {sel ? `${dateLabel(sel.t)}: ${series.map((s) => { const p = s.points.find((q) => q.t === sel.t); return p ? (series.length > 1 ? `${s.label} ${format(p.v)}` : format(p.v)) : null; }).filter(Boolean).join(' · ')}` : t('Tap the chart to see values.')}
      </Text>
      <Pressable onLayout={(e) => setWidth(e.nativeEvent.layout.width)} onPress={pick} accessibilityLabel={t('{title} chart. Use Show table to hear every value.', { title })} accessibilityRole="image">
        {width > 0 && (
          <Svg width={width} height={height}>
            {ticks.map((v) => (
              <Line key={`g${v}`} x1={PAD.l} x2={PAD.l + w} y1={y(v)} y2={y(v)} stroke={c.grid} strokeWidth={1} />
            ))}
            {ticks.map((v) => (
              <SvgText key={`l${v}`} x={PAD.l - 6} y={y(v) + 4} fontSize={11} fill={c.textSecondary} textAnchor="end">{format(v)}</SvgText>
            ))}
            {xTicks.map((p, i) => (
              <SvgText key={`x${i}`} x={x(p.t, p.i)} y={height - 6} fontSize={11} fill={c.textSecondary} textAnchor={xTicks.length > 1 && i === 0 ? 'start' : xTicks.length > 1 && i === xTicks.length - 1 ? 'end' : 'middle'}>{dateLabel(p.t)}</SvgText>
            ))}
            {kind === 'bar'
              ? primary.map((p, i) => {
                  const bw = Math.max(2, Math.min(28, w / barCount - 4));
                  const top = y(p.v);
                  return <Rect key={i} x={x(p.t, i) - bw / 2} y={top} width={bw} height={Math.max(0, PAD.t + h - top)} rx={3} fill={i === selected ? c.text : series[0].color} />;
                })
              : series.map((s) => (
                  <Path
                    key={s.label}
                    d={s.points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t, i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')}
                    stroke={s.color}
                    strokeWidth={2}
                    strokeDasharray={s.dashed ? '6,5' : undefined}
                    fill="none"
                  />
                ))}
            {kind === 'line' && series.filter((s) => !s.dashed).map((s) => s.points.length <= 40 && s.points.map((p, i) => (
              <Circle key={`${s.label}${i}`} cx={x(p.t, i)} cy={y(p.v)} r={4} fill={s.color} stroke={c.background} strokeWidth={2} />
            )))}
            {sel && kind === 'line' && <Line x1={x(sel.t, selected!)} x2={x(sel.t, selected!)} y1={PAD.t} y2={PAD.t + h} stroke={c.textSecondary} strokeWidth={1} />}
          </Svg>
        )}
      </Pressable>
      <Button small kind="ghost" title={table ? t('Hide table') : t('Show table')} onPress={() => setTable(!table)} style={{ alignSelf: 'flex-start' }} />
      {table && (
        <View accessibilityRole="list">
          {[...new Set(all.map((p) => p.t))].sort((a, b) => a - b).map((tt) => (
            <Text key={tt} style={{ color: c.text, fontSize: 15, paddingVertical: 3 }}>
              {dateLabel(tt)}: {series.map((s) => { const p = s.points.find((q) => q.t === tt); return p ? `${s.label} ${format(p.v)}` : null; }).filter(Boolean).join(' · ')}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}
