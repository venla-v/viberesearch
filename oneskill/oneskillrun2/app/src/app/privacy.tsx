import React from 'react';
import { Screen, T, Card } from '@/components/ui';

/**
 * Privacy policy (NFR-24..27, acceptance criterion 6). This is a template the product
 * owner must review with legal counsel and fill in (controller details) before release.
 */
const SECTIONS: [string, string][] = [
  [
    'Who we are',
    'GymLog ("we") is the controller of personal data processed in the app. Contact: privacy@example.com (replace with the real controller name and address before release).',
  ],
  [
    'What we process',
    'Without an account: nothing leaves your device. Workouts, templates, custom exercises, bodyweight entries and settings are stored only on your phone or in your browser.\n\nWith an account: your email address, a securely hashed password (or your Apple/Google account identifier), and the same training data, so that it can be backed up and synced between your devices.',
  ],
  [
    'Why, and our legal basis',
    'We process account and training data only to provide the service you asked for: storing, backing up and syncing your training log (GDPR Art. 6(1)(b), contract). Bodyweight and training data may reveal information about your health; we process it only with your explicit consent, which you give when you create an account (Art. 9(2)(a)). You can withdraw consent at any time by deleting your account.',
  ],
  [
    'What we do not do',
    'We do not sell your data, show ads, or share your training data with third parties. The app contains no third-party analytics. If crash reporting is added it will not include training data and will ask for consent where required.',
  ],
  [
    'Where data is stored and how it is protected',
    'Server data is stored in the European Union. All traffic between the app and the server is encrypted (TLS). Training data is encrypted at rest. Passwords are never stored in plain text. Sessions expire after 30 days of inactivity and are revoked when the password changes.',
  ],
  [
    'How long we keep data',
    'We keep your data while your account is active. When you delete your account, your account and all associated data are deleted from our servers immediately; backups are overwritten within 30 days.',
  ],
  [
    'Your rights',
    'You can access and export your data at any time (Settings → Your data → Export), correct it in the app, and delete it (Settings → Delete account, or Delete all data on this device). You also have the right to restrict or object to processing and to lodge a complaint with your data protection authority.',
  ],
  ['Changes', 'We will tell you in the app before material changes to this policy take effect. Last updated: 28 December 2026.'],
];

export default function Privacy() {
  return (
    <Screen>
      <T kind="title">Privacy policy</T>
      {SECTIONS.map(([h, body]) => (
        <Card key={h}>
          <T kind="heading">{h}</T>
          <T>{body}</T>
        </Card>
      ))}
    </Screen>
  );
}
