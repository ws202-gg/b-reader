import { useState, type ReactNode } from 'react';
import {
  Platform,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextStyle,
} from 'react-native';
import { SoftPressable as Pressable } from '../ui/soft-pressable';
import { useStyle } from '../theme/theme';
import { Icon, Label, Row, type IconName } from '../ui/elements';

export function normalizePhone(input: string) {
  const digits = input.trim().replace(/[ ()-]/g, '');
  return /^\d{8}$/.test(digits) ? '+976' + digits : digits;
}

export function AuthShell({
  title,
  subtitle,
  icon = 'book',
  onBack,
  onTour,
  disabled,
  children,
}: {
  title: string;
  subtitle?: string;
  icon?: IconName;
  onBack?: () => void;
  onTour?: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  const s = useStyle(),
    { t } = s;
  return (
    <View style={{ width: '100%', maxWidth: 440, alignSelf: 'center', gap: 26 }}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <Row style={{ gap: 12 }}>
          {onBack && <Pressable accessibilityRole="button" accessibilityLabel={t.back}
            accessibilityState={{ disabled }} disabled={disabled} onPress={onBack}
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: s.chip,
              borderWidth: 1, borderColor: s.edge, alignItems: 'center', justifyContent: 'center', opacity: disabled ? .45 : 1 }}>
            <Icon name="arrow" size={21} color={s.inkAccent} />
          </Pressable>}
          <Label style={{ fontSize: 18, fontWeight: '600', letterSpacing: -.3 }}>Nom Unsh</Label>
        </Row>
        {onTour && <Pressable accessibilityRole="button" accessibilityLabel={t.welcomeTour}
          accessibilityState={{ disabled }} disabled={disabled} onPress={onTour}
          style={{ minHeight: 44, paddingHorizontal: 6, justifyContent: 'center', opacity: disabled ? .45 : 1 }}>
          <Label style={{ fontSize: 13, color: s.inkAccent }}>{t.welcomeTour}</Label>
        </Pressable>}
      </Row>
      <View style={{ gap: 12, paddingTop: 8 }}>
        <View style={{ width: 62, height: 62, borderRadius: 20, backgroundColor: s.wash,
          alignItems: 'center', justifyContent: 'center', marginBottom: 4 }}>
          <Icon name={icon} size={29} color={s.inkAccent} />
        </View>
        <Text accessibilityRole="header" style={{ color: s.text, fontSize: 30, lineHeight: 37, fontWeight: '600', letterSpacing: -.6 }}>{title}</Text>
        {!!subtitle && <Label style={{ fontSize: 14, color: s.muted, lineHeight: 22 }}>{subtitle}</Label>}
      </View>
      <View style={{ gap: 18 }}>{children}</View>
    </View>
  );
}

export function AccountField({
  label,
  icon,
  error,
  hint,
  action,
  style,
  onFocus,
  onBlur,
  placeholder,
  ...input
}: TextInputProps & {
  label: string;
  icon?: IconName;
  error?: string;
  hint?: string;
  action?: ReactNode;
}) {
  const s = useStyle();
  const [focused, setFocused] = useState(false);
  const errorColor = s.dark ? '#ffb4ab' : '#a12d29';
  const webReset =
    Platform.OS === 'web' ? ({ outlineWidth: 0 } as unknown as TextStyle) : undefined;
  return (
    <View style={{ gap: 6 }}>
      <Label style={{ fontSize: 13, fontWeight: '600', paddingLeft: 4 }}>
        {label}
      </Label>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 11,
          minHeight: 54,
          borderRadius: 14,
          paddingHorizontal: 14,
          backgroundColor: s.surface,
          borderWidth: 1,
          borderColor: error ? errorColor : focused ? s.inkAccent : s.line,
          boxShadow: s.insetShadow,
        }}
      >
        {icon && (
          <Icon
            name={icon}
            size={18}
            color={error ? errorColor : focused ? s.inkAccent : s.muted}
          />
        )}
        <TextInput
          {...input}
          placeholder={placeholder ?? label}
          placeholderTextColor={s.muted}
          accessibilityLabel={label}
          accessibilityHint={error || hint}
          aria-invalid={!!error}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[
            {
              flex: 1,
              minWidth: 0,
              color: s.text,
              fontSize: 16,
              paddingVertical: 12,
            },
            webReset,
            style,
          ]}
        />
        {action}
      </View>
      {!!(error || hint) && (
        <Text
          accessibilityLiveRegion="polite"
          style={{
            color: error ? errorColor : s.muted,
            fontSize: 12,
            paddingHorizontal: 4,
          }}
        >
          {error || hint}
        </Text>
      )}
    </View>
  );
}

export function PasswordToggle({
  visible,
  disabled,
  onPress,
}: {
  visible: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const s = useStyle(), { t } = s;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={visible ? t.hidePassword : t.showPassword}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={0}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.45 : pressed ? 0.65 : 1,
      })}
    >
      <Icon name={visible ? 'eye' : 'eyeOff'} size={18} color={s.muted} />
    </Pressable>
  );
}

export function AuthDivider() {
  const s = useStyle(), { t } = s;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
      }}
    >
      <View style={{ flex: 1, height: 1, backgroundColor: s.line }} />
      <Label style={{ fontSize: 13, color: s.muted }}>{t.or}</Label>
      <View style={{ flex: 1, height: 1, backgroundColor: s.line }} />
    </View>
  );
}

export function AuthSwitch({
  prompt,
  actionLabel,
  disabled,
  onPress,
}: {
  prompt: string;
  actionLabel: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const s = useStyle();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        flexWrap: 'wrap',
        gap: 5,
      }}
    >
      <Label style={{ fontSize: 14, color: s.muted }}>{prompt}</Label>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={actionLabel}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => ({
          minHeight: 44,
          justifyContent: 'center',
          opacity: disabled ? 0.45 : pressed ? 0.65 : 1,
        })}
      >
        <Label style={{ fontSize: 14, fontWeight: '700', color: s.inkAccent }}>
          {actionLabel}
        </Label>
      </Pressable>
    </View>
  );
}

export function AuthError({ message }: { message: string }) {
  const s = useStyle();
  if (!message) return null;
  return (
    <Text
      accessibilityRole="alert"
      style={{
        color: s.dark ? '#ffb4ab' : '#a12d29',
        fontSize: 13,
        textAlign: 'center',
        paddingHorizontal: 8,
      }}
    >
      {message}
    </Text>
  );
}
