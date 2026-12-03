import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import type { RegistrationChallenge } from '../../../shared/reader';
import { accountApi, ApiError } from '../api/reader';
import { useStyle } from '../theme/theme';
import { Button, Label } from '../ui/elements';
import { SoftPressable } from '../ui/soft-pressable';
import {
  AccountField,
  AuthDivider,
  AuthError,
  AuthShell,
  AuthSwitch,
  PasswordToggle,
  normalizePhone,
} from './auth-fields';

export function LoginScreen({ onChanged, register, back, tour }: {
  onChanged: () => void;
  register: () => void;
  back: () => void;
  tour?: () => void;
}) {
  const s = useStyle(), { t } = s;
  const [identity, setIdentity] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>('login');
  const [challenge, setChallenge] = useState<RegistrationChallenge>();
  const [emailCode, setEmailCode] = useState('');
  const [smsCode, setSmsCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const lock = useRef(false);

  const normalizedIdentity = identity.includes('@') ? identity.trim() : normalizePhone(identity);
  const resetReady =
    !!challenge &&
    /^\d{6}$/.test(emailCode) &&
    /^\d{6}$/.test(smsCode) &&
    newPassword.length >= 8 &&
    newPassword.length <= 128;

  async function login() {
    if (lock.current || !identity.trim() || !password) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await accountApi.login(normalizedIdentity, password);
      onChanged();
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      setError(status === 429 ? t.limited : status === 400 || status === 401 ? t.invalidLogin : t.failed);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function requestReset() {
    if (lock.current || !identity.trim()) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const next = await accountApi.forgotPassword(normalizedIdentity);
      setChallenge(next);
      setEmailCode('');
      setSmsCode('');
      setNewPassword('');
      setMode('reset');
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      setError(status === 429 ? t.limited : status === 503 ? t.deliveryFailed : status === 400 ? t.invalidSignup : t.failed);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function confirmReset() {
    if (lock.current || !challenge || !resetReady) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await accountApi.resetPassword(challenge.id, emailCode, smsCode, newPassword);
      setChallenge(undefined);
      setPassword('');
      setMode('login');
      setNotice(t.passwordResetDone);
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      setError(status === 429 ? t.limited : status === 400 ? t.invalidCode : t.failed);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  if (mode !== 'login') {
    return (
      <AuthShell
        title={t.resetPassword}
        subtitle={mode === 'reset' && challenge ? (challenge.preview ? t.terminalHint : t.codeHint) : t.resetPasswordHint}
        icon="lock"
        onBack={() => {
          if (!busy) {
            setError('');
            setMode(mode === 'reset' ? 'forgot' : 'login');
          }
        }}
        onTour={tour}
        disabled={busy}
      >
        {mode === 'forgot' ? (
          <View style={{ gap: 14 }}>
            <AccountField
              label={t.identity}
              icon="mail"
              value={identity}
              onChangeText={value => { setIdentity(value); setError(''); }}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              maxLength={254}
              editable={!busy}
              onSubmitEditing={requestReset}
            />
            <AuthError message={error} />
            <Button active label={busy ? t.working : t.getCodes} disabled={busy || !identity.trim()} onPress={requestReset} />
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            {challenge?.preview && (
              <Label style={{ color: s.muted, fontSize: 13, textAlign: 'center' }}>
                #{challenge.id.slice(0, 8)}
              </Label>
            )}
            <AccountField
              label={t.emailCode}
              icon="mail"
              placeholder="000000"
              value={emailCode}
              onChangeText={v => { setEmailCode(v.replace(/\D/g, '').slice(0, 6)); setError(''); }}
              keyboardType="number-pad"
              maxLength={6}
              editable={!busy}
            />
            <AccountField
              label={t.phoneCode}
              icon="phone"
              placeholder="000000"
              value={smsCode}
              onChangeText={v => { setSmsCode(v.replace(/\D/g, '').slice(0, 6)); setError(''); }}
              keyboardType="number-pad"
              maxLength={6}
              editable={!busy}
            />
            <AccountField
              label={t.newPassword}
              icon="lock"
              value={newPassword}
              onChangeText={v => { setNewPassword(v); setError(''); }}
              action={<PasswordToggle visible={visible} disabled={busy} onPress={() => setVisible(!visible)} />}
              secureTextEntry={!visible}
              autoCapitalize="none"
              autoCorrect={false}
              hint={t.passwordHint}
              maxLength={128}
              editable={!busy}
              onSubmitEditing={confirmReset}
            />
            <AuthError message={error} />
            <Button active label={busy ? t.working : t.resetPassword} disabled={busy || !resetReady} onPress={confirmReset} />
          </View>
        )}
        <Button label={t.cancel} disabled={busy} onPress={() => { setError(''); setMode('login'); }} />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={t.signIn}
      subtitle={t.loginIntro}
      icon="book"
      onBack={back}
      onTour={tour}
      disabled={busy}
    >
      {!!notice && (
        <Text accessibilityLiveRegion="polite" style={{ color: s.inkAccent, fontSize: 13, textAlign: 'center' }}>
          {notice}
        </Text>
      )}
      <View style={{ gap: 14 }}>
        <AccountField
          label={t.identity}
          icon="mail"
          value={identity}
          onChangeText={value => { setIdentity(value); setError(''); }}
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="username"
          autoComplete="username"
          keyboardType="email-address"
          maxLength={254}
          editable={!busy}
        />
        <AccountField
          label={t.password}
          icon="lock"
          value={password}
          onChangeText={value => { setPassword(value); setError(''); }}
          action={<PasswordToggle visible={visible} disabled={busy} onPress={() => setVisible(!visible)} />}
          secureTextEntry={!visible}
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="password"
          autoComplete="current-password"
          maxLength={128}
          editable={!busy}
          returnKeyType="go"
          onSubmitEditing={login}
        />
      </View>
      <SoftPressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => { setError(''); setNotice(''); setMode('forgot'); }}
        style={{ alignSelf: 'flex-end', paddingVertical: 6 }}
      >
        <Label style={{ color: s.inkAccent, fontSize: 13, fontWeight: '600' }}>{t.forgotPassword}</Label>
      </SoftPressable>
      <AuthError message={error} />
      <Button
        active
        label={busy ? t.working : t.signIn}
        disabled={busy || !identity.trim() || !password}
        onPress={login}
      />
      <AuthDivider />
      <Button icon="userCircle" label={t.stayGuest} disabled={busy} onPress={back} />
      <AuthSwitch prompt={t.noAccount} actionLabel={t.signUp} disabled={busy} onPress={register} />
    </AuthShell>
  );
}
