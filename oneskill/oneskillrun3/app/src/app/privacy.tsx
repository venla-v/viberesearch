import { HomeFallback } from '../components/HomeFallback';
import { Screen, Txt } from '../components/ui';

/**
 * In-app privacy policy (NFR-24, acceptance criterion 6). Draft text for the first
 * release; the controller details in [brackets] must be filled in before publishing.
 */
const SECTIONS: [string, string][] = [
  [
    'Who we are',
    'LiftLog is operated by [company name, address, contact email] ("we"). We are the controller of the personal data described here.',
  ],
  [
    'What we collect',
    'Without an account: nothing leaves your device. Your workouts, templates, custom exercises, bodyweight entries and settings are stored only on this device.\n\nWith an account: your email address, a securely hashed password, and the training and bodyweight data you choose to log, so we can back it up and sync it to your other devices.',
  ],
  [
    'Why and on what basis',
    'We process this data only to provide the training log and its backup/sync (performance of a contract, GDPR Art. 6(1)(b)). Bodyweight and training data can be health-related; we use it only for this purpose and on your explicit request (Art. 9(2)(a)). We do not sell data, show ads, or use your training data for analytics.',
  ],
  [
    'Analytics and crash reports',
    'This version contains no third-party analytics or advertising SDKs. Server error logs contain technical information only (no training data) and are kept for at most 30 days.',
  ],
  [
    'Where data is stored and how it is protected',
    'Account data is stored on servers in the EU. Data is encrypted in transit (TLS) and at rest. Passwords are never stored in plain text. Sessions expire after a period of inactivity and are revoked when the password changes.',
  ],
  [
    'How long we keep it',
    'We keep your data while your account is active. When you delete your account, all associated data is deleted from our servers immediately and from backups within 35 days.',
  ],
  [
    'Your rights',
    'You can access and export your data at any time (Settings → Your data → export as CSV or download account data as JSON), correct it in the app, and delete your account and all data (Settings → Delete account). You may also object, restrict processing, or complain to your local data protection authority. Contact: [privacy contact email].',
  ],
  ['Changes', 'We will tell you in the app before material changes to this policy take effect.'],
  ['Disclaimer', 'Progress predictions are estimates based on your past results. They are not training or medical advice.'],
];

export default function Privacy() {
  return (
    <Screen>
      <HomeFallback to={'/settings'} />
      <Txt variant="title">Privacy policy</Txt>
      <Txt variant="small" style={{ marginBottom: 12 }}>
        Version 1.0 · effective 2026-12-28
      </Txt>
      {SECTIONS.map(([h, body]) => (
        <Txt key={h} style={{ marginBottom: 14, lineHeight: 22 }}>
          <Txt variant="h3">{h}</Txt>
          {'\n'}
          {body}
        </Txt>
      ))}
    </Screen>
  );
}
