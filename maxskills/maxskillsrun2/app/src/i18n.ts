// All UI text lives here (NFR-7). To add a language, copy `en`, translate, and select it in `t`.
import { MuscleGroup } from './core/types';
import { Range } from './core/stats';

const en = {
  appName: 'Lift Log',
  tabs: { workout: 'Workout', history: 'History', stats: 'Stats', library: 'Exercises', settings: 'Settings' },
  common: {
    cancel: 'Cancel', save: 'Save', delete: 'Delete', edit: 'Edit', back: 'Back', add: 'Add', done: 'Done',
    moveUp: 'Move up', moveDown: 'Move down', remove: 'Remove', search: 'Search exercises', all: 'All', ok: 'OK',
    showTable: 'Show as table', hideTable: 'Hide table',
  },
  muscle: {
    chest: 'Chest', back: 'Back', shoulders: 'Shoulders', biceps: 'Biceps', triceps: 'Triceps', quads: 'Quads',
    hamstrings: 'Hamstrings', glutes: 'Glutes', calves: 'Calves', core: 'Core',
  } as Record<MuscleGroup, string>,
  range: { week: 'Week', month: 'Month', '6months': '6 months', year: 'Year', all: 'All time' } as Record<Range, string>,
  home: {
    resumeTitle: 'Workout in progress',
    resume: 'Resume workout',
    startEmpty: 'Start empty workout',
    templates: 'Templates',
    newTemplate: 'New template',
    noTemplates: 'No templates yet. Create one to reuse your favourite exercises, or just start an empty workout.',
    start: 'Start',
    duplicate: 'Duplicate',
    copyOf: (n: string) => `${n} (copy)`,
    exercisesCount: (n: number) => `${n} exercise${n === 1 ? '' : 's'}`,
    deleteTemplate: 'Delete template?',
    deleteTemplateMsg: (n: string) => `"${n}" will be deleted. Past workouts based on it are kept.`,
    alreadyActive: 'Finish or discard the current workout first.',
  },
  template: {
    title: 'Template', name: 'Template name', namePlaceholder: 'e.g. Push day', addExercise: 'Add exercise',
    sets: 'sets', fewerSets: 'Fewer sets', moreSets: 'More sets', nameRequired: 'Give the template a name.',
    empty: 'No exercises yet.',
  },
  workout: {
    title: 'Workout', elapsed: (m: number) => `${m} min`, finish: 'Finish', discard: 'Discard',
    discardTitle: 'Discard workout?', discardMsg: 'All sets logged in this workout will be lost.',
    finishEmpty: 'Log at least one completed set, or discard the workout.',
    addExercise: 'Add exercise', addSet: 'Add set', weight: (u: string) => `Weight (${u})`, reps: 'Reps',
    set: 'Set', markDone: (n: number) => `Mark set ${n} done`, markUndone: (n: number) => `Mark set ${n} not done`,
    deleteSet: (n: number) => `Delete set ${n}`,
    lastTime: (d: string, sets: string) => `Last time (${d}): ${sets}`, firstTime: 'First time — no previous results.',
    note: 'Note', notePlaceholder: 'Add a note', saveTemplate: 'Save as template', templateSaved: 'Saved as template.',
    templateName: 'Template name', empty: 'Add your first exercise to start logging.',
    saveChanges: 'Save changes', removeExercise: (n: string) => `Remove ${n}`,
  },
  picker: {
    title: 'Choose exercise', custom: 'Create custom exercise', customName: 'Exercise name', group: 'Muscle group',
    create: 'Create', none: 'No exercises match.', customTag: 'custom',
  },
  history: {
    title: 'History', empty: 'Finished workouts appear here.', deleteTitle: 'Delete workout?',
    deleteMsg: 'This workout and its sets will be removed from history and statistics.',
    sets: (n: number) => `${n} set${n === 1 ? '' : 's'}`, exerciseHistory: 'Exercise history',
    noExerciseHistory: 'No finished sets for this exercise yet.', untitled: 'Workout', notDone: 'not done',
  },
  stats: {
    title: 'Statistics', range: 'Time range', workouts: 'Workouts', workoutsTotal: (n: number) => `${n} workout${n === 1 ? '' : 's'} in this period`,
    duration: 'Workout duration (min)', setsReps: 'Sets and reps', sets: 'Sets', reps: 'Reps', overall: 'All exercises',
    progress: 'Weight progress', topSet: 'Top set', e1rm: 'Est. 1RM', chooseExercise: 'Choose an exercise',
    prediction: 'Progress prediction', predictionBadge: 'ESTIMATE',
    predictionNote: (perWeek: string, u: string) =>
      `Projected trend: about ${perWeek} ${u} per week. This is an estimate from your past results, not training advice.`,
    predictionNeedsData: 'A prediction appears after you log this exercise in at least 4 workouts over 2 weeks or more.',
    projected: 'projected', bodyweight: 'Bodyweight', logBodyweight: 'Log', bodyweightPlaceholder: (u: string) => `Weight (${u})`,
    noData: 'No data in this period yet.', invalidWeight: 'Enter a valid weight.',
    deleteEntry: (d: string) => `Delete entry ${d}`,
  },
  settings: {
    title: 'Settings', units: 'Weight unit', account: 'Account & backup',
    accountIntro: 'The app works fully without an account; your data stays on this device. Sign in to back it up and sync across devices.',
    email: 'Email', password: 'Password', signIn: 'Sign in', register: 'Create account', signOut: 'Sign out',
    forgot: 'Forgot password?', sendCode: 'Send reset code', code: 'Reset code from email', newPassword: 'New password (min. 8 characters)',
    resetPassword: 'Set new password', codeSent: 'If an account exists for that email, a reset code has been sent.',
    resetDone: 'Password changed. Sign in with your new password.',
    signedInAs: (e: string) => `Signed in as ${e}`, lastSync: (d: string) => `Last synced ${d}`, neverSynced: 'Not synced yet',
    syncNow: 'Sync now', syncFailed: 'Sync failed — will retry automatically when online.',
    sessionExpired: 'Your session expired. Sign in again to keep syncing. Your data is still on this device.',
    deleteAccount: 'Delete account', deleteAccountTitle: 'Delete account and all data?',
    deleteAccountMsg: 'Your account and all backed-up data will be permanently deleted from the server, and all data on this device will be erased.',
    deleteLocal: 'Erase data on this device', deleteLocalTitle: 'Erase all data on this device?',
    deleteLocalMsg: 'All workouts, templates and bodyweight entries on this device will be permanently erased.',
    exportCsv: 'Export data (CSV)', exportDone: 'Export ready.', privacy: 'Privacy policy',
    offline: 'Cannot reach the server. Check your connection and try again.',
    errors: {
      invalid_email: 'Enter a valid email address.', weak_password: 'Password must be at least 8 characters.',
      email_taken: 'An account with this email already exists.', invalid_credentials: 'Wrong email or password.',
      invalid_token: 'The reset code is invalid or expired.',
    } as Record<string, string>,
  },
  privacyText: [
    'What we store: the workouts, sets, templates, custom exercises, bodyweight entries and settings you enter. If you create an account, also your email address and a securely hashed password.',
    'Why: only to provide the training log, statistics and backup/sync. Training and bodyweight data may be health-related; it is never used for advertising, sold, or shared with third parties.',
    'Where: without an account, data stays only on this device. With an account, a copy is stored encrypted on our servers in the EU.',
    'Legal basis: performance of the service you request (GDPR Art. 6(1)(b)) and your explicit consent for health-related data (Art. 9(2)(a)), which you give by entering it and can withdraw at any time by deleting it.',
    'Your rights: you can export all your data (Settings → Export), correct it in the app, and delete your account and all data at any time (Settings → Delete account). No analytics or crash reports containing your training data are collected.',
  ],
};

export const t = en;
