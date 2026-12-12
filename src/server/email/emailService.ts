import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import {
  EmailCommunicationRecord,
  EmailRuntimeConfig,
} from '../../shared/types';
import { validateEmailAddress } from '../../shared/skillNormalizer';

export interface EmailSendRequest {
  candidateId: string;
  candidateFileName: string;
  candidateName: string;
  jobTitle: string;
  organisationName: string;
  recipientEmail: string;
  subject: string;
  body: string;
  mode: 'live' | 'test';
  confirmedByUser: boolean;
  allowDuplicateResend?: boolean;
}

export interface EmailValidationCheck {
  allowed: boolean;
  normalizedRecipient: string | null;
  duplicateDetected: boolean;
  duplicateRecord?: EmailCommunicationRecord;
  error?: string;
}

function getAllowedTestRecipients(
  env: NodeJS.ProcessEnv = process.env
): string[] {
  const raw = env.EMAIL_ALLOWED_TEST_RECIPIENTS || '';
  return raw
    .split(/[,;\s]+/)
    .map((e) => e.trim().toLowerCase())
    .filter((e) => validateEmailAddress(e).valid);
}

export function getEmailRuntimeConfig(
  env: NodeJS.ProcessEnv = process.env
): EmailRuntimeConfig {
  const smtpConfigured = Boolean(
    env.SMTP_HOST?.trim() && env.SMTP_USER?.trim() && env.SMTP_PASS?.trim()
  );
  const gmailApiConfigured = Boolean(env.GMAIL_ACCESS_TOKEN?.trim());
  const allowedTestRecipients = getAllowedTestRecipients(env);

  const activeTransport: EmailRuntimeConfig['activeTransport'] = smtpConfigured
    ? 'smtp'
    : gmailApiConfigured
      ? 'gmail_api'
      : 'unconfigured';

  const defaultFrom =
    env.SMTP_FROM?.trim() ||
    env.GMAIL_FROM?.trim() ||
    env.SMTP_USER?.trim() ||
    null;

  const configurationNote =
    activeTransport === 'smtp'
      ? `Server SMTP transport configured (${env.SMTP_HOST}:${env.SMTP_PORT || '587'}).`
      : activeTransport === 'gmail_api'
        ? 'Server Gmail API transport configured via GMAIL_ACCESS_TOKEN.'
        : 'No server email credentials configured. Set SMTP_HOST, SMTP_USER, and SMTP_PASS (or GMAIL_ACCESS_TOKEN) in server environment variables to enable genuine delivery.';

  return {
    smtpConfigured,
    gmailApiConfigured,
    activeTransport,
    defaultFrom,
    allowedTestRecipients,
    configurationNote,
  };
}

/**
 * Pure safety gate enforcing:
 * - Explicit human confirmation before sending
 * - Validated recipient email with header-injection rejection
 * - Subject/body presence and header-injection protection
 * - Duplicate-send prevention
 * - Test-mode authorized recipient restriction
 */
