/**
 * Email delivery. The local build uses a console stand-in that prints messages to
 * the server log. To use a real provider, implement `Mailer` (e.g. with SMTP or an
 * EU-hosted email API) and return it from `createMailer`.
 */
export interface Mail {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(mail: Mail): Promise<void>;
  /** Messages sent so far (console mailer only; used by tests). */
  outbox?: Mail[];
}

export function createConsoleMailer(log = true): Mailer {
  const outbox: Mail[] = [];
  return {
    outbox,
    async send(mail) {
      outbox.push(mail);
      if (log) {
        console.log(
          `\n──── [console mailer] email to ${mail.to} ────\nSubject: ${mail.subject}\n\n${mail.text}\n────────────────────────────────────────\n`,
        );
      }
    },
  };
}
