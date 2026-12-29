/**
 * Email sending. Local stand-in: messages are printed to the server console.
 * To use a real provider, implement Mailer (e.g. with SMTP or a transactional email API)
 * and pass it to createApp().
 */
export interface Mailer {
  send(to: string, subject: string, body: string): Promise<void>;
}

export const consoleMailer: Mailer = {
  async send(to, subject, body) {
    console.log(`\n=== EMAIL (console stand-in) ===\nTo: ${to}\nSubject: ${subject}\n\n${body}\n================================\n`);
  },
};
