import { View } from 'react-native';
import { useStyle } from '../theme/theme';
import { Icon, Label, type IconName } from '../ui/elements';
import { SoftPressable } from '../ui/soft-pressable';

export function ImportHub({ upload, write, busy }: {
  upload: () => void; write: () => void; busy: boolean;
}) {
  const s = useStyle(), { t } = s;
  const actions: { icon: IconName; title: string; hint: string; press: () => void }[] = [
    { icon: 'file', title: t.upload, hint: 'PDF · EPUB', press: upload },
    { icon: 'text', title: t.write, hint: t.writeHint, press: write },
  ];
  return <View style={{ gap: 22, paddingTop: 8 }}>
    {actions.map(action => <SoftPressable key={action.icon} accessibilityRole="button"
      accessibilityLabel={action.title} disabled={busy} onPress={action.press}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 96, padding: 18, backgroundColor: s.surface, borderWidth: 1, borderColor: s.edge, borderRadius: 22, opacity: busy ? .5 : 1 }}>
      <View style={{ width: 50, height: 50, borderRadius: 16, backgroundColor: s.wash,
        alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={action.icon} size={25} color={s.inkAccent} />
      </View>
      <View style={{ flex: 1, gap: 6 }}>
        <Label style={{ fontSize: 19, fontWeight: '500' }}>{action.title}</Label>
        <Label style={{ fontSize: 13, color: s.muted }}>{action.hint}</Label>
      </View>
      <Icon name="next" size={17} color={s.muted} />
    </SoftPressable>)}
  </View>;
}
