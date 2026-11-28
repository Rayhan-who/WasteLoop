import "server-only";
import { serverEnv } from "@/lib/env.server";

/**
 * E-mail and SMS delivery (FR-9.2). In-app delivery is the notifications
 * table + Supabase Realtime; these send the copies a user opted into.
 *
 * Only ConsoleDispatcher exists (NOTIFICATION_DISPATCHER=console): it logs
 * instead of sending, so the whole pipeline can be exercised locally.
 *
 * TODO(email): add a ResendDispatcher — `new Resend(process.env.RESEND_API_KEY)
 *   .emails.send({ from, to, subject, text })` — and select it with
 *   NOTIFICATION_DISPATCHER=resend.
 * TODO(sms): add an SMS gateway dispatcher (e.g. SSL Wireless, Alpha SMS or
 *   Twilio for Bangladesh) for phone numbers in +8801XXXXXXXXX form.
 */
export type OutgoingMessage = {
  to: string;
  subject: string;
  text: string;
};

export interface Dispatcher {
  readonly name: string;
  sendEmail(message: OutgoingMessage): Promise<boolean>;
  sendSms(message: Omit<OutgoingMessage, "subject">): Promise<boolean>;
}

export class ConsoleDispatcher implements Dispatcher {
  readonly name = "console";

  async sendEmail(m: OutgoingMessage): Promise<boolean> {
    console.info(`[notify:email] to=${m.to} subject="${m.subject}" text="${m.text}"`);
    return true;
  }

  async sendSms(m: Omit<OutgoingMessage, "subject">): Promise<boolean> {
    console.info(`[notify:sms] to=${m.to} text="${m.text}"`);
    return true;
  }
}

let dispatcher: Dispatcher | undefined;

export function getDispatcher(): Dispatcher {
  if (dispatcher) return dispatcher;
  switch (serverEnv.notificationDispatcher) {
    case "console":
      dispatcher = new ConsoleDispatcher();
      return dispatcher;
    default:
      throw new Error(`Unknown NOTIFICATION_DISPATCHER "${serverEnv.notificationDispatcher}". Only "console" is implemented.`);
  }
}
