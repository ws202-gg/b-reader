import { createContext, useContext } from 'react';
import { Platform } from 'react-native';
import type { Preferences } from '../../../shared/reader';
import mn from '../i18n/mn';
import en from '../i18n/en';
// Shared brand colors for onboarding and the rest of the app.
export const brand = {
  blue: '#087ac0',
  pale: '#eaf6ff',
  ink: '#172b40',
  muted: '#607589',
  white: '#ffffff',
};
export const defaults: Preferences = {
  theme: 'editorial',
  mode: 'system',
  lang: 'mn',
  size: 19,
  spacing: 1.6,
  font: 'serif',
  align: 'left',
};
export const serif = Platform.OS === 'android' ? 'serif' : 'Georgia';
export function contrast(hex: string) {
  const channels = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2] > 0.179
    ? '#151613'
    : '#ffffff';
}
export function appearance(p: Preferences, system: string | null | undefined, reduceMotion = true) {
  const dark = p.mode === 'dark' || (p.mode === 'system' && system === 'dark');
  const accent = p.accentColor ?? (dark ? '#64bbf2' : brand.blue);
  const onAccent = p.accentColor ? contrast(accent) : dark ? '#102436' : brand.white;
  const inkAccent = contrast(accent) === (dark ? '#151613' : '#ffffff') ? accent : (dark ? '#64bbf2' : brand.blue);
  // Airy blue surfaces match the welcome tour; dark mode uses the same cool palette.
  const shadow = undefined;
  const controlShadow = undefined;
  const insetShadow = undefined;
  return {
    p,
    reduceMotion,
    t: p.lang === 'mn' ? mn : en,
    dark,
    accent,
    onAccent,
    inkAccent,
    shadow,
    controlShadow,
    insetShadow,
    navShadow: dark ? '0 6px 24px #00000030' : '0 6px 24px #175f9620',
    nav: dark ? '#182e40' : '#ffffff',
    navActive: dark ? '#244760' : '#dcefff',
    edge: dark ? '#2e4c63' : '#d6e9f7',
    mint: dark ? '#183b3d' : '#e7f5f1',
    peach: dark ? '#3a332e' : '#fff3e8',
    banner: dark ? '#213e54' : '#dcefff',
    wash: dark ? '#142b3e' : brand.pale,
    paper: dark ? '#102131' : brand.white,
    surface: dark ? '#182e40' : brand.white,
    text: dark ? '#eaf4fc' : brand.ink,
    muted: dark ? '#a6bfd2' : brand.muted,
    chip: dark ? '#213e54' : brand.pale,
    line: dark ? '#2a465b' : '#d6e9f7',
  };
}
export const Appearance = createContext(appearance(defaults, 'light'));
export const useStyle = () => useContext(Appearance);
