/** Email delivery. The console mailer is a local stand-in; plug a real provider in here (see README). */
export interface Mail {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

export class ConsoleMailer implements Mailer {
  async send(mail: Mail): Promise<void> {
    console.log(`\n=== EMAIL (console stand-in) ===\nTo: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n================================\n`);
  }
}

/** Collects mails in memory (used by tests). */
export class MemoryMailer implements Mailer {
  sent: Mail[] = [];
  async send(mail: Mail): Promise<void> {
    this.sent.push(mail);
  }
}
