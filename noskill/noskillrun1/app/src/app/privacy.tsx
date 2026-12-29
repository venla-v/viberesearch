import { Body, Heading, Screen, Small } from '../ui/components';

/**
 * Privacy policy (NFR-24, NFR-25, acceptance criterion 6). Template text for the
 * first release: the controller details in [brackets] must be filled in and the
 * text reviewed by the team's data protection advisor before publishing.
 */
const SECTIONS: Array<[string, string]> = [
  [
    'Who we are',
    'LiftLog is provided by [company name, address, contact email] ("we"). We are the controller of the personal data described here. Contact: [privacy@example.com].',
  ],
  [
    'What we process and why',
    'Without an account, all data (workouts, templates, custom exercises, bodyweight entries and settings) stays on your device and is not sent to us. If you create an account, we store your email address, a securely hashed password (or your Apple/Google account identifier), and the training and bodyweight data you choose to sync. We use this data only to back it up and sync it between your devices.',
  ],
  [
    'Health-related data',
    'Bodyweight and training data may be considered health-related. We collect it only for the purpose of the app, process it on the basis of your explicit consent when you create an account, and never use it for advertising or sell it.',
  ],
  [
    'Legal basis',
    'Providing the account and sync service (Article 6(1)(b) GDPR, contract) and your explicit consent for health-related data (Article 9(2)(a) GDPR). You can withdraw consent at any time by deleting your account.',
  ],
  [
    'Storage, security and location',
    'Data is stored on servers in the EU. Connections are encrypted (TLS) and synced data is encrypted at rest. Passwords are never stored in plain text. Only you can access your data; sessions expire after inactivity and are revoked when you reset your password.',
  ],
  [
    'Retention',
    'We keep your data while your account is active. When you delete your account, your account and all synced data are deleted from our servers immediately, and from backups within 30 days.',
  ],
  [
    'Analytics and crash reports',
    'The first release contains no third-party analytics or advertising. Error logs on our server contain no training data. If crash reporting is added later, it will not include personal training data and will ask for your consent where required.',
  ],
  [
    'Your rights',
    'You can access and export your data at any time (Settings → Your data), correct it in the app, and delete your account and all its data (Settings → Delete account). You also have the right to object, to restrict processing and to lodge a complaint with your data protection authority.',
  ],
  ['Changes', 'We will tell you in the app about material changes to this policy. Last updated: [date].'],
];

export default function Privacy() {
  return (
    <Screen>
      <Heading level={1}>Privacy policy</Heading>
      <Small style={{ marginBottom: 16 }}>Draft for the first release: details in [brackets] are completed before publishing.</Small>
      {SECTIONS.map(([title, text]) => (
        <Body key={title} style={{ marginBottom: 16 }}>
          <Body style={{ fontWeight: '700' }}>{`${title}\n`}</Body>
          {text}
        </Body>
      ))}
    </Screen>
  );
}
