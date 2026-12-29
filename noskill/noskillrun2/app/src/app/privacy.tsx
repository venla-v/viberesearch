import { Body, H2, Muted, Screen } from '../components/ui';

// Draft privacy policy text. It must be reviewed by the data controller before release (NFR-24).
const SECTIONS: [string, string][] = [
  ['Who we are', 'The Gym Workout app is operated by the app team (the data controller). Contact: privacy@example.com (placeholder – replace before release).'],
  ['What we collect', 'Without an account, everything you log (workouts, sets, templates, custom exercises, bodyweight and settings) stays on your device only. If you create an account we store your email address, a securely hashed password, and a copy of that training data so it can be backed up and synced.'],
  ['Why we process it', 'We process your data only to provide the app: logging, history, statistics, backup and sync. The legal basis is the performance of our contract with you (GDPR art. 6(1)(b)). Bodyweight and training data may be health-related; we only use it for the features you see in the app, and only after you choose to create an account (explicit consent, art. 9(2)(a)).'],
  ['What we do not do', 'We do not sell your data, show ads, or share your data with third parties for their own purposes. The app has no analytics or tracking. Server logs contain technical information (request path, status, timing) but no training data.'],
  ['Where it is stored and how it is protected', 'Server data is stored in the EU. Connections use TLS encryption and your training data is encrypted at rest on the server. Passwords are never stored in plain text.'],
  ['How long we keep it', 'We keep your account data while your account is active. When you delete your account, your account and all associated data are deleted from our servers immediately; backups are overwritten within 30 days.'],
  ['Your rights', 'You can access and export your data at any time (Settings → Your data), correct it in the app, and delete your account and all data (Settings → Delete account). You may also object, ask for restriction, or complain to your local data protection authority.'],
  ['Changes', 'We will tell you in the app before material changes to this policy take effect.'],
];

export default function Privacy() {
  return (
    <Screen>
      <Muted>Last updated: 27 December 2026</Muted>
      {SECTIONS.map(([title, text]) => (
        <Body key={title}>
          <H2>{title}</H2>
          {'\n'}
          {text}
        </Body>
      ))}
    </Screen>
  );
}
