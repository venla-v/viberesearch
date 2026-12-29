export interface Mail {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

/** Local stand-in: prints emails to the server console instead of sending them. */
export class ConsoleMailer implements Mailer {
  sent: Mail[] = [];
  quiet: boolean;
  constructor(quiet = false) {
    this.quiet = quiet;
  }
  async send(mail: Mail) {
    this.sent.push(mail);
    if (!this.quiet) {
      console.log(`\n===== EMAIL (console stand-in) =====\nTo: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n====================================\n`);
    }
  }
}
