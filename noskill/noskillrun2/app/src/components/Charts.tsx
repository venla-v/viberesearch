import { useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, G, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { formatDate, t } from '../i18n';
import { useTheme } from '../theme';

export interface Series {
  label: string;
  points: { t: number; value: number }[];
  color: string;
  dashed?: boolean;
  /** Marker shape, so series differ by more than colour (NFR-6). */
  marker?: 'circle' | 'square' | 'none';
}

const PAD = { l: 44, r: 12, t: 12, b: 28 };

function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) {
    if (min === 0) max = 1;
    else {
      const d = Math.abs(min) * 0.1;
      min = min > 0 ? Math.max(0, min - d) : min - d;
      max += d;
    }
  }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 0.5; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return ticks;
}

function fmt(v: number) {
  return Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v * 10) / 10);
}

function useWidth() {
  const [width, setWidth] = useState(0);
  return { width, onLayout: (e: { nativeEvent: { layout: { width: number } } }) => setWidth(e.nativeEvent.layout.width) };
}

export function LineChart({ series, height = 200, label, yFormat = fmt, minY }: { series: Series[]; height?: number; label: string; yFormat?: (v: number) => string; minY?: number }) {
  const th = useTheme();
  const { width, onLayout } = useWidth();
  const all = series.flatMap((s) => s.points);
  const summary = all.length
    ? series
        .filter((s) => s.points.length)
        .map((s) => t('stats.chartSummary', { label: s.label, count: s.points.length, first: yFormat(s.points[0].value), last: yFormat(s.points[s.points.length - 1].value) }))
        .join(' ')
    : t('stats.chartEmpty', { label });

  let content = null;
  if (width > 0 && all.length) {
    const ts = all.map((p) => p.t);
    let tMin = Math.min(...ts);
    let tMax = Math.max(...ts);
    if (tMin === tMax) {
      tMin -= 86400000;
      tMax += 86400000;
    }
    const vs = all.map((p) => p.value);
    const ticks = niceTicks(minY !== undefined ? Math.min(minY, ...vs) : Math.min(...vs), Math.max(...vs));
    const yMin = ticks[0];
    const yMax = ticks[ticks.length - 1];
    const w = width - PAD.l - PAD.r;
    const h = height - PAD.t - PAD.b;
    const x = (v: number) => PAD.l + ((v - tMin) / (tMax - tMin)) * w;
    const y = (v: number) => PAD.t + h - ((v - yMin) / (yMax - yMin || 1)) * h;
    content = (
      <Svg width={width} height={height}>
        {ticks.map((tick) => (
          <G key={tick}>
            <Line x1={PAD.l} x2={width - PAD.r} y1={y(tick)} y2={y(tick)} stroke={th.border} strokeWidth={1} />
            <SvgText x={PAD.l - 6} y={y(tick) + 4} fontSize={11} fill={th.muted} textAnchor="end">
              {yFormat(tick)}
            </SvgText>
          </G>
        ))}
        <SvgText x={PAD.l} y={height - 8} fontSize={11} fill={th.muted}>
          {formatDate(tMin, { day: 'numeric', month: 'short', year: '2-digit' })}
        </SvgText>
        <SvgText x={width - PAD.r} y={height - 8} fontSize={11} fill={th.muted} textAnchor="end">
          {formatDate(tMax, { day: 'numeric', month: 'short', year: '2-digit' })}
        </SvgText>
        {series.map((s) => (
          <G key={s.label}>
            {s.points.length > 1 ? (
              <Polyline
                points={s.points.map((p) => `${x(p.t)},${y(p.value)}`).join(' ')}
                fill="none"
                stroke={s.color}
                strokeWidth={2.5}
                strokeDasharray={s.dashed ? '6,5' : undefined}
              />
            ) : null}
            {s.marker !== 'none' && s.points.length <= 120
              ? s.points.map((p, i) =>
                  s.marker === 'square' ? (
                    <Rect key={i} x={x(p.t) - 3.5} y={y(p.value) - 3.5} width={7} height={7} fill={s.color} />
                  ) : (
                    <Circle key={i} cx={x(p.t)} cy={y(p.value)} r={3.5} fill={s.color} />
                  ),
                )
              : null}
          </G>
        ))}
      </Svg>
    );
  }

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={summary} style={{ gap: 6 }}>
      <View onLayout={onLayout} style={{ width: '100%', height: all.length ? height : undefined }}>
        {all.length ? content : <Text style={{ color: th.muted, fontSize: 15 }}>{t('stats.noData')}</Text>}
      </View>
      {series.length > 1 && all.length ? <Legend series={series} /> : null}
    </View>
  );
}

