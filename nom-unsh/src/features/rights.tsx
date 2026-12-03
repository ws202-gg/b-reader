import { Pressable, View } from 'react-native';
import { useStyle } from '../theme/theme';
import { Icon, Label } from '../ui/elements';
export function Rights({
  checked,
  set,
  disabled = false,
}: {
  checked: boolean;
  set: (v: boolean) => void;
  disabled?: boolean;
}) {
  const s = useStyle();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      aria-checked={checked}
      disabled={disabled}
      onPress={() => set(!checked)}
      style={{
        paddingVertical: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 8,
          backgroundColor: checked ? s.accent : s.wash,
          borderWidth: 1,
          borderColor: checked ? s.accent : s.line,
          boxShadow: checked ? s.controlShadow : s.insetShadow,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {checked && <Icon name="check" size={14} color={s.onAccent} />}
      </View>
      <Label style={{ color: s.text, flex: 1, lineHeight: 20 }}>
        {s.t.rights}
      </Label>
    </Pressable>
  );
}
