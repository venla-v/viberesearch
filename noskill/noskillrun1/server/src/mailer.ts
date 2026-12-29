export interface Email {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(email: Email): Promise<void>;
}

/**
 * Development stand-in: prints emails to the server console instead of sending
 * them. Replace with an SMTP/API mailer (e.g. via nodemailer) for production.
 */
export const consoleMailer: Mailer = {
  async send(email) {
    console.log(
      `\n===== EMAIL (console mailer) =====\nTo: ${email.to}\nSubject: ${email.subject}\n\n${email.text}\n==================================\n`,
    );
  },
};
