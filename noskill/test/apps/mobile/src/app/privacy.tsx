import React from 'react';
import { Linking } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Body, Button, H2, Screen } from '../components/ui';
import { appConfig } from '../lib/config';

/** NFR-24/25: plain-language summary; the full policy is hosted (see docs/privacy-policy.md). */
export default function Privacy() {
  const { t } = useTranslation();
  const sections = ['what', 'why', 'where', 'rights', 'crash', 'contact'] as const;
  return (
    <Screen>
      {sections.map((s) => (
        <React.Fragment key={s}>
          <H2>{t(`privacy.${s}Title`)}</H2>
          <Body>{t(`privacy.${s}Body`)}</Body>
        </React.Fragment>
      ))}
      {appConfig.privacyPolicyUrl ? <Button title={t('settings.privacyPolicy')} onPress={() => void Linking.openURL(appConfig.privacyPolicyUrl)} /> : null}
    </Screen>
  );
}
