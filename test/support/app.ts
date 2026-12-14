import type { Hono } from 'hono';
import { createApp, type AppEnv } from '../../src/app.js';
import type { Clock } from '../../src/clock.js';
import type { Email, EmailSender } from '../../src/email.js';
import { openedField } from '../../src/request-form/sent-too-fast.js';
import { defaultTopics, type Settings } from '../../src/settings.js';
import { testDatabase } from './database.js';

/**
 * Starts the app for a test: real database, a clock the test moves, and an
 * outbox that records emails instead of sending them.
 *
 *   const { browser, outbox, clock } = startApp();
 *   const requester = browser();
 *   await requester.post('/request', { name: 'Mari Maasikas', ... });
 *   clock.advance({ minutes: 16 });
 *   const page = await requester.get(outbox.last().links[0]!);
 *   expect(await page.text()).toContain('...');
 */
export function startApp(options: { settings?: Partial<Settings> } = {}): TestApp {
  const settings = { ...testSettings, ...options.settings };
  const clock = new FakeClock();
  const outbox = new Outbox();
  const app = createApp({ db: testDatabase(), settings, clock, emailSender: outbox });
  return { app, settings, clock, outbox, browser: (options) => new Browser(app, settings, clock, options) };
}

export interface TestApp {
  app: Hono<AppEnv>;
  settings: Settings;
  clock: FakeClock;
  outbox: Outbox;
  /**
   * A new browser with no cookies: one per person in the test. `address` is
   * the internet address it sends from, as Railway passes it on.
   */
  browser(options?: BrowserOptions): Browser;
}

/** Only invented names and example.com addresses. */
export const testSettings: Settings = {
  organisationName: 'Näidisühing',
  operatorEmail: 'operator@example.com',
  baseUrl: 'https://murekast.example.com',
  languages: ['et', 'en'],
  defaultLanguage: 'et',
  topics: defaultTopics,
  allowedEmailDomains: [],
  confirmationEmailsPerDay: 50,
};

/** Starts on Monday 14 December 2026, 10:00 in Tallinn, and moves only when told to. */
export class FakeClock implements Clock {
  private time = new Date('2026-12-14T08:00:00Z').getTime();

  now(): Date {
    return new Date(this.time);
  }

  advance(by: { days?: number; hours?: number; minutes?: number; seconds?: number }): void {
    const seconds =
      (by.days ?? 0) * 86400 + (by.hours ?? 0) * 3600 + (by.minutes ?? 0) * 60 + (by.seconds ?? 0);
    this.time += seconds * 1000;
  }
}

export interface RecordedEmail extends Email {
  /** The body as a reader sees it: no tags, single spaces. */
  text: string;
  /** Every link in the body, in order. */
  links: string[];
}

/** The email sender used in tests: nothing leaves, everything is recorded. */
export class Outbox implements EmailSender {
  readonly emails: RecordedEmail[] = [];

