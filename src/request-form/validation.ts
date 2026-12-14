import { z } from 'zod';
import type { SentRequest } from '../requests/lifecycle.js';
import { priorities } from '../requests/priority.js';
import type { Settings } from '../settings.js';

/** The fields of the request form, in the order they are shown. */
export const formFields = ['name', 'email', 'topic', 'priority', 'description'] as const;
export type FormField = (typeof formFields)[number];

/** What the requester typed, kept as typed so the form can be shown again. */
export type FormValues = Record<FormField, string>;

/** Why a field was refused. The page turns it into text in the form's language. */
export type FieldError =
  | { kind: 'required' }
  | { kind: 'invalid' }
  | { kind: 'tooLong'; max: number }
  | { kind: 'domainNotAllowed' };

export type FormErrors = Partial<Record<FormField, FieldError>>;

export type CheckedForm =
  | { ok: true; request: Omit<SentRequest, 'language'> }
  | { ok: false; values: FormValues; errors: FormErrors };

export const emptyForm: FormValues = {
  name: '',
  email: '',
  topic: '',
  priority: '',
  description: '',
};

const text = (max: number) => z.string().trim().min(1).max(max);

/**
 * The rules of the form. Built from the settings, so the topic list is the
 * deployment's own. Later checks (the image) are
 * added here.
 */
function formSchema(settings: Settings) {
  const topicKeys = settings.topics.map((topic) => topic.key);
  return z.object({
    name: text(200),
    email: text(254)
      .pipe(z.email())
      .refine((email) => isAllowedEmail(email, settings), { message: 'domainNotAllowed' }),
    topic: z.string().refine((key) => topicKeys.includes(key)),
    priority: z.enum(priorities),
    description: text(10_000),
  });
}

/**
 * Checks a posted form. Every field is checked at once, so the requester
 * sees all that needs fixing in one go.
 */
export function checkRequestForm(body: Record<string, unknown>, settings: Settings): CheckedForm {
  const values = { ...emptyForm };
  for (const field of formFields) {
    const value = body[field];
    if (typeof value === 'string') values[field] = value;
  }

  const parsed = formSchema(settings).safeParse(values);
  if (parsed.success) {
    const { name, email, ...rest } = parsed.data;
    return { ok: true, request: { requesterName: name, requesterEmail: email, ...rest } };
  }

  const errors: FormErrors = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0] as FormField;
    errors[field] ??= fieldError(issue, values[field]);
  }
  return { ok: false, values, errors };
}

function fieldError(issue: z.core.$ZodIssue, typed: string): FieldError {
  if (typed.trim() === '') return { kind: 'required' };
  if (issue.code === 'too_big') return { kind: 'tooLong', max: Number(issue.maximum) };
  if (issue.message === 'domainNotAllowed') return { kind: 'domainNotAllowed' };
  return { kind: 'invalid' };
}

/** With no allowed domains set, every email is allowed. Otherwise only the exact domains, in any case. */
function isAllowedEmail(email: string, settings: Settings): boolean {
  if (settings.allowedEmailDomains.length === 0) return true;
  const domain = email.slice(email.lastIndexOf('@') + 1).toLowerCase();
  return settings.allowedEmailDomains.some((allowed) => allowed.toLowerCase() === domain);
}
