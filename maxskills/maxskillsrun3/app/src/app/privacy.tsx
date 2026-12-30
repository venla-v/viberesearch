import { t } from '@/i18n';
import { Screen, T } from '@/ui';

// Draft privacy policy text; the legal owner must review it before release (NFR-24).
const SECTIONS: [string, string][] = [
  ['What we store', 'Your workouts, templates, custom exercises, bodyweight entries and settings. Without an account this data stays only on your device. With an account we also store your email address and a copy of your data on our server so it can be backed up and synced.'],
  ['Why', 'Only to provide the training log, history, statistics and sync. Bodyweight and training data can be health-related, so we use them for nothing else: no advertising, no profiling, no selling.'],
  ['Legal basis', 'Performance of the service you asked for (GDPR Art. 6(1)(b)) and, for health-related data, your explicit consent when you create an account (Art. 9(2)(a)). You can withdraw consent by deleting your account.'],
  ['Where and how', 'Data is sent over encrypted connections (TLS) and stored encrypted on servers in the EU. Passwords are stored only as salted hashes.'],
  ['How long', 'As long as your account exists. Deleting your account removes all of your data from the server immediately; backups expire within 30 days.'],
  ['Your rights', 'You can see and export your data (Settings → Export), correct it in the app, and delete it (Settings → Delete account). You may also complain to your data protection authority.'],
  ['Analytics', 'The app does not include analytics or tracking. Server error logs contain no training data.'],
];

export default function Privacy() {
  return (
    <Screen>
      {SECTIONS.map(([h, body]) => (
        <T key={h}><T kind="heading">{t(h)}{'\n'}</T>{t(body)}</T>
      ))}
    </Screen>
  );
}
