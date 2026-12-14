import { z } from 'zod';
import { allLanguages, type Language } from './i18n.js';

/**
 * What differs between deployments (ADR 0001). The code has no concept of an
 * organisation: its name, operator address, topics and languages come from here.
 */
export interface Settings {
  organisationName: string;
  /** Reply-To of every email. */
  operatorEmail: string;
  /** Where the app is reached, without a trailing slash. Used for links in emails. */
  baseUrl: string;
  /** Languages offered, the default first. */
  languages: readonly Language[];
  defaultLanguage: Language;
  topics: readonly Topic[];
  /** When not empty, the request form accepts only emails from these domains. */
  allowedEmailDomains: readonly string[];
  /** How many "Confirm your request" emails may be sent in a day before the rest wait in Unconfirmed. */
  confirmationEmailsPerDay: number;
  /**
   * Replying by email. Unset, it is off: every email's Reply-To is
   * the operator address and the inbound webhook answers 404.
   */
  replyByEmail?: ReplyByEmailSettings;
}

/** Where replies are received, and the secret the inbound webhook is signed with. */
export interface ReplyByEmailSettings {
  /** The domain of the reply addresses, for example `reply.murekast.example.com`. Lower case. */
  domain: string;
  /** The webhook's signing secret, as Lettermint shows it (`whsec_...`). */
  webhookSecret: string;
}

/** `key` is what gets stored on a request; `name` is what people see. */
export interface Topic {
  key: string;
  name: Record<Language, string>;
}

export const defaultTopics: readonly Topic[] = [
  { key: 'email-accounts', name: { et: 'E-post ja kontod', en: 'Email & accounts' } },
  { key: 'software', name: { et: 'Tarkvara', en: 'Software' } },
  { key: 'website', name: { et: 'Veebileht', en: 'Website' } },
  { key: 'idea-feedback', name: { et: 'Idee või tagasiside', en: 'Idea or feedback' } },
  { key: 'other', name: { et: 'Muu', en: 'Other' } },
];

const commaList = (value: string) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');

const topicSchema = z.object({
  key: z.string().regex(/^[a-z0-9-]+$/),
  name: z.object({ et: z.string().min(1), en: z.string().min(1) }),
});

const environmentSchema = z
  .object({
    ORGANISATION_NAME: z.string().min(1),
    OPERATOR_EMAIL: z.email(),
    BASE_URL: z.url().transform((url) => url.replace(/\/+$/, '')),
    LANGUAGES: z
      .string()
      .default('et,en')
      .transform(commaList)
      .pipe(z.array(z.enum(allLanguages)).min(1)),
    TOPICS: z
      .string()
      .optional()
      .transform((json, ctx) => {
        if (json === undefined) return defaultTopics;
        try {
          return JSON.parse(json) as unknown;
        } catch {
          ctx.addIssue({ code: 'custom', message: 'TOPICS must be JSON' });
          return z.NEVER;
        }
      })
      .pipe(z.array(topicSchema).min(1)),
    ALLOWED_EMAIL_DOMAINS: z
      .string()
      .default('')
      .transform((value) => commaList(value.toLowerCase())),
    CONFIRMATION_EMAILS_PER_DAY: z.coerce.number().int().min(1).default(50),
    REPLY_EMAIL_DOMAIN: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/, 'a domain such as reply.example.com')
      .optional(),
    LETTERMINT_WEBHOOK_SECRET: z.string().min(1).optional(),
  })
  .superRefine((env, ctx) => {
    // Both or neither, as for Lettermint's sending pair: one alone is a mistake.
    if (env.REPLY_EMAIL_DOMAIN !== undefined && env.LETTERMINT_WEBHOOK_SECRET === undefined) {
      ctx.addIssue({ code: 'custom', path: ['LETTERMINT_WEBHOOK_SECRET'], message: 'needed with REPLY_EMAIL_DOMAIN' });
    }
    if (env.LETTERMINT_WEBHOOK_SECRET !== undefined && env.REPLY_EMAIL_DOMAIN === undefined) {
      ctx.addIssue({ code: 'custom', path: ['REPLY_EMAIL_DOMAIN'], message: 'needed with LETTERMINT_WEBHOOK_SECRET' });
    }
  });

/** Reads the settings from environment variables. Throws with every problem listed. */
export function settingsFromEnvironment(env: Record<string, string | undefined>): Settings {
  const parsed = environmentSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Settings are wrong:\n${z.prettifyError(parsed.error)}`);
  }
  const languages = parsed.data.LANGUAGES;
  return {
    organisationName: parsed.data.ORGANISATION_NAME,
    operatorEmail: parsed.data.OPERATOR_EMAIL,
    baseUrl: parsed.data.BASE_URL,
    languages,
    defaultLanguage: languages[0]!,
    topics: parsed.data.TOPICS,
    allowedEmailDomains: parsed.data.ALLOWED_EMAIL_DOMAINS,
    confirmationEmailsPerDay: parsed.data.CONFIRMATION_EMAILS_PER_DAY,
    ...(parsed.data.REPLY_EMAIL_DOMAIN !== undefined &&
      parsed.data.LETTERMINT_WEBHOOK_SECRET !== undefined && {
        replyByEmail: { domain: parsed.data.REPLY_EMAIL_DOMAIN, webhookSecret: parsed.data.LETTERMINT_WEBHOOK_SECRET },
      }),
  };
}