export function validateInterviewEmailRequest(
  req: EmailSendRequest,
  existingHistory: EmailCommunicationRecord[],
  env: NodeJS.ProcessEnv = process.env
): EmailValidationCheck {
  if (!req.confirmedByUser) {
    return {
      allowed: false,
      normalizedRecipient: null,
      duplicateDetected: false,
      error:
        'Explicit user confirmation is required before sending an interview invitation.',
    };
  }

  const recipientCheck = validateEmailAddress(req.recipientEmail);
  if (!recipientCheck.valid || !recipientCheck.normalized) {
    return {
      allowed: false,
      normalizedRecipient: null,
      duplicateDetected: false,
      error: recipientCheck.reason || 'Recipient email address is invalid.',
    };
  }

  if (!req.subject || !req.subject.trim() || /[\r\n]/.test(req.subject)) {
    return {
      allowed: false,
      normalizedRecipient: recipientCheck.normalized,
      duplicateDetected: false,
      error: 'Email subject is required and must not contain newline characters.',
    };
  }

  if (!req.body || req.body.trim().length < 15) {
    return {
      allowed: false,
      normalizedRecipient: recipientCheck.normalized,
      duplicateDetected: false,
      error: 'Email message body must be at least 15 characters.',
    };
  }

  // Check duplicate-send prevention against previously delivered emails
  const duplicateRecord = existingHistory.find(
    (rec) =>
      rec.candidateId === req.candidateId &&
      rec.recipientEmail.toLowerCase() === recipientCheck.normalized &&
      rec.jobTitle.trim().toLowerCase() === req.jobTitle.trim().toLowerCase() &&
      (rec.status === 'sent' || rec.status === 'test_mode_sent')
  );

  if (duplicateRecord && !req.allowDuplicateResend) {
    return {
      allowed: false,
      normalizedRecipient: recipientCheck.normalized,
      duplicateDetected: true,
      duplicateRecord,
      error: `Duplicate invitation blocked: an invitation for "${req.jobTitle}" was already delivered to ${recipientCheck.normalized} on ${new Date(duplicateRecord.createdAt).toLocaleString()}.`,
    };
  }

  // Test-mode recipient authorization gate
  if (req.mode === 'test') {
    const allowedList = getAllowedTestRecipients(env);
    if (allowedList.length === 0) {
      return {
        allowed: false,
        normalizedRecipient: recipientCheck.normalized,
        duplicateDetected: Boolean(duplicateRecord),
        duplicateRecord,
        error:
          'Test mode requires EMAIL_ALLOWED_TEST_RECIPIENTS to be configured on the server so invitations are only sent to authorised test recipients.',
      };
    }
    if (!allowedList.includes(recipientCheck.normalized)) {
      return {
        allowed: false,
        normalizedRecipient: recipientCheck.normalized,
        duplicateDetected: Boolean(duplicateRecord),
        duplicateRecord,
        error: `Recipient "${recipientCheck.normalized}" is not in EMAIL_ALLOWED_TEST_RECIPIENTS (${allowedList.join(', ')}).`,
      };
    }
  }

  return {
    allowed: true,
    normalizedRecipient: recipientCheck.normalized,
    duplicateDetected: Boolean(duplicateRecord),
    duplicateRecord,
  };
}