  async send(email: Email): Promise<void> {
    const links = [...email.html.matchAll(/href="([^"]*)"/g)].map((match) => decode(match[1]!));
    const text = decode(email.html.replace(/<[^>]*>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    this.emails.push({ ...email, text, links });
  }

  /** Emails sent to one address, oldest first. */
  to(address: string): RecordedEmail[] {
    return this.emails.filter((email) => email.to === address);
  }

  /** The newest email. Fails the test if there is none. */
  last(): RecordedEmail {
    const email = this.emails.at(-1);
    if (!email) throw new Error('The outbox is empty');
    return email;
  }
}

function decode(html: string): string {
  return html
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

type FormFields = Record<string, string | Blob>;

export interface BrowserOptions {
  /** The internet address the browser sends from, in the `X-Real-IP` header Railway's edge sets. */
  address?: string;
}

/**
 * Acts like one person's browser: keeps cookies, follows redirects, and
 * takes both paths (`/board`) and the full links found in emails. Cookies
 * expire by the test's clock.
 */
export class Browser {
  /**
   * Where the browser ended up after the last call, for example
   * `/board?lang=en` or `/requests/5#messages`. As in a real browser, the
   * part after `#` stays in the address but is never sent to the app.
   */
  location = '';
  private readonly cookies = new Map<string, { value: string; expires?: number }>();

  constructor(
    private readonly app: Hono<AppEnv>,
    private readonly settings: Settings,
    private readonly clock: FakeClock,
    private readonly options: BrowserOptions = {},
  ) {}

  get(address: string): Promise<Response> {
    return this.request('GET', address);
  }

  /**
   * Sends a form the way a page would. A Blob value is sent as a file.
   *
   * The request form carries the signed time it was opened, and one sent
   * within 3 seconds of that is suspected spam. Unless the test gives the
   * `opened` field itself, a post to `/request` first opens the form a
   * minute earlier by the clock, as a person filling it in would, and the
   * clock ends where it was.
   */
  async post(address: string, fields: FormFields = {}): Promise<Response> {
    const path = new URL(address, this.settings.baseUrl).pathname;
    if (path === '/request' && !(openedField in fields)) {
      fields = { [openedField]: await this.openedAMinuteAgo(), ...fields };
    }
    return this.request('POST', address, fields);
  }

  /** The `opened` field of the request form, as the form opened a minute ago carries it. */
  async openedAMinuteAgo(): Promise<string> {
    this.clock.advance({ minutes: -1 });
    try {
      return openedFieldOf(await (await this.app.request(new URL('/request', this.settings.baseUrl).href)).text());
    } finally {
      this.clock.advance({ minutes: 1 });
    }
  }

  private async request(method: string, address: string, fields?: FormFields): Promise<Response> {
    let url = new URL(address, this.settings.baseUrl);
    for (let redirects = 0; redirects <= 10; redirects++) {
      if (url.origin !== new URL(this.settings.baseUrl).origin) {
        throw new Error(`The browser was sent outside the app: ${url.href}`);
      }
      const headers = new Headers();
      const cookie = this.cookieHeader();
      if (cookie) headers.set('Cookie', cookie);
      if (this.options.address) headers.set('X-Real-IP', this.options.address);
      let body: ArrayBuffer | undefined;
      if (method === 'POST') {
        // Sent as multipart/form-data with its length, as a browser sends a form.
        const form = new FormData();
        for (const [name, value] of Object.entries(fields ?? {})) form.append(name, value);
        const encoded = new Response(form);
        body = await encoded.arrayBuffer();
        headers.set('Content-Type', encoded.headers.get('Content-Type')!);
        headers.set('Content-Length', String(body.byteLength));
        // A browser names the page's site with every form; the app takes forms only from its own.
        headers.set('Origin', new URL(this.settings.baseUrl).origin);
      }

      const sent = new URL(url);
      sent.hash = '';
      const response = await this.app.request(sent.href, { method, headers, body });
      this.remember(response);
      this.location = url.pathname + url.search + url.hash;

      const next = response.headers.get('Location');
      if (response.status < 300 || response.status >= 400 || !next) return response;
      url = new URL(next, url);
      if (response.status !== 307 && response.status !== 308) method = 'GET';
    }
    throw new Error('Too many redirects');
  }

  private cookieHeader(): string {
    const now = this.clock.now().getTime();
    const pairs: string[] = [];
    for (const [name, cookie] of this.cookies) {
      if (cookie.expires !== undefined && cookie.expires <= now) this.cookies.delete(name);
      else pairs.push(`${name}=${cookie.value}`);
    }
    return pairs.join('; ');
  }

  private remember(response: Response): void {
    for (const line of response.headers.getSetCookie()) {
      const [pair, ...attributes] = line.split(';').map((part) => part.trim());
      const separator = pair!.indexOf('=');
      const name = pair!.slice(0, separator);
      const value = pair!.slice(separator + 1);
      let expires: number | undefined;
      for (const attribute of attributes) {
        const [key, setting = ''] = attribute.split('=');
        if (key!.toLowerCase() === 'max-age') {
          expires = this.clock.now().getTime() + Number(setting) * 1000;
          break;
        }
        if (key!.toLowerCase() === 'expires') expires = new Date(setting).getTime();
      }
      this.cookies.set(name, { value, expires });
    }
  }
}

/** The value of the request form's `opened` field in a page. */
export function openedFieldOf(html: string): string {
  const value = new RegExp(`name="${openedField}" value="([^"]*)"`).exec(html)?.[1];
  if (!value) throw new Error('The page has no request form');
  return value;
}

/**
 * The header a browser sends with a form from one of the app's own pages,
 * for the few tests that post without a `Browser`:
 *
 *   await app.app.request(link, { method: 'POST', headers: fromOwnPage(app) });
 */
export function fromOwnPage(app: Pick<TestApp, 'settings'>): { Origin: string } {
  return { Origin: new URL(app.settings.baseUrl).origin };
}
