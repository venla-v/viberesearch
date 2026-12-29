// Privacy policy shown in the app (NFR-24, acceptance criterion 6).
// Keep in sync with PRIVACY.md at the repository root.

export const PRIVACY_UPDATED = '2026-12-27';

export const PRIVACY_SECTIONS: { heading: string; body: string }[] = [
  {
    heading: 'Who we are',
    body: 'LiftLog is a free gym training log. The service operator named in the app store listing is the data controller. Contact: the privacy contact address in the store listing.',
  },
  {
    heading: 'What we collect',
    body: 'Without an account: nothing leaves your device. Your workouts, templates, custom exercises, bodyweight entries and settings are stored only on this device.\n\nWith an account: your email address, a securely hashed password (or the identifier from Apple/Google sign-in), and a copy of the training data listed above so it can be backed up and synced to your other devices.',
  },
  {
    heading: 'Why we process it (lawful basis)',
    body: 'We process account and training data to provide the service you asked for (contract, GDPR art. 6(1)(b)). Bodyweight and training data may be health-related; we store it only with your explicit consent given when you create an account (art. 9(2)(a)), and only to provide backup and sync. You can withdraw consent at any time by deleting your account.',
  },
  {
    heading: 'What we do not do',
    body: 'We do not sell your data, show ads, or share your training data with third parties. The app contains no third-party analytics. Server error logs contain technical information only (no training data).',
  },
  {
    heading: 'Where and how it is stored',
    body: 'Server data is stored in the EU. Connections use TLS encryption and your training data is encrypted at rest. Passwords are never stored in plain text. Backups are encrypted and kept for at most 30 days.',
  },
  {
    heading: 'How long we keep it',
    body: 'Data is kept while your account exists. When you delete your account, your account and all associated data are deleted from our servers immediately; copies in backups expire within 30 days.',
  },
  {
    heading: 'Your rights',
    body: 'You can access and export your data at any time (Settings → Export), correct it by editing it in the app, and delete it (Settings → Delete account, or Delete all data on this device). You also have the right to object, to restrict processing and to lodge a complaint with your local data protection authority.',
  },
  {
    heading: 'Estimates are not advice',
    body: 'Statistics and progress predictions are estimates based on your own logged data. They are not training or medical advice.',
  },
];
