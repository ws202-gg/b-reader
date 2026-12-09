import { SoftPressable as Pressable } from './soft-pressable';
import { useState, type ReactNode } from 'react';
import {
  Text,
  TextInput,
  View,
  type TextStyle,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useStyle } from '../theme/theme';

const paths = {
  text: 'M3 6h10 M8 6v14 M5 20h6 M16 3h5 M18.5 3v18 M16 21h5',
  file: 'M5 3h14v18H5z M9 3v18 M12 7h4 M12 11h4',

  bell: 'M4 17h16l-2-3V9a6 6 0 0 0-12 0v5z M10 20q2 2 4 0',
  star: 'M12 3l2.8 5.8 6.5 1-4.7 4.5 1.1 6.5-5.7-3-5.7 3 1.1-6.5-4.7-4.5 6.5-1z',
  logout: 'M11 4H4v16h7 M9 12h12 M17 8l4 4-4 4',
  check: 'M4 12l5 5L20 6',
  circleCheck: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M7 12l3 3 6-7',
  arrow: 'M4 12h16 M10 6l-6 6 6 6',
  northeast: 'M5 19L19 5 M8 5h11v11',
  close: 'M5 5l14 14 M19 5L5 19',
  home: 'M3 10l9-7 9 7v10H3z M9 20v-6h6v6',
  heart: 'M12 20l-8-8C-1 6 7 0 12 7c5-7 13-1 8 5z',
  profile: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21v-2a8 6 0 0 1 16 0v2',
  savedBookmark: 'M6 3h12v18l-6-4-6 4z M9 9l2 2 4-4',
  bookmark: 'M6 3h12v18l-6-4-6 4z',
  library: 'M3 4v16 M7 4v16 M11 5v15 M15 5l5 14',
  search: 'M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
  add: 'M12 4v16 M4 12h16',
  settings: 'M3 7h8m4 0h6M3 17h3m5 0h10 M11 4v6 M7 14v6',
  book: 'M3 4q5-2 9 2 4-4 9-2v15q-5-2-9 2-4-4-9-2z M12 6v15',
  back: 'M14 5l-7 7 7 7',
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  list: 'M3 6h18 M3 12h18 M3 18h18',
  share: 'M21 3L3 10l7 3 3 7z M10 13L21 3',
  moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z',
  chat: 'M4 4h16v12H9l-5 4z M8 9h1m3 0h1m3 0h1',
  more: 'M4 12h1m6 0h1m6 0h1',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M12 2v2m0 16v2M2 12h2m16 0h2',
  next: 'M8 5l7 7-7 7',
  mail: 'M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z M3 7l9 6 9-6',
  lock: 'M5 11h14v9H5z M8 11V7a4 4 0 0 1 8 0v4',
  // Figma receipt-screen icons (21px / 19px grids) on the 24px grid.
  upload: 'M12 15V4 M16 8l-4-4-4 4 M5 13v6h14v-6',
  download: 'M12 4v11 M17 10l-5 5-5-5 M5 20h14',
  envelope: 'M4 7l8 6 8-6 M4 6h16v12H4z',
  // Figma icon/receipt (19px grid) on the 24px grid.
  receipt: 'M9 8h6 M9 12h6 M9 16h3 M6 3H18V21L16 19.5L14 21L12 19.5L10 21L8 19.5L6 21V3Z',
  // Figma icon/clock (14px grid) on the 24px grid.
  clock: 'M12 7v5l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  // Figma icon/cart (20px grid) scaled to the 24px grid.
  cart: 'M3 4H5L7.4 15H18L20 7H6.3M10 20C10.27 20 10.52 19.89 10.71 19.71C10.89 19.52 11 19.27 11 19C11 18.73 10.89 18.48 10.71 18.29C10.52 18.11 10.27 18 10 18C9.73 18 9.48 18.11 9.29 18.29C9.11 18.48 9 18.73 9 19C9 19.27 9.11 19.52 9.29 19.71C9.48 19.89 9.73 20 10 20ZM17 20C17.27 20 17.52 19.89 17.71 19.71C17.89 19.52 18 19.27 18 19C18 18.73 17.89 18.48 17.71 18.29C17.52 18.11 17.27 18 17 18C16.73 18 16.48 18.11 16.29 18.29C16.11 18.48 16 18.73 16 19C16 19.27 16.11 19.52 16.29 19.71C16.48 19.89 16.73 20 17 20Z',
  eye: 'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z M12 12m-2.5 0a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0',
  eyeOff: 'M3 10c2.5 3.5 5.5 5 9 5s6.5-1.5 9-5 M5 13l-1.5 2 M9 15l-.5 2.5 M15 15l.5 2.5 M19 13l1.5 2',
  phone: 'M6.5 4h3l1.5 4-2 1.5a12 12 0 0 0 5.5 5.5L16 13l4 1.5v3a2 2 0 0 1-2.2 2A16 16 0 0 1 4.5 6.2 2 2 0 0 1 6.5 4z',
  userCircle: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 11.5a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6z M6.8 18.4a6 6 0 0 1 10.4 0',
};
export type IconName = keyof typeof paths;
export function Icon({
  name,
  color,
  size = 19,
  filled = false,
}: {
  name: IconName;
  color: string;
  size?: number;
  filled?: boolean;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={paths[name]}
        fill={filled ? color : 'none'}
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
export function Label({
  children,
  style,
  lines,
}: {
  children: ReactNode;
  style?: TextStyle;
  lines?: number;
}) {
  const s = useStyle();
  return (
    <Text
      numberOfLines={lines}
      style={[{ color: s.text, fontSize: 15 }, style]}
    >
      {children}
    </Text>
  );
}
export function Button({
  label,
  onPress,
  active = false,
  icon,
  disabled = false,
  compact = false,
  labelSize,
}: {
  label: string;
  onPress: () => void;
  active?: boolean;
  icon?: IconName;
  disabled?: boolean;
  compact?: boolean;
  /** Overrides the default 14/13px label, for designs that call for a larger label. */
  labelSize?: number;
}) {
  const s = useStyle(),
    color = active ? s.onAccent : s.inkAccent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        backgroundColor: active ? s.accent : pressed ? s.banner : s.chip,
        boxShadow: disabled ? undefined : pressed ? s.insetShadow : s.controlShadow,
        borderWidth: 1,
        borderColor: active ? s.accent : s.line,
        borderRadius: 14,
        paddingHorizontal: compact ? 9 : 15,
        minHeight: compact ? 44 : 54,
        flexDirection: 'row',
        gap: 6,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.45 : pressed ? 0.9 : 1,
      })}
    >
      {icon && <Icon name={icon} color={color} />}
      <Label style={{ fontSize: labelSize ?? (compact ? 13 : 14), fontWeight: '600', color }}>
        {label}
      </Label>
    </Pressable>
  );
}
export function Field(props: TextInputProps) {
  const s = useStyle();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      {...props}
      placeholderTextColor={s.muted}
      onFocus={event => { setFocused(true); props.onFocus?.(event); }}
      onBlur={event => { setFocused(false); props.onBlur?.(event); }}
      style={[
        {
          color: s.text,
          borderWidth: 1,
          borderColor: focused ? s.inkAccent : s.line,
          boxShadow: s.insetShadow,
          minHeight: 52,
          borderRadius: 14,
          paddingHorizontal: 16,
          paddingVertical: 14,
          fontSize: 16,
          backgroundColor: s.surface,
        },
        props.style,
      ]}
    />
  );
}
export function Row({
  children,
  style,
}: {
  children: ReactNode;
  style?: ViewStyle;
}) {
  return (
    <View
      style={[
        {
          flexDirection: 'row',
          gap: 8,
          alignItems: 'center',
          flexWrap: 'wrap',
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
