import React from 'react';
import { Card, H2, P, Screen } from '../components/ui';
import privacyEn from '../i18n/privacy.en';

export default function Privacy() {
  return (
    <Screen>
      {privacyEn.map((s) => (
        <Card key={s.heading}>
          <H2>{s.heading}</H2>
          <P>{s.body}</P>
        </Card>
      ))}
    </Screen>
  );
}
