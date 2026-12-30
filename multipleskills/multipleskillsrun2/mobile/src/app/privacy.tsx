import { Screen, Text } from '@/components/ui';

/**
 * Privacy policy (NFR-24). Draft wording for the first release; the controller's legal
 * name and contact details must be filled in before publishing.
 */
const SECTIONS: [string, string][] = [
  ['Summary', 'GymLog works fully without an account. Then your data stays only on your device. If you create an account, your data is stored on our server so it can be backed up and synced between your devices. We do not sell your data, show ads, or share it with anyone.'],
  ['What we store', 'Without an account: nothing leaves your device. With an account: your email address, a securely hashed password (never the password itself), your workouts, templates, custom exercises, bodyweight entries and settings.'],
  ['Why, and on what legal basis', 'We process this data only to provide the service you asked for: backing up and syncing your training log (GDPR Art. 6(1)(b), contract). Bodyweight and training data can be health-related, so we also ask for your explicit consent when you create an account (Art. 9(2)(a)). You can withdraw consent at any time by deleting your account.'],
  ['Where and how', 'The server stores data in the EU. Connections are encrypted (TLS) and training data is encrypted at rest. Access is limited to your own account; every request is authorised.'],
  ['How long', 'We keep your data while your account exists. When you delete your account, all of its data is deleted from the server immediately; backups roll over within 30 days.'],
  ['Analytics and crash reports', 'This version sends no analytics. Server error logs contain no training data.'],
  ['Your rights', 'You can see and correct your data in the app, export it (Settings → Export as CSV, or download your account data as JSON), and delete it (Settings → Delete account). You can also contact us to exercise any GDPR right, or complain to your data protection authority.'],
  ['Contact', 'Data controller: [company name, address, email to be added before release].'],
];

export default function Privacy() {
  return (
    <Screen>
      <Text variant="title">Privacy policy</Text>
      {SECTIONS.map(([h, body]) => (
        <Text key={h} style={{ lineHeight: 22 }}>
          <Text variant="label">{h}{'\n'}</Text>
          {body}
        </Text>
      ))}
    </Screen>
  );
}
