import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStyle } from '../theme/theme';
import { Button, Icon, Label, Row, type IconName } from './elements';
import { ToolButton } from '../features/profile';


export function Bar({
  title,
  back,
  children,
  gap = 4,
  surface,
}: {
  title?: string;
  back: () => void;
  children?: ReactNode;
  gap?: number;
  surface?: boolean;
}) {
  const s = useStyle();
  return (
    <Row style={{ flexWrap: 'nowrap', gap }}>
      <ToolButton icon="arrow" label={s.t.back} onPress={back} surface={surface} />
      <Label lines={2} style={{ flex: 1, fontWeight: '700', fontSize: 20 }}>
        {title}
      </Label>
      {children}
    </Row>
  );
}

export function Pill({
  label,
  selected,
  press,
}: {
  label: string;
  selected: boolean;
  press: () => void;
}) {
  const s = useStyle();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={press}
      style={{
        paddingHorizontal: 14,
        paddingVertical: 7,
        backgroundColor: selected ? s.accent : s.surface,
        borderWidth: 1,
        borderColor: s.edge,
        minHeight: 44,
        justifyContent: 'center',
        boxShadow: s.controlShadow,
        borderRadius: 30,
      }}
    >
      <Label style={{ fontSize: 13, fontWeight: '600', color: selected ? s.onAccent : s.inkAccent }}>
        {label}
      </Label>
    </Pressable>
  );
}

export function Sheet({
  children,
  close,
  center = false,
}: {
  children: ReactNode;
  close: () => void;
  center?: boolean;
}) {
  const s = useStyle(),
    insets = useSafeAreaInsets();
  return (
    <Modal transparent visible animationType="fade" onRequestClose={close}>
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: center ? 'center' : 'flex-end',
          backgroundColor: '#13182199',
          paddingHorizontal: center ? 26 : 0,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={s.t.close}
          onPress={close}
          style={{ position: 'absolute', inset: 0 }}
        />
        <View
          accessibilityViewIsModal
          style={{
            width: '100%',
            maxWidth: center ? 360 : 560,
            maxHeight: '90%',
            backgroundColor: s.surface,
            borderWidth: 1,
            borderColor: s.edge,
            boxShadow: s.shadow,
            borderTopLeftRadius: 34,
            borderTopRightRadius: 34,
            borderBottomLeftRadius: center ? 30 : 0,
            borderBottomRightRadius: center ? 30 : 0,
          }}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 24, paddingBottom: Math.max(24, insets.bottom), gap: 16 }}
          >
            {!center && (
              <View
                style={{
                  alignSelf: 'center',
                  width: 40,
                  height: 4,
                  borderRadius: 8,
                  backgroundColor: s.line,
                }}
              />
            )}
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function Success({
  icon,
  title,
  message,
  close,
  action,
  label,
  secondary,
}: {
  icon: IconName;
  title: string;
  message: string;
  close: () => void;
  action: () => void;
  label: string;
  secondary?: string;
}) {
  const s = useStyle();
  return (
    <Sheet close={close} center>
      <View
        style={{
          width: 112,
          height: 112,
          borderRadius: 56,
          alignSelf: 'center',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: s.banner,
          borderWidth: 1,
          borderColor: s.edge,
          boxShadow: s.controlShadow,
          marginVertical: 12,
        }}
      >
        <View
          style={{
            width: 82,
            height: 82,
            borderRadius: 41,
            backgroundColor: s.accent,
            boxShadow: s.controlShadow,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={icon} color={s.onAccent} size={36} />
        </View>
      </View>
      <Label style={{ fontWeight: '700', textAlign: 'center', fontSize: 22, color: s.inkAccent }}>
        {title}
      </Label>
      <Label style={{ textAlign: 'center', lineHeight: 22 }}>{message}</Label>
      <Button label={label} active onPress={action} />
      {secondary && <Button label={secondary} onPress={close} />}
    </Sheet>
  );
}

export function Range({
  label,
  min,
  max,
  value,
  step = 1,
  change,
  display,
}: {
  label: string;
  min: number;
  max: number;
  value: number;
  step?: number;
  change: (n: number) => void;
  display?: string;
}) {
  const s = useStyle(),
    track = useRef<ComponentRef<typeof View>>(null),
    left = useRef(0),
    [width, setWidth] = useState(1);
  const fraction = max === min ? 0 : (value - min) / (max - min);
  function select(x: number) {
    change(Math.min(max, Math.max(min, min + step * Math.round(((x / width) * (max - min)) / step))));
  }
  return (
    <View style={{ gap: 3 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Label style={{ fontWeight: '600' }}>{label}</Label>
        <Label style={{ color: s.inkAccent }}>{display ?? value}</Label>
      </Row>
      <View
        ref={track}
        accessible
        accessibilityLabel={label}
        accessibilityRole="adjustable"
        accessibilityValue={{ min, max, now: value }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) =>
          change(
            Math.max(
              min,
              Math.min(max, value + (e.nativeEvent.actionName === 'increment' ? step : -step)),
            ),
          )
        }
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => {
          const x = e.nativeEvent.pageX;
          track.current?.measureInWindow((l) => {
            left.current = l;
            select(x - l);
          });
        }}
        onResponderMove={(e) => select(e.nativeEvent.pageX - left.current)}
        style={{ height: 36, justifyContent: 'center' }}
      >
        <View
          pointerEvents="none"
          style={{
            height: 6,
            backgroundColor: s.line,
            borderRadius: 8,
            boxShadow: s.insetShadow,
          }}
        >
          <View
            style={{
              width: `${fraction * 100}%`,
              height: 6,
              backgroundColor: s.accent,
              borderRadius: 8,
            }}
          />
          <View
            style={{
              position: 'absolute',
              left: fraction * Math.max(0, width - 22),
              top: -8,
              width: 22,
              height: 22,
              borderRadius: 11,
              borderWidth: 2.5,
              borderColor: s.accent,
              boxShadow: s.controlShadow,
              backgroundColor: s.surface,
            }}
          />
        </View>
      </View>
    </View>
  );
}
