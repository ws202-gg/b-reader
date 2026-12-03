import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import type { ReaderAccount } from '../../../shared/reader';
import { accountApi, ApiError } from '../api/reader';
import { describeRequestError } from '../api/errors';
import { useStyle } from '../theme/theme';
import { Button, Icon, Label, Row } from '../ui/elements';
import { Sheet } from '../ui/store';
import { AccountField, AuthError, AuthShell, PasswordToggle } from './auth-fields';

export function AccountScreen({ account, onChanged, back }: {
  account: ReaderAccount;
  onChanged: () => void;
  back: () => void;
}) {
  const s = useStyle(), { t } = s;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [changing, setChanging] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [visible, setVisible] = useState(false);
  const lock = useRef(false);

  async function logout() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await accountApi.logout();
      onChanged();
    } catch (e) {
      setError(describeRequestError(e, t));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function changePassword() {
    if (lock.current || currentPassword.length < 8 || newPassword.length < 8) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await accountApi.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setChanging(false);
      setNotice(t.passwordChanged);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 401 ? t.invalidLogin : describeRequestError(e, t));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function deleteAccount() {
    if (lock.current || deletePassword.length < 8) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await accountApi.deleteAccount(deletePassword);
      setDeleting(false);
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError && e.status === 401 ? t.invalidLogin : describeRequestError(e, t));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title={t.account}
      subtitle={account.preview ? t.previewAccount : undefined}
      icon="profile"
      onBack={back}
      disabled={busy}
    >
      <View style={{ gap: 12 }}>
        {[
          { icon: 'mail' as const, label: t.email, value: account.email },
          { icon: 'phone' as const, label: t.phone, value: account.phone },
        ].map((item) => (
          <View
            key={item.label}
            style={{
              backgroundColor: s.wash,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: s.line,
              boxShadow: s.insetShadow,
              paddingHorizontal: 14,
              paddingVertical: 12,
              gap: 4,
            }}
          >
            <Label style={{ fontSize: 12, color: s.muted, fontWeight: '600' }}>{item.label}</Label>
            <Row style={{ flexWrap: 'nowrap', gap: 10 }}>
              <Icon name={item.icon} size={17} color={s.inkAccent} />
              <Label style={{ fontSize: 15, fontWeight: '600', flex: 1 }}>{item.value}</Label>
            </Row>
          </View>
        ))}
      </View>
      {!!notice && (
        <Text accessibilityLiveRegion="polite" style={{ color: s.inkAccent, textAlign: 'center', fontSize: 13 }}>
          {notice}
        </Text>
      )}
      {!changing && !deleting && <AuthError message={error} />}
      <Button active label={busy ? t.working : t.signOut} disabled={busy} onPress={logout} />
      <Button
        label={t.changePassword}
        disabled={busy}
        onPress={() => {
          setError('');
          setNotice('');
          setChanging(true);
        }}
      />
      <Button
        label={t.deleteAccount}
        disabled={busy}
        onPress={() => {
          setError('');
          setNotice('');
          setDeletePassword('');
          setDeleting(true);
        }}
      />
      <Button label={t.returnBack} disabled={busy} onPress={back} />

      {changing && (
        <Sheet close={() => !busy && setChanging(false)}>
          <Label style={{ fontSize: 20, fontWeight: '700' }}>{t.changePassword}</Label>
          <AccountField
            label={t.currentPassword}
            icon="lock"
            value={currentPassword}
            onChangeText={v => { setCurrentPassword(v); setError(''); }}
            action={<PasswordToggle visible={visible} disabled={busy} onPress={() => setVisible(!visible)} />}
            secureTextEntry={!visible}
            autoCapitalize="none"
            maxLength={128}
            editable={!busy}
          />
          <AccountField
            label={t.newPassword}
            icon="lock"
            value={newPassword}
            onChangeText={v => { setNewPassword(v); setError(''); }}
            secureTextEntry={!visible}
            autoCapitalize="none"
            hint={t.passwordHint}
            maxLength={128}
            editable={!busy}
          />
          <AuthError message={error} />
          <Button
            active
            label={busy ? t.working : t.save}
            disabled={busy || currentPassword.length < 8 || newPassword.length < 8}
            onPress={changePassword}
          />
          <Button label={t.cancel} disabled={busy} onPress={() => setChanging(false)} />
        </Sheet>
      )}

      {deleting && (
        <Sheet close={() => !busy && setDeleting(false)} center>
          <Label style={{ fontSize: 20, fontWeight: '700' }}>{t.deleteAccount}</Label>
          <Label style={{ color: s.muted, lineHeight: 21 }}>{t.deleteAccountHint}</Label>
          <AccountField
            label={t.password}
            icon="lock"
            value={deletePassword}
            onChangeText={v => { setDeletePassword(v); setError(''); }}
            secureTextEntry
            autoCapitalize="none"
            maxLength={128}
            editable={!busy}
          />
          <AuthError message={error} />
          <Button
            active
            label={busy ? t.working : t.deleteAccount}
            disabled={busy || deletePassword.length < 8}
            onPress={deleteAccount}
          />
          <Button label={t.cancel} disabled={busy} onPress={() => setDeleting(false)} />
        </Sheet>
      )}
    </AuthShell>
  );
}
