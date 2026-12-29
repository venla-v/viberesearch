/**
 * Lightweight SVG charts that work on iOS, Android and web (react-native-svg).
 * Accessibility (NFR-6): every chart has a text summary for screen readers, a legend when
 * there are 2+ series, series differ by line style and marker shape (not colour alone),
 * and a "show data as table" toggle. Tap or drag on a chart to inspect values.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { t } from '../i18n';
import { useTheme } from '../theme';

export type Marker = 'circle' | 'square' | 'none';

export interface LineSeries {
  label: string;
  points: { t: number; value: number }[];
  colorIndex: 0 | 1 | 2;
  dashed?: boolean;
  marker?: Marker;
  /** Hide from the data table (e.g. a fitted trend). */
  omitFromTable?: boolean;
}

const H = 200;
const PAD = { l: 44, r: 12, t: 12, b: 26 };

function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0];
  if (min === max) {
    min = min - 1;
    max = max + 1;
  }
  const span = max - min;
  const step0 = span / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const norm = step0 / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + step * 0.001; v += step) out.push(Math.round(v * 1000) / 1000);
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
  return out;
}

const fmtNum = (v: number) => (Math.abs(v) >= 100 || Number.isInteger(v) ? String(Math.round(v)) : v.toFixed(1));
const fmtShortDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

function useWidth(): [number, (e: LayoutChangeEvent) => void] {
  const [w, setW] = useState(0);
  return [w, (e) => setW(Math.round(e.nativeEvent.layout.width))];
}

function MarkerShape({ m, x, y, color, surface }: { m: Marker; x: number; y: number; color: string; surface: string }) {
  if (m === 'none') return null;
  if (m === 'square') return <Rect x={x - 4.5} y={y - 4.5} width={9} height={9} fill={color} stroke={surface} strokeWidth={2} />;
  return <Circle cx={x} cy={y} r={4.5} fill={color} stroke={surface} strokeWidth={2} />;
}

export function Legend({ items }: { items: { label: string; colorIndex: 0 | 1 | 2; dashed?: boolean; marker?: Marker }[] }) {
  const th = useTheme();
  if (items.length < 2) return null;
  return (
    <View style={styles.legend}>
      {items.map((it) => (
        <View key={it.label} style={styles.legendItem}>
          <Svg width={28} height={14}>
            <Line
              x1={2}
              y1={7}
              x2={26}
              y2={7}
              stroke={th.chart[it.colorIndex]}
              strokeWidth={2}
              strokeDasharray={it.dashed ? '5,4' : undefined}
            />
            <MarkerShape m={it.marker ?? 'none'} x={14} y={7} color={th.chart[it.colorIndex]} surface={th.card} />
          </Svg>
          <Text style={{ color: th.text, fontSize: 13 }}>{it.label}</Text>
        </View>
      ))}
    </View>
  );
}

function DataTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  const th = useTheme();
  return (
    <View style={{ marginTop: 8 }} accessibilityRole="list">
      <View style={[styles.tr, { borderColor: th.border }]}>
        {headers.map((h) => (
          <Text key={h} style={[styles.td, { color: th.textMuted, fontWeight: '700' }]}>
            {h}
          </Text>
        ))}
      </View>
      {rows.map((r, i) => (
        <View key={i} style={[styles.tr, { borderColor: th.border }]} accessible accessibilityLabel={r.map((c, j) => `${headers[j]} ${c}`).join(', ')}>
          {r.map((c, j) => (
            <Text key={j} style={[styles.td, { color: th.text }]}>
              {c}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

function TableToggle({ children }: { children: ReactNode }) {
  const th = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" style={{ minHeight: 40, justifyContent: 'center' }}>
        <Text style={{ color: th.primary, fontWeight: '600' }}>{open ? t('common.hideData') : t('common.showData')}</Text>
      </Pressable>
      {open ? children : null}
    </View>
  );
}

export function LineChart({
  series,
  summary,
  formatValue = fmtNum,
  xMax,
  annotation,
}: {
  series: LineSeries[];
  summary: string;
  formatValue?: (v: number) => string;
  /** Extend the x axis (used for predictions). */
  xMax?: number;
  /** Optional label drawn over a region starting at x (e.g. "ESTIMATE"). */
  annotation?: { fromT: number; label: string };
}) {
  const th = useTheme();
  const [width, onLayout] = useWidth();
  const [hoverT, setHoverT] = useState<number | null>(null);

  const all = series.flatMap((s) => s.points);
  const geom = useMemo(() => {
    if (all.length === 0 || width === 0) return null;
    const x0 = Math.min(...all.map((p) => p.t));
    const x1 = Math.max(xMax ?? -Infinity, ...all.map((p) => p.t));
    const vals = all.map((p) => p.value);
    const ticks = niceTicks(Math.min(...vals), Math.max(...vals));
    const y0 = ticks[0];
    const y1 = ticks[ticks.length - 1];
    const iw = width - PAD.l - PAD.r;
    const ih = H - PAD.t - PAD.b;
    const sx = (v: number) => PAD.l + (x1 === x0 ? iw / 2 : ((v - x0) / (x1 - x0)) * iw);
    const sy = (v: number) => PAD.t + ih - ((v - y0) / (y1 - y0 || 1)) * ih;
    const invX = (px: number) => x0 + ((px - PAD.l) / iw) * (x1 - x0);
    return { x0, x1, ticks, sx, sy, invX, iw, ih };
  }, [all, width, xMax]);

  if (all.length === 0) return <Text style={{ color: th.textMuted, paddingVertical: 24 }}>{t('common.noData')}</Text>;

  // Nearest actual (non-dashed) data points to the crosshair.
  let hover: { t: number; rows: { label: string; value: number; colorIndex: number }[] } | null = null;
  if (geom && hoverT != null) {
    const candidates = series.flatMap((s) => s.points.map((p) => p.t));
    const nearest = candidates.reduce((best, c) => (Math.abs(c - hoverT) < Math.abs(best - hoverT) ? c : best), candidates[0]);
    hover = {
      t: nearest,
      rows: series
        .map((s) => {
          const p = s.points.reduce<{ t: number; value: number } | null>(
            (b, q) => (!b || Math.abs(q.t - nearest) < Math.abs(b.t - nearest) ? q : b),
            null,
          );
          return p && Math.abs(p.t - nearest) < (geom.x1 - geom.x0) / 40 + 1 ? { label: s.label, value: p.value, colorIndex: s.colorIndex } : null;
        })
        .filter((r): r is { label: string; value: number; colorIndex: 0 | 1 | 2 } => r !== null),
    };
  }

  const onTouch = (e: GestureResponderEvent) => {
    if (geom) setHoverT(geom.invX(e.nativeEvent.locationX));
  };

  const tableSeries = series.filter((s) => !s.omitFromTable);
  const times = [...new Set(tableSeries.flatMap((s) => s.points.map((p) => p.t)))].sort((a, b) => a - b);

  return (
    <View>
      <Legend items={series} />
      <View
        onLayout={onLayout}
        style={{ height: H }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={summary}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={onTouch}
        onResponderMove={onTouch}
        onResponderRelease={() => setTimeout(() => setHoverT(null), 2500)}
        // @ts-expect-error pointer events are supported by react-native-web for desktop hover
        onPointerMove={onTouch}
        onPointerLeave={() => setHoverT(null)}
      >
        {geom ? (
          <Svg width={width} height={H}>
            {annotation && annotation.fromT <= geom.x1 ? (
              <G>
                <Rect
                  x={geom.sx(annotation.fromT)}
                  y={PAD.t}
                  width={Math.max(0, PAD.l + geom.iw - geom.sx(annotation.fromT))}
                  height={geom.ih}
                  fill={th.cardAlt}
                  opacity={0.6}
                />
                <SvgText x={geom.sx(annotation.fromT) + 6} y={PAD.t + 14} fill={th.text} fontSize={11} fontWeight="700">
                  {annotation.label}
                </SvgText>
              </G>
            ) : null}
            {geom.ticks.map((v) => (
              <G key={v}>
                <Line x1={PAD.l} x2={PAD.l + geom.iw} y1={geom.sy(v)} y2={geom.sy(v)} stroke={th.border} strokeWidth={1} />
                <SvgText x={PAD.l - 6} y={geom.sy(v) + 4} fill={th.textMuted} fontSize={11} textAnchor="end">
                  {formatValue(v)}
                </SvgText>
              </G>
            ))}
            <SvgText x={PAD.l} y={H - 6} fill={th.textMuted} fontSize={11}>
              {fmtShortDate(geom.x0)}
            </SvgText>
            {geom.x1 !== geom.x0 ? (
              <SvgText x={PAD.l + geom.iw} y={H - 6} fill={th.textMuted} fontSize={11} textAnchor="end">
                {fmtShortDate(geom.x1)}
              </SvgText>
            ) : null}
            {series.map((s) => {
              const d = s.points.map((p, i) => `${i ? 'L' : 'M'}${geom.sx(p.t).toFixed(1)},${geom.sy(p.value).toFixed(1)}`).join(' ');
              const color = th.chart[s.colorIndex];
              return (
                <G key={s.label}>
                  {s.points.length > 1 ? (
                    <Path
                      d={d}
                      stroke={color}
                      strokeWidth={2}
                      fill="none"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      strokeDasharray={s.dashed ? '6,5' : undefined}
                    />
                  ) : null}
                  {s.points.length <= 60 || s.points.length === 1
                    ? s.points.map((p) => (
                        <MarkerShape key={p.t} m={s.marker ?? 'circle'} x={geom.sx(p.t)} y={geom.sy(p.value)} color={color} surface={th.card} />
                      ))
                    : null}
                </G>
              );
            })}
            {hover ? (
              <Line x1={geom.sx(hover.t)} x2={geom.sx(hover.t)} y1={PAD.t} y2={PAD.t + geom.ih} stroke={th.textMuted} strokeWidth={1} />
            ) : null}
          </Svg>
        ) : null}
        {hover && geom && hover.rows.length > 0 ? (
          <View
            pointerEvents="none"
            style={[
              styles.tooltip,
              { backgroundColor: th.card, borderColor: th.border },
              geom.sx(hover.t) > width / 2 ? { right: width - geom.sx(hover.t) + 8 } : { left: geom.sx(hover.t) + 8 },
            ]}
          >
            <Text style={{ color: th.textMuted, fontSize: 12 }}>{fmtShortDate(hover.t)}</Text>
            {hover.rows.map((r) => (
              <Text key={r.label} style={{ color: th.text, fontSize: 13, fontWeight: '600' }}>
                <Text style={{ color: th.chart[r.colorIndex] }}>■ </Text>
                {r.label}: {formatValue(r.value)}
              </Text>
            ))}
          </View>
        ) : null}
      </View>
      <TableToggle>
        <DataTable
          headers={[t('common.date'), ...tableSeries.map((s) => s.label)]}
          rows={times.map((tm) => [
            new Date(tm).toLocaleDateString(),
            ...tableSeries.map((s) => {
              const p = s.points.find((q) => q.t === tm);
              return p ? formatValue(p.value) : '–';
            }),
          ])}
        />
      </TableToggle>
    </View>
  );
}

export function BarChart({
  bars,
  summary,
  formatValue = fmtNum,
  formatLabel,
  colorIndex = 0,
}: {
  bars: { start: number; value: number }[];
  summary: string;
  formatValue?: (v: number) => string;
  formatLabel: (start: number) => string;
  colorIndex?: 0 | 1 | 2;
}) {
  const th = useTheme();
  const [width, onLayout] = useWidth();
  const [sel, setSel] = useState<number | null>(null);
  const max = Math.max(1, ...bars.map((b) => b.value));
  const ticks = niceTicks(0, max);
  const top = ticks[ticks.length - 1];
  const iw = Math.max(0, width - PAD.l - PAD.r);
  const ih = H - PAD.t - PAD.b;
  const slot = bars.length ? iw / bars.length : 0;
  const gap = Math.min(8, Math.max(2, slot * 0.25));
  const bw = Math.max(1, slot - gap);
  const sy = (v: number) => PAD.t + ih - (v / top) * ih;
  const labelEvery = Math.max(1, Math.ceil(bars.length / Math.max(1, Math.floor(iw / 48))));

  const onTouch = (e: GestureResponderEvent) => {
    const i = Math.floor((e.nativeEvent.locationX - PAD.l) / (slot || 1));
    setSel(i >= 0 && i < bars.length ? i : null);
  };

  const selBar = sel != null ? bars[sel] : null;
  return (
    <View>
      <View
        onLayout={onLayout}
        style={{ height: H }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={summary}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={onTouch}
        onResponderMove={onTouch}
        onResponderRelease={() => setTimeout(() => setSel(null), 2500)}
        // @ts-expect-error pointer events are supported by react-native-web for desktop hover
        onPointerMove={onTouch}
        onPointerLeave={() => setSel(null)}
      >
        {width > 0 ? (
          <Svg width={width} height={H}>
            {ticks.map((v) => (
              <G key={v}>
                <Line x1={PAD.l} x2={PAD.l + iw} y1={sy(v)} y2={sy(v)} stroke={th.border} strokeWidth={1} />
                <SvgText x={PAD.l - 6} y={sy(v) + 4} fill={th.textMuted} fontSize={11} textAnchor="end">
                  {formatValue(v)}
                </SvgText>
              </G>
            ))}
            {bars.map((b, i) => {
              const x = PAD.l + i * slot + gap / 2;
              const h = Math.max(0, sy(0) - sy(b.value));
              const r = Math.min(4, bw / 2, h);
              // Rounded top only; flat on the baseline.
              const d =
                h <= 0
                  ? ''
                  : `M${x},${sy(0)} L${x},${sy(b.value) + r} Q${x},${sy(b.value)} ${x + r},${sy(b.value)} L${x + bw - r},${sy(b.value)} Q${x + bw},${sy(b.value)} ${x + bw},${sy(b.value) + r} L${x + bw},${sy(0)} Z`;
              return (
                <G key={b.start}>
                  {d ? <Path d={d} fill={th.chart[colorIndex]} opacity={sel == null || sel === i ? 1 : 0.55} /> : null}
                  {i % labelEvery === 0 ? (
                    <SvgText x={x + bw / 2} y={H - 6} fill={th.textMuted} fontSize={11} textAnchor="middle">
                      {formatLabel(b.start)}
                    </SvgText>
                  ) : null}
                </G>
              );
            })}
          </Svg>
        ) : null}
        {selBar && sel != null ? (
          <View
            pointerEvents="none"
            style={[
              styles.tooltip,
              { backgroundColor: th.card, borderColor: th.border },
              PAD.l + sel * slot > width / 2 ? { right: width - (PAD.l + sel * slot) + 4 } : { left: PAD.l + (sel + 1) * slot + 4 },
            ]}
          >
            <Text style={{ color: th.textMuted, fontSize: 12 }}>{formatLabel(selBar.start)}</Text>
            <Text style={{ color: th.text, fontSize: 14, fontWeight: '700' }}>{formatValue(selBar.value)}</Text>
          </View>
        ) : null}
      </View>
      <TableToggle>
        <DataTable headers={['', '']} rows={bars.map((b) => [formatLabel(b.start), formatValue(b.value)])} />
      </TableToggle>
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginBottom: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tooltip: { position: 'absolute', top: 8, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  tr: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 6 },
  td: { flex: 1, fontSize: 14 },
});
