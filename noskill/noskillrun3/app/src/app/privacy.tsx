import { Card, Screen, T } from '../components/ui';
import { PRIVACY_SECTIONS, PRIVACY_UPDATED } from '../content/privacy';
import { t } from '../i18n';

export default function Privacy() {
  return (
    <Screen>
      <T variant="title">{t('privacy.title')}</T>
      <T variant="small">{`Last updated ${PRIVACY_UPDATED}`}</T>
      {PRIVACY_SECTIONS.map((s) => (
        <Card key={s.heading}>
          <T variant="heading">{s.heading}</T>
          <T>{s.body}</T>
        </Card>
      ))}
    </Screen>
  );
}
