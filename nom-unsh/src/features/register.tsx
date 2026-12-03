import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import type { RegistrationChallenge } from '../../../shared/reader';
import { accountApi, ApiError } from '../api/reader';
import { useStyle } from '../theme/theme';
import { Button, Label } from '../ui/elements';
import {
  AccountField,
  AuthDivider,
  AuthError,
  AuthShell,
  AuthSwitch,
  PasswordToggle,
  normalizePhone,
} from './auth-fields';

export function RegisterScreen({ onChanged, login, back, tour }: {
  onChanged: () => void;
  login: () => void;
  back: () => void;
  tour?: () => void;
}) {
  const s = useStyle(), { t } = s;
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [visible, setVisible] = useState(false);
  const [challenge, setChallenge] = useState<RegistrationChallenge>();
  const [emailCode, setEmailCode] = useState('');
  const [smsCode, setSmsCode] = useState('');
  const [renewed, setRenewed] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => { if (!cooldown) return; const timer = setTimeout(() => setCooldown(n => n - 1), 1000); return () => clearTimeout(timer); }, [cooldown]);
  const phoneNumber = normalizePhone(phone);
  const emailError = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? '' : t.invalidEmail;
  const phoneError = /^\+[1-9]\d{7,14}$/.test(phoneNumber) ? '' : t.phoneHint;
  const passwordError = password.length >= 8 && password.length <= 128 ? '' : t.invalidPassword;
  const repeatError = repeat === password ? '' : t.passwordMismatch;
  const codesReady = /^\d{6}$/.test(emailCode) && /^\d{6}$/.test(smsCode);

  function update(set: (value: string) => void, value: string) {
    set(value);
    setError('');
  }

  async function submit(action: 'register' | 'confirm' | 'resend') {
    if (lock.current || (action === 'resend' && cooldown > 0)) return;
    setError('');
    if (action === 'register') {
      setAttempted(true);
      if (emailError || phoneError || passwordError || repeatError) return;
    }
    if (action === 'confirm' && (!challenge || !codesReady)) return;
    lock.current = true;
    setBusy(true);
    try {
      if (action === 'confirm' && challenge) {
        await accountApi.confirm(challenge.id, emailCode, smsCode);
        onChanged();
      } else {
        setRenewed(false);
        const next = await accountApi.register(email.trim(), phoneNumber, password);
        setChallenge(next);
        setCooldown(30);
        setEmailCode('');
        setSmsCode('');
        setVisible(false);
        setAttempted(false);
        setRenewed(action === 'resend');
      }
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      let message = t.failed;
      if (status === 429) message = t.limited;
      else if (status === 503) message = t.deliveryFailed;
      else if (status === 409) message = t.duplicate;
      else if (status === 400) message = action === 'confirm' ? t.invalidCode : t.invalidSignup;
      setError(message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function edit() {
    if (lock.current) return;
    setChallenge(undefined);
    setEmailCode('');
    setSmsCode('');
    setVisible(false);
    setAttempted(false);
    setError('');
    setRenewed(false);
  }

  return (
    <AuthShell
      title={challenge ? t.verify : t.signUp}
      subtitle={challenge ? (challenge.preview ? t.terminalHint : t.codeHint) : t.keepLibrary}
      icon={challenge ? 'lock' : 'userCircle'}
      onBack={back}
      onTour={tour}
      disabled={busy}
    >
      <Label style={{ color: s.inkAccent, fontSize: 13, fontWeight: '600' }}>{challenge ? t.codeStep : t.registerStep}</Label>
      {!challenge && <Label style={{ color: s.muted, fontSize: 13, lineHeight: 20 }}>{t.accountPrivacy}</Label>}
      {challenge ? (
        <View style={{ gap: 14 }}>
          {challenge.preview && (
            <Label style={{ color: s.muted, fontSize: 13, textAlign: 'center' }}>
              #{challenge.id.slice(0, 8)}
            </Label>
          )}
          {renewed && (
            <Text
              accessibilityLiveRegion="polite"
              style={{ color: s.inkAccent, fontSize: 13, textAlign: 'center' }}
            >
              {t.codesRenewed}
            </Text>
          )}
          <AccountField
            label={t.emailCode}
            icon="mail"
            placeholder="000000"
            hint={email.trim()}
            value={emailCode}
            onChangeText={value => update(setEmailCode, value.replace(/\D/g, '').slice(0, 6))}
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            keyboardType="number-pad"
            editable={!busy}
            maxLength={6}
          />
          <AccountField
            label={t.phoneCode}
            icon="phone"
            placeholder="000000"
            hint={phoneNumber}
            value={smsCode}
            onChangeText={value => update(setSmsCode, value.replace(/\D/g, '').slice(0, 6))}
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            keyboardType="number-pad"
            editable={!busy}
            maxLength={6}
            onSubmitEditing={() => submit('confirm')}
          />
        </View>
      ) : (
        <View style={{ gap: 14 }}>
          <AccountField
            label={t.email}
            icon="mail"
            value={email}
            onChangeText={value => update(setEmail, value)}
            error={attempted ? emailError : ''}
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="emailAddress"
          autoComplete="email"
            keyboardType="email-address"
            maxLength={254}
            editable={!busy}
          />
          <AccountField
            label={t.phone}
            icon="phone"
            value={phone}
            placeholder="9911 2233"
            hint={t.phoneHint}
            error={attempted ? phoneError : ''}
            onChangeText={value => update(setPhone, value)}
            keyboardType="phone-pad"
            autoComplete="tel"
            editable={!busy}
          />
          <AccountField
            label={t.password}
            icon="lock"
            value={password}
            action={<PasswordToggle visible={visible} disabled={busy} onPress={() => setVisible(!visible)} />}
            onChangeText={value => update(setPassword, value)}
            hint={t.passwordAdvice}
            error={attempted ? passwordError : ''}
            secureTextEntry={!visible}
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="newPassword"
            autoComplete="new-password"
            maxLength={128}
            editable={!busy}
          />
          <AccountField
            label={t.confirmPassword}
            icon="lock"
            value={repeat}
            action={<PasswordToggle visible={visible} disabled={busy} onPress={() => setVisible(!visible)} />}
            error={attempted ? repeatError : ''}
            onChangeText={value => update(setRepeat, value)}
            textContentType="newPassword"
            autoComplete="new-password"
            secureTextEntry={!visible}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={128}
            editable={!busy}
            onSubmitEditing={() => submit('register')}
          />
        </View>
      )}
      <AuthError message={error} />
      <Button
        active
        label={busy ? t.working : challenge ? t.verify : t.getCodes}
        disabled={busy || (!!challenge && !codesReady)}
        onPress={() => submit(challenge ? 'confirm' : 'register')}
      />
      <AuthDivider />
      {challenge ? (
        <View style={{ gap: 10 }}>
          <Button label={cooldown ? `${t.resendWait} ${cooldown}s` : t.resend} disabled={busy || cooldown > 0} onPress={() => submit('resend')} />
          <Button label={t.editDetails} disabled={busy} onPress={edit} />
          <Button icon="userCircle" label={t.stayGuest} disabled={busy} onPress={back} />
        </View>
      ) : (
        <>
          <Button icon="userCircle" label={t.stayGuest} disabled={busy} onPress={back} />
          <AuthSwitch prompt={t.haveAccount} actionLabel={t.signIn} disabled={busy} onPress={login} />
        </>
      )}
    </AuthShell>
  );
}
