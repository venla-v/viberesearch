import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type IconName =
  | 'dumbbell'
  | 'list'
  | 'history'
  | 'chart'
  | 'settings'
  | 'plus'
  | 'minus'
  | 'check'
  | 'up'
  | 'down'
  | 'trash'
  | 'close'
  | 'more'
  | 'play'
  | 'copy'
  | 'edit'
  | 'trophy'
  | 'note'
  | 'chevron';

/** Small stroke icons. Decorative: always paired with a text label or accessibilityLabel. */
export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color: string }) {
  const p = {
    stroke: color,
    strokeWidth: 2,
    fill: 'none',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'dumbbell' && (
        <>
          <Rect x="2" y="9" width="3" height="6" rx="1" {...p} />
          <Rect x="5" y="6" width="3" height="12" rx="1" {...p} />
          <Rect x="16" y="6" width="3" height="12" rx="1" {...p} />
          <Rect x="19" y="9" width="3" height="6" rx="1" {...p} />
          <Path d="M8 12h8" {...p} />
        </>
      )}
      {name === 'list' && <Path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" {...p} />}
      {name === 'history' && (
        <>
          <Circle cx="12" cy="12" r="9" {...p} />
          <Path d="M12 7v5l3 2" {...p} />
        </>
      )}
      {name === 'chart' && <Path d="M3 3v18h18M7 15l4-4 3 3 5-6" {...p} />}
      {name === 'settings' && (
        <>
          <Circle cx="12" cy="12" r="3" {...p} />
          <Path
            d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
            {...p}
          />
        </>
      )}
      {name === 'plus' && <Path d="M12 5v14M5 12h14" {...p} />}
      {name === 'minus' && <Path d="M5 12h14" {...p} />}
      {name === 'check' && <Path d="M4 12l5 5L20 6" {...p} strokeWidth={3} />}
      {name === 'up' && <Path d="M6 15l6-6 6 6" {...p} />}
      {name === 'down' && <Path d="M6 9l6 6 6-6" {...p} />}
      {name === 'chevron' && <Path d="M9 6l6 6-6 6" {...p} />}
      {name === 'trash' && <Path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v6M14 10v6" {...p} />}
      {name === 'close' && <Path d="M6 6l12 12M18 6L6 18" {...p} />}
      {name === 'more' && (
        <>
          <Circle cx="5" cy="12" r="1.5" fill={color} />
          <Circle cx="12" cy="12" r="1.5" fill={color} />
          <Circle cx="19" cy="12" r="1.5" fill={color} />
        </>
      )}
      {name === 'play' && <Path d="M7 4l13 8-13 8z" {...p} />}
      {name === 'copy' && (
        <>
          <Rect x="8" y="8" width="13" height="13" rx="2" {...p} />
          <Path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" {...p} />
        </>
      )}
      {name === 'edit' && <Path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" {...p} />}
      {name === 'trophy' && (
        <Path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4" {...p} />
      )}
      {name === 'note' && <Path d="M5 3h10l4 4v14H5zM14 3v5h5M8 13h8M8 17h5" {...p} />}
    </Svg>
  );
}