export function Legend({ series }: { series: Series[] }) {
  const th = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }} importantForAccessibility="no-hide-descendants">
      {series.map((s) => (
        <View key={s.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Svg width={28} height={12}>
            <Line x1={0} x2={28} y1={6} y2={6} stroke={s.color} strokeWidth={2.5} strokeDasharray={s.dashed ? '6,4' : undefined} />
            {s.marker === 'square' ? <Rect x={10} y={2.5} width={7} height={7} fill={s.color} /> : s.marker !== 'none' ? <Circle cx={14} cy={6} r={3.5} fill={s.color} /> : null}
          </Svg>
          <Text style={{ color: th.text, fontSize: 14 }}>{s.label}</Text>
        </View>
      ))}
    </View>
  );
}

export interface Bar {
  label: string;
  value: number;
}

export function BarChart({ bars, height = 170, label, color }: { bars: Bar[]; height?: number; label: string; color?: string }) {
  const th = useTheme();
  const { width, onLayout } = useWidth();
  const total = bars.reduce((a, b) => a + b.value, 0);
  const summary = t('stats.barSummary', { label, total, count: bars.length });
  const max = Math.max(1, ...bars.map((b) => b.value));
  const ticks = niceTicks(0, max * 1.15, 3);
  const yMax = ticks[ticks.length - 1];
  const w = width - PAD.l - PAD.r;
  const h = height - PAD.t - PAD.b;
  const slot = bars.length ? w / bars.length : 0;
  const barW = Math.max(2, Math.min(36, slot * 0.7));
  const labelEvery = Math.max(1, Math.ceil(bars.length / Math.max(1, Math.floor(w / 44))));
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={summary} onLayout={onLayout} style={{ width: '100%', height }}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          {ticks.map((tick) => {
            const yy = PAD.t + h - (tick / yMax) * h;
            return (
              <G key={tick}>
                <Line x1={PAD.l} x2={width - PAD.r} y1={yy} y2={yy} stroke={th.border} strokeWidth={1} />
                <SvgText x={PAD.l - 6} y={yy + 4} fontSize={11} fill={th.muted} textAnchor="end">
                  {fmt(tick)}
                </SvgText>
              </G>
            );
          })}
          {bars.map((b, i) => {
            const bh = (b.value / yMax) * h;
            const cx = PAD.l + slot * i + slot / 2;
            return (
              <G key={i}>
                <Rect x={cx - barW / 2} y={PAD.t + h - bh} width={barW} height={bh} fill={color ?? th.primary} rx={2} />
                {bars.length <= 14 && b.value > 0 ? (
                  <SvgText x={cx} y={PAD.t + h - bh - 3} fontSize={11} fill={th.text} textAnchor="middle">
                    {fmt(b.value)}
                  </SvgText>
                ) : null}
                {i % labelEvery === 0 ? (
                  <SvgText x={cx} y={height - 8} fontSize={11} fill={th.muted} textAnchor="middle">
                    {b.label}
                  </SvgText>
                ) : null}
              </G>
            );
          })}
        </Svg>
      ) : null}
    </View>
  );
}
