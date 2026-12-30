import { SymbolView, type SFSymbol } from 'expo-symbols';
import type { ComponentProps } from 'react';

type AndroidName = Extract<ComponentProps<typeof SymbolView>['name'], { android?: unknown }>['android'];

/** One name per icon, mapped to SF Symbols (iOS) and Material Symbols (Android, web; bundled, works offline). */
const ICONS = {
  train: ['dumbbell.fill', 'fitness_center'],
  history: ['clock.arrow.circlepath', 'history'],
  progress: ['chart.line.uptrend.xyaxis', 'monitoring'],
  exercises: ['list.bullet', 'list'],
  settings: ['gearshape', 'settings'],
  add: ['plus', 'add'],
  check: ['checkmark', 'check'],
  close: ['xmark', 'close'],
  up: ['chevron.up', 'keyboard_arrow_up'],
  down: ['chevron.down', 'keyboard_arrow_down'],
  right: ['chevron.right', 'chevron_right'],
  more: ['ellipsis', 'more_horiz'],
  trash: ['trash', 'delete'],
  edit: ['pencil', 'edit'],
  copy: ['doc.on.doc', 'content_copy'],
  play: ['play.fill', 'play_arrow'],
  timer: ['timer', 'timer'],
  note: ['note.text', 'sticky_note_2'],
  trophy: ['trophy.fill', 'trophy'],
  search: ['magnifyingglass', 'search'],
  cloud: ['icloud', 'cloud'],
  cloudOff: ['icloud.slash', 'cloud_off'],
  download: ['square.and.arrow.down', 'download'],
  info: ['info.circle', 'info'],
  warning: ['exclamationmark.triangle', 'warning'],
} as const satisfies Record<string, readonly [string, string]>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color: string }) {
  const [ios, material] = ICONS[name];
  return (
    <SymbolView
      name={{ ios: ios as SFSymbol, android: material as AndroidName, web: material as AndroidName }}
      size={size}
      tintColor={color}
      aria-hidden
    />
  );
}
