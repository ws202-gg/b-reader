import { useEffect, useState } from 'react';
import { ScrollView, View, type ViewStyle } from 'react-native';
import type { Preferences } from '../../../shared/reader';
import { brand, contrast, useStyle } from '../theme/theme';
import { Button, Field, Icon, Label, Row } from '../ui/elements';
import { SoftPressable } from '../ui/soft-pressable';

const colors = [
  { name: 'colorBlue', value: brand.blue },
  { name: 'colorCoral', value: '#cc5146' },
  { name: 'colorPurple', value: '#65519a' },
  { name: 'colorMint', value: '#3aaf95' },
  { name: 'colorOrange', value: '#c76b35' },
  { name: 'colorPink', value: '#cc438e' },
] as const;

export function Settings({ update }: { update: (p: Partial<Preferences>) => void }) {
  const s = useStyle(), { p, t } = s;
  const [color, setColor] = useState(p.accentColor ?? '');
  const [customOpen, setCustomOpen] = useState(false);
  const valid = /^#[0-9a-f]{6}$/i.test(color);
  const selectedColor = (p.accentColor ?? brand.blue).toLowerCase();
  const customSelected = !!p.accentColor && !colors.some(item => item.value === selectedColor);

  useEffect(() => {
    setColor(p.accentColor ?? '');
  }, [p.accentColor]);

  const panel: ViewStyle = {
    padding: 18,
    borderRadius: 16,
    backgroundColor: s.surface,
    borderWidth: 1,
    borderColor: s.edge,
    boxShadow: s.shadow,
    gap: 14,
  };

  return (
    <View style={{ width: '100%', maxWidth: 580, alignSelf: 'center', gap: 24 }}>
      <View style={{ gap: 12 }}>
        <Label style={{ fontWeight: '700', fontSize: 22 }}>{t.appearance}</Label>
        <View style={panel}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Label style={{ color: s.muted, fontWeight: '600' }}>{t.accentColor}</Label>
            <SoftPressable
              accessibilityRole="button"
              accessibilityLabel={t.defaultColor}
              accessibilityState={{ selected: !p.accentColor }}
              onPress={() => {
                setColor('');
                update({ accentColor: undefined });
              }}
              style={{ minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' }}
            >
              <Label style={{ color: s.inkAccent, fontWeight: '600' }}>{t.defaultColor}</Label>
            </SoftPressable>
          </Row>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6, paddingVertical: 5 }}>
            {colors.map(item => {
              const selected = selectedColor === item.value;
              return (
                <SoftPressable
                  key={item.name}
                  accessibilityRole="radio"
                  accessibilityLabel={t[item.name]}
                  accessibilityState={{ checked: selected }}
                  aria-checked={selected}
                  onPress={() => update({ accentColor: item.value })}
                  style={{
                    width: 44, height: 44, borderRadius: 22,
                    alignItems: 'center', justifyContent: 'center',
                    borderWidth: 2, borderColor: selected ? s.inkAccent : 'transparent',
                  }}
                >
                  <View style={{
                    width: 32, height: 32, borderRadius: 16,
                    backgroundColor: item.value, boxShadow: s.controlShadow,
                    alignItems: 'center', justifyContent: 'center',
                  }}>
                    {selected && <Icon name="check" color={contrast(item.value)} size={16} />}
                  </View>
                </SoftPressable>
              );
            })}
          </ScrollView>
          <SoftPressable
            accessibilityRole="button"
            accessibilityState={{ expanded: customOpen, selected: customSelected }}
            aria-expanded={customOpen}
            onPress={() => setCustomOpen(!customOpen)}
            style={{ minHeight: 44, flexDirection: 'row', gap: 10, alignItems: 'center' }}
          >
            {customSelected && (
              <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: selectedColor,
                borderWidth: 1, borderColor: s.line }} />
            )}
            <Label style={{ flex: 1, color: s.muted }}>{t.custom}</Label>
            <View style={{ transform: [{ rotate: customOpen ? '90deg' : '0deg' }] }}>
              <Icon name="next" color={s.muted} size={16} />
            </View>
          </SoftPressable>
          {customOpen && (
            <View style={{ gap: 10 }}>
              <Row style={{ flexWrap: 'nowrap' }}>
                <Field
                  value={color}
                  accessibilityLabel={t.custom}
                  placeholder={brand.blue.toUpperCase()}
                  maxLength={7}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  onChangeText={setColor}
                  style={{ flex: 1, minWidth: 0 }}
                  onSubmitEditing={() => {
                    if (valid) update({ accentColor: color.toLowerCase() });
                  }}
                />
                <Button active label={t.apply}
                  disabled={!valid || color.toLowerCase() === selectedColor}
                  onPress={() => update({ accentColor: color.toLowerCase() })} />
              </Row>
              <Label style={{ color: s.muted, fontSize: 13 }}>{t.hexColorHint}</Label>
            </View>
          )}
        </View>
      </View>
      <View style={panel}>
        <Label style={{ fontWeight: '600', fontSize: 20 }}>{t.mode}</Label>
        <Row style={{ gap: 24, paddingVertical: 6 }}>
          {(['light', 'dark'] as const).map(value => {
            const selected = s.dark === (value === 'dark');
            return (
              <SoftPressable
                key={value}
                accessibilityRole="radio"
                accessibilityLabel={t[value]}
                accessibilityState={{ checked: selected }}
                aria-checked={selected}
                onPress={() => update({ mode: value })}
                style={{ minWidth: 88, alignItems: 'center', gap: 10, paddingVertical: 4 }}
              >
                <View style={{
                  width: 62, height: 62, borderRadius: 31,
                  alignItems: 'center', justifyContent: 'center',
                  borderWidth: 2, borderColor: selected ? s.inkAccent : 'transparent',
                }}>
                  <View style={{
                    width: 50, height: 50, borderRadius: 25,
                    backgroundColor: s.chip, boxShadow: s.controlShadow,
                    alignItems: 'center', justifyContent: 'center',
                  }}>
                    {value === 'light' ? (
                      <Icon name="sun" color={s.text} size={26} />
                    ) : (
                      <View style={{
                        width: 24, height: 24, borderRadius: 12,
                        borderWidth: 2, borderColor: s.text, overflow: 'hidden',
                      }}>
                        <View style={{ width: '50%', height: '100%', backgroundColor: s.text }} />
                      </View>
                    )}
                  </View>
                </View>
                <Label style={{ color: selected ? s.text : s.muted, fontWeight: selected ? '700' : '500' }}>
                  {t[value]}
                </Label>
              </SoftPressable>
            );
          })}
        </Row>
      </View>
      <View style={panel}>
        <Label style={{ fontWeight: '600', fontSize: 20 }}>{t.language}</Label>
        <Row style={{ gap: 10 }}>
          {(['mn', 'en'] as const).map(value => (
            <Button key={value} label={value === 'mn' ? 'Монгол' : 'English'}
              active={p.lang === value} onPress={() => update({ lang: value })} />
          ))}
        </Row>
      </View>
    </View>
  );
}
