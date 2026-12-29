// Email delivery. The "console" transport is a local stand-in that prints the
// message to the server log. To use a real provider, implement Mailer (e.g.
// with SMTP or an EU-hosted email API) and select it in createMailer().

export interface Email {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(email: Email): Promise<void>;
}

export class ConsoleMailer implements Mailer {
  async send(email: Email): Promise<void> {
    console.log(
      [
        '',
        '================ OUTGOING EMAIL (console stand-in) ================',
        `To: ${email.to}`,
        `Subject: ${email.subject}`,
        '',
        email.text,
        '===================================================================',
        '',
      ].join('\n'),
    );
  }
}

/** Keeps messages in memory; used by tests. */
export class MemoryMailer implements Mailer {
  sent: Email[] = [];
  async send(email: Email): Promise<void> {
    this.sent.push(email);
  }
}

export function createMailer(transport: 'console' | 'memory'): Mailer {
  return transport === 'memory' ? new MemoryMailer() : new ConsoleMailer();
}
