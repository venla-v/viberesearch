/**
 * Privacy policy text (NFR-24). Kept separate from UI strings so legal can
 * update it; add translations as privacy.<lang>.ts. Mirrors docs/PRIVACY.md.
 * NOTE: Placeholder controller details must be filled in before publishing.
 */
const privacyEn: { heading: string; body: string }[] = [
  {
    heading: 'Summary',
    body:
      'You can use the app without an account. Then all your data stays on your device and we receive nothing. If you create an account, your training and bodyweight data is stored on our server in the EU so it can be backed up and synced between your devices.',
  },
  {
    heading: 'Who is responsible',
    body: 'The data controller is the app publisher (company name, address and contact email to be added before release). Contact us at the privacy email address for any request about your data.',
  },
  {
    heading: 'What we collect and why',
    body:
      'With an account we store: your email address and a securely hashed password (or the identifier from Apple/Google sign-in), your workouts, sets, templates, custom exercises, bodyweight entries and settings. We use this data only to provide the app: storing, backing up and syncing your training log and calculating your statistics. Bodyweight and training data may be health-related; we never use it for advertising, profiling or any other purpose, and we do not sell or share it.',
  },
  {
    heading: 'Lawful basis',
    body:
      'We process account data to perform our contract with you (providing the sync service, GDPR Art. 6(1)(b)). Because training and bodyweight data may count as health data, we process it on the basis of your explicit consent, given when you create an account (Art. 9(2)(a)). You can withdraw consent at any time by deleting your account.',
  },
  {
    heading: 'Where and how it is stored',
    body:
      'Data is stored on servers in the European Union. All communication uses encrypted connections (TLS) and your training data is encrypted at rest. Backups are encrypted and kept for at most 30 days.',
  },
  {
    heading: 'Analytics and crash reports',
    body:
      'The app does not include third-party analytics or advertising. Server logs record technical information (such as request paths and error messages) without your training data and are kept for at most 30 days.',
  },
  {
    heading: 'How long we keep data',
    body: 'We keep your data while your account exists. When you delete your account, all data on the server is deleted immediately and removed from backups within 30 days.',
  },
  {
    heading: 'Your rights',
    body:
      'You can access and export your data at any time (Settings → Export data, and Download account data), correct it in the app, and delete your account and all data (Settings → Delete account). You also have the right to restrict or object to processing and to lodge a complaint with your data protection authority.',
  },
  {
    heading: 'Changes',
    body: 'We will tell you in the app before any material change to this policy takes effect.',
  },
];

export default privacyEn;