function buildRawMimeMessage(params: {
  from: string;
  to: string;
  subject: string;
  body: string;
}): string {
  const raw = [
    `From: ${params.from}`,
    `To: ${params.to}`,
    `Subject: ${params.subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    params.body,
  ].join('\r\n');
  return Buffer.from(raw, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Sends a genuine interview invitation via server-side SMTP (nodemailer) or Gmail API.
 * NEVER fabricates or reports a simulated email as successfully delivered.
 */
export async function sendInterviewEmail(
  req: EmailSendRequest,
  existingHistory: EmailCommunicationRecord[],
  env: NodeJS.ProcessEnv = process.env
): Promise<{
  ok: boolean;
  record: EmailCommunicationRecord;
  httpStatus: number;
}> {
  const runtimeConfig = getEmailRuntimeConfig(env);
  const check = validateInterviewEmailRequest(req, existingHistory, env);

  const subjectToSend =
    req.mode === 'test' && !req.subject.startsWith('[TEST]')
      ? `[TEST] ${req.subject.trim()}`
      : req.subject.trim();

  if (!check.allowed || !check.normalizedRecipient) {
    const blockedStatus =
      req.mode === 'test' && check.error?.includes('EMAIL_ALLOWED_TEST_RECIPIENTS')
        ? 'test_mode_blocked'
        : 'failed';
    const record: EmailCommunicationRecord = {
      id: `mail_${crypto.randomUUID().slice(0, 8)}`,
      candidateId: req.candidateId,
      candidateFileName: req.candidateFileName,
      candidateName: req.candidateName,
      jobTitle: req.jobTitle,
      organisationName: req.organisationName,
      recipientEmail: check.normalizedRecipient || req.recipientEmail,
      subject: subjectToSend,
      body: req.body,
      transport: runtimeConfig.activeTransport,
      mode: req.mode,
      status: blockedStatus,
      error: check.error || 'Email validation failed.',
      createdAt: new Date().toISOString(),
      confirmedByUser: req.confirmedByUser,
    };
    return { ok: false, record, httpStatus: 400 };
  }

  // Refuse to simulate delivery if no genuine server transport is configured
  if (runtimeConfig.activeTransport === 'unconfigured') {
    const record: EmailCommunicationRecord = {
      id: `mail_${crypto.randomUUID().slice(0, 8)}`,
      candidateId: req.candidateId,
      candidateFileName: req.candidateFileName,
      candidateName: req.candidateName,
      jobTitle: req.jobTitle,
      organisationName: req.organisationName,
      recipientEmail: check.normalizedRecipient,
      subject: subjectToSend,
      body: req.body,
      transport: 'unconfigured',
      mode: req.mode,
      status: 'failed',
      error:
        'Delivery not sent: server SMTP (SMTP_HOST, SMTP_USER, SMTP_PASS) or Gmail API (GMAIL_ACCESS_TOKEN) credentials are not configured. Simulated delivery is disabled.',
      createdAt: new Date().toISOString(),
      confirmedByUser: req.confirmedByUser,
    };
    return { ok: false, record, httpStatus: 503 };
  }

  try {
    let messageId: string | undefined;

    if (runtimeConfig.activeTransport === 'smtp') {
      const port = Number(env.SMTP_PORT || 587);
      const secure = env.SMTP_SECURE === 'true' || port === 465;
      const transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port,
        secure,
        auth: {
          user: env.SMTP_USER,
          pass: env.SMTP_PASS,
        },
      });

      const info = await transporter.sendMail({
        from: runtimeConfig.defaultFrom || env.SMTP_USER,
        to: check.normalizedRecipient,
        subject: subjectToSend,
        text: req.body,
      });
      messageId = info.messageId;
    } else if (runtimeConfig.activeTransport === 'gmail_api') {
      const raw = buildRawMimeMessage({
        from: runtimeConfig.defaultFrom || 'me',
        to: check.normalizedRecipient,
        subject: subjectToSend,
        body: req.body,
      });
      const res = await fetch(
        'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.GMAIL_ACCESS_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ raw }),
        }
      );
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Gmail API error (${res.status}): ${errText.slice(0, 220)}`);
      }
      const data = (await res.json()) as { id?: string };
      messageId = data.id;
    }

    const record: EmailCommunicationRecord = {
      id: `mail_${crypto.randomUUID().slice(0, 8)}`,
      candidateId: req.candidateId,
      candidateFileName: req.candidateFileName,
      candidateName: req.candidateName,
      jobTitle: req.jobTitle,
      organisationName: req.organisationName,
      recipientEmail: check.normalizedRecipient,
      subject: subjectToSend,
      body: req.body,
      transport: runtimeConfig.activeTransport,
      mode: req.mode,
      status: req.mode === 'test' ? 'test_mode_sent' : 'sent',
      messageId,
      createdAt: new Date().toISOString(),
      confirmedByUser: true,
    };
    return { ok: true, record, httpStatus: 200 };
  } catch (err) {
    const errMsg =
      err instanceof Error ? err.message : 'SMTP/Gmail delivery failed.';
    const record: EmailCommunicationRecord = {
      id: `mail_${crypto.randomUUID().slice(0, 8)}`,
      candidateId: req.candidateId,
      candidateFileName: req.candidateFileName,
      candidateName: req.candidateName,
      jobTitle: req.jobTitle,
      organisationName: req.organisationName,
      recipientEmail: check.normalizedRecipient,
      subject: subjectToSend,
      body: req.body,
      transport: runtimeConfig.activeTransport,
      mode: req.mode,
      status: 'failed',
      error: errMsg,
      createdAt: new Date().toISOString(),
      confirmedByUser: true,
    };
    return { ok: false, record, httpStatus: 502 };
  }
}
