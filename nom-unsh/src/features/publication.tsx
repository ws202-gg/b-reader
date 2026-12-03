import { View } from 'react-native';
import type { Book, PublicationRights } from '../../../shared/reader';
import { useStyle } from '../theme/theme';
import { Button, Field, Icon, Label, Row } from '../ui/elements';
import { Rights } from './rights';
export type RightsInput = PublicationRights & { confirmed: boolean };
export const emptyRights: RightsInput = { basis: 'author', note: '', confirmed: false };
export const canSubmitPublication = (value: RightsInput) => value.confirmed && value.note.trim().length >= 10;
export function PublicationFields({ value, change, disabled = false }: {
  value: RightsInput; change: (value: RightsInput) => void; disabled?: boolean;
}) {
  const s = useStyle(), { t } = s;
  return <View style={{ gap: 12 }}>
    <Label style={{ color: s.muted, lineHeight: 21 }}>{t.reviewExplanation}</Label>
    <Label style={{ fontWeight: '600' }}>{t.rightsBasis}</Label>
    <Row>{(['author', 'permission', 'public-domain'] as const).map((basis, i) =>
      <Button key={basis} compact label={[t.rightsAuthor, t.rightsPermission, t.rightsPublicDomain][i]}
        active={basis === value.basis} disabled={disabled} onPress={() => change({ ...value, basis, confirmed: false })} />)}</Row>
    <Label style={{ fontWeight: '600' }}>{t.rightsEvidence}</Label>
    <Field multiline accessibilityLabel={t.rightsEvidence} placeholder={t.rightsEvidenceHint}
      value={value.note} maxLength={2000} editable={!disabled} style={{ minHeight: 100, textAlignVertical: 'top' }}
      onChangeText={note => change({ ...value, note })} />
    <Rights checked={value.confirmed} set={confirmed => change({ ...value, confirmed })} disabled={disabled} />
  </View>;
}
export function PublicationStatus({ book }: { book: Book }) {
  const s = useStyle(), { t } = s;
  if (!book.mine || !book.approvalStatus || book.approvalStatus === 'draft') return null;
  const pending = book.approvalStatus === 'pending', rejected = book.approvalStatus === 'rejected';
  return <View style={{ backgroundColor: s.wash, borderColor: s.edge, borderWidth: 1, borderRadius: 16, padding: 16, gap: 8 }}>
    <Row><Icon name={pending ? 'mail' : rejected ? 'chat' : 'circleCheck'} color={s.inkAccent} />
      <Label style={{ fontWeight: '600' }}>{pending ? t.reviewPending : rejected ? t.reviewRejected : t.reviewApproved}</Label></Row>
    <Label style={{ color: s.muted, lineHeight: 21 }}>{pending ? t.reviewWaiting : rejected ? book.rejectionReason || t.reviewRejected : t.reviewApprovedHint}</Label>
  </View>;
}
