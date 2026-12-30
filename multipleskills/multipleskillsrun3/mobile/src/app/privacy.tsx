import { Screen, T } from '@/ui/components';

// shortcut: English-only legal text kept out of i18n.ts; translate with the rest when a language is added.
const SECTIONS: [string, string][] = [
  ['Who we are', 'This gym workout app is operated by the app team (data controller). Contact: privacy@example.com (replace with the real address before release).'],
  ['What we collect', 'Workouts (exercises, sets, reps, weights, times, notes), templates, custom exercises, bodyweight entries and your unit setting. If you create an account we also store your email address and a securely hashed password. Training and bodyweight data can be health-related, so we use it only to provide the app.'],
  ['Without an account', 'All data stays on your device. Nothing is sent to us.'],
  ['With an account', 'Your data is sent over an encrypted connection (TLS) to our servers in the EU, stored encrypted, and used only to back it up and sync it between your devices. Legal basis: performance of the service you request (GDPR art. 6(1)(b)) and your explicit consent for health-related data (art. 9(2)(a)), which you give when creating an account.'],
  ['Analytics and ads', 'The app contains no analytics, advertising or tracking. Server error logs never contain your training data.'],
  ['Your rights', 'You can view all your data in the app, export it as CSV (Settings → Export data), and delete your account and all associated data at any time (Settings → Delete account). Deletion is immediate on our servers; backups are overwritten within 30 days. You can also contact us or your data protection authority.'],
  ['Retention', 'Data is kept while your account exists and deleted when you delete the account.'],
];

export default function Privacy() {
  return (
    <Screen>
      <T v="title">Privacy policy</T>
      {SECTIONS.map(([h, body]) => (
        <T key={h}><T v="label">{h}. </T>{body}</T>
      ))}
    </Screen>
  );
}
