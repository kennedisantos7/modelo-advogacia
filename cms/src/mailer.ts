import nodemailer from 'nodemailer';
import type { AppConfig } from './config.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  readonly configured: boolean;
  send(msg: MailMessage): Promise<void>;
}

export function createMailer(config: AppConfig): Mailer {
  if (!config.smtp) {
    return {
      configured: false,
      async send(msg) {
        if (config.env === 'production') {
          console.warn(`[mail] SMTP não configurado — e-mail "${msg.subject}" NÃO foi enviado.`);
        } else {
          // Somente fora de produção: facilita testar a recuperação de senha localmente.
          console.info(`[mail:dev] Para: ${msg.to}\nAssunto: ${msg.subject}\n${msg.text}`);
        }
      },
    };
  }
  const smtp = config.smtp;
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
  });
  return {
    configured: true,
    async send(msg) {
      await transport.sendMail({ from: smtp.from, to: msg.to, subject: msg.subject, text: msg.text });
    },
  };
}
