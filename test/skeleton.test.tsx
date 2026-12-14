/**
 * Checks of the skeleton itself: settings, the email path, the clock, the
 * test browser and migrations. No page uses these yet, so this one file
 * calls them directly. It is the exception: every other test goes through
 * pages, as test/home.test.ts does.
 */
import { fileURLToPath } from 'node:url';
import { Hono } from 'hono';
import { setCookie } from 'hono/cookie';
import { sql } from 'kysely';
import { expect, test } from 'vitest';
import type { AppEnv } from '../src/app.js';
import { connectToDatabase } from '../src/db/database.js';
import { migrateToLatest } from '../src/db/migrate.js';
import { createMailer } from '../src/email.js';
import { settingsFromEnvironment } from '../src/settings.js';
import { Browser, FakeClock, Outbox, startApp, testSettings } from './support/app.js';
import { testDatabaseUrl } from './support/database.js';

test('settings: only the name, operator address and base URL are required', () => {
  const settings = settingsFromEnvironment({
    ORGANISATION_NAME: 'Näidisühing',
    OPERATOR_EMAIL: 'operator@example.com',
    BASE_URL: 'https://murekast.example.com/',
  });

  expect(settings.organisationName).toBe('Näidisühing');
  expect(settings.operatorEmail).toBe('operator@example.com');
  expect(settings.baseUrl).toBe('https://murekast.example.com');
  expect(settings.languages).toEqual(['et', 'en']);
  expect(settings.defaultLanguage).toBe('et');
  expect(settings.topics.map((topic) => topic.name.en)).toEqual([
    'Email & accounts',
    'Software',
    'Website',
    'Idea or feedback',
    'Other',
  ]);
  expect(settings.allowedEmailDomains).toEqual([]);
});

test('settings: languages, topics and allowed email domains can be set per deployment', () => {
  const settings = settingsFromEnvironment({
    ORGANISATION_NAME: 'Example Club',
    OPERATOR_EMAIL: 'operator@example.com',
    BASE_URL: 'https://help.example.com',
    LANGUAGES: 'en, et',
    TOPICS: JSON.stringify([{ key: 'boats', name: { et: 'Paadid', en: 'Boats' } }]),
    ALLOWED_EMAIL_DOMAINS: 'Example.com, example.org',
  });

  expect(settings.languages).toEqual(['en', 'et']);
  expect(settings.defaultLanguage).toBe('en');
  expect(settings.topics).toEqual([{ key: 'boats', name: { et: 'Paadid', en: 'Boats' } }]);
  expect(settings.allowedEmailDomains).toEqual(['example.com', 'example.org']);
});

test('settings: a missing or wrong value stops the app with its name', () => {
  expect(() => settingsFromEnvironment({ ORGANISATION_NAME: 'Näidisühing' })).toThrow(/OPERATOR_EMAIL/);
  expect(() =>
    settingsFromEnvironment({
      ORGANISATION_NAME: 'Näidisühing',
      OPERATOR_EMAIL: 'operator@example.com',
      BASE_URL: 'https://murekast.example.com',
      LANGUAGES: 'et,fi',
    }),
  ).toThrow(/LANGUAGES/);
});

test('settings: replying by email is off unless both its variables are set', () => {
  const base = { ORGANISATION_NAME: 'Näidisühing', OPERATOR_EMAIL: 'operator@example.com', BASE_URL: 'https://murekast.example.com' };

  expect(settingsFromEnvironment(base).replyByEmail).toBeUndefined();
  expect(
    settingsFromEnvironment({ ...base, REPLY_EMAIL_DOMAIN: 'Reply.Murekast.Example.com', LETTERMINT_WEBHOOK_SECRET: 'whsec_abc' }).replyByEmail,
  ).toEqual({ domain: 'reply.murekast.example.com', webhookSecret: 'whsec_abc' });
  expect(() => settingsFromEnvironment({ ...base, REPLY_EMAIL_DOMAIN: 'reply.murekast.example.com' })).toThrow(/LETTERMINT_WEBHOOK_SECRET/);
  expect(() => settingsFromEnvironment({ ...base, LETTERMINT_WEBHOOK_SECRET: 'whsec_abc' })).toThrow(/REPLY_EMAIL_DOMAIN/);
  expect(() =>
    settingsFromEnvironment({ ...base, REPLY_EMAIL_DOMAIN: 'reply+x@example.com', LETTERMINT_WEBHOOK_SECRET: 'whsec_abc' }),
  ).toThrow(/REPLY_EMAIL_DOMAIN/);
});

test('settings: the app is built from them', async () => {
  const settings = settingsFromEnvironment({
    ORGANISATION_NAME: 'Example Club',
    OPERATOR_EMAIL: 'operator@example.com',
    BASE_URL: 'https://help.example.com',
    LANGUAGES: 'en,et',
  });
  const { browser } = startApp({ settings });

  const html = await (await browser().get('/')).text();

  expect(html).toContain('<html lang="en">');
  expect(html).toContain('Example Club');
});

test('email: every email gets the operator address as Reply-To, and the outbox records it', async () => {
  const outbox = new Outbox();
  const mailer = createMailer({ ...testSettings, operatorEmail: 'operator@example.com' }, outbox);

  await mailer.send({
    to: 'mari@example.com',
    subject: 'Kinnita oma pöördumine',
    language: 'et',
    body: (
      <p>
        Tere, Mari &amp; Jüri! <a href="https://murekast.example.com/r/abc?x=1&y=2">Ava</a>
      </p>
    ),
  });

  expect(outbox.emails).toHaveLength(1);
  const email = outbox.last();
  expect(email.to).toBe('mari@example.com');
  expect(email.subject).toBe('Kinnita oma pöördumine');
  expect(email.replyTo).toBe('operator@example.com');
  expect(email.language).toBe('et');
  expect(email.html).toContain('<html lang="et">');
  expect(email.text).toBe('Tere, Mari & Jüri! Ava');
  expect(email.links).toEqual(['https://murekast.example.com/r/abc?x=1&y=2']);
  expect(outbox.to('mari@example.com')).toEqual([email]);
  expect(outbox.to('juri@example.com')).toEqual([]);
});

test('email: every email also goes out as plain text, with its links written out', async () => {
  const outbox = new Outbox();
  const mailer = createMailer({ ...testSettings, operatorEmail: 'operator@example.com' }, outbox);

  await mailer.send({
    to: 'mari@example.com',
    subject: 'Uus sõnum',
    language: 'et',
    body: (
      <div>
        <p>Tere, Mari &amp; Jüri!</p>
        <p style="white-space:pre-wrap">{'Proovi <uuesti>.\nKas "nüüd" töötab?'}</p>
        <p>
          <a href="https://murekast.example.com/r/abc?x=1&y=2" style="padding:12px">
            Ava oma pöördumine
          </a>
        </p>
        <p>
          <strong>Teema:</strong> Muu
          <br />
          <strong>Tähtsus:</strong> Tavaline
        </p>
        <ul>
          <li>
            <a href="https://murekast.example.com/requests/7">Mari</a>: Muu
          </li>
          <li>Teine</li>
        </ul>
        <p>Murekast</p>
      </div>
    ),
  });

  expect(outbox.last().plainText).toBe(
    [
      'Tere, Mari & Jüri!',
      '',
      'Proovi <uuesti>.',
      'Kas "nüüd" töötab?',
      '',
      'Ava oma pöördumine <https://murekast.example.com/r/abc?x=1&y=2>',
      '',
      'Teema: Muu',
      'Tähtsus: Tavaline',
      '',
      '- Mari <https://murekast.example.com/requests/7>: Muu',
      '- Teine',
      '',
      'Murekast',
    ].join('\n'),
  );
});

test('clock: it stands still until the test moves it', () => {
  const clock = new FakeClock();
  const start = clock.now();

  expect(clock.now()).toEqual(start);
  clock.advance({ minutes: 16 });
  expect(clock.now().getTime() - start.getTime()).toBe(16 * 60 * 1000);
  clock.advance({ days: 3, hours: 1, seconds: 5 });
  expect(clock.now().getTime() - start.getTime()).toBe(((3 * 24 + 1) * 60 + 16) * 60 * 1000 + 5000);
});

test('test browser: follows redirects, takes links from emails, and drops cookies when they expire', async () => {
  const pages = new Hono<AppEnv>();
  pages.post('/enter', (c) => {
    setCookie(c, 'visit', 'yes', { path: '/', maxAge: 60 * 60 });
    return c.redirect('/inside?from=enter', 303);
  });
  pages.get('/inside', (c) => c.text(c.req.header('Cookie') ?? 'no cookie'));
  const clock = new FakeClock();
  const browser = new Browser(pages, testSettings, clock);

  const entered = await browser.post('/enter', { name: 'Mari Maasikas' });
  expect(await entered.text()).toBe('visit=yes');
  expect(browser.location).toBe('/inside?from=enter');

  clock.advance({ minutes: 59 });
  const fromEmail = await browser.get(`${testSettings.baseUrl}/inside`);
  expect(await fromEmail.text()).toBe('visit=yes');

  clock.advance({ minutes: 2 });
  expect(await (await browser.get('/inside')).text()).toBe('no cookie');

  await expect(browser.get('https://elsewhere.example.org/')).rejects.toThrow(/outside the app/);
});

test('migrations: a file that sorts before one already applied still runs', async () => {
  // A database of its own, so the fixture migrations never mix with the app's.
  const url = new URL(testDatabaseUrl());
  const scratch = `${url.pathname.slice(1)}_migrations`;
  const admin = connectToDatabase(url.href, { maxConnections: 1 });
  await sql`drop database if exists ${sql.id(scratch)}`.execute(admin);
  await sql`create database ${sql.id(scratch)}`.execute(admin);
  url.pathname = `/${scratch}`;
  const db = connectToDatabase(url.href, { maxConnections: 1 });
  const folder = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
  try {
    expect(await migrateToLatest(db, folder('migrations-first'))).toEqual(['20261212T1200_later_name']);
    expect(await migrateToLatest(db, folder('migrations-second'))).toEqual(['20261212T1100_earlier_name']);
    expect(await migrateToLatest(db, folder('migrations-second'))).toEqual([]);

    const { rows } = await sql<{ tablename: string }>`
      select tablename from pg_tables where schemaname = 'public' order by tablename
    `.execute(db);
    expect(rows.map((row) => row.tablename)).toContain('earlier_name');
    expect(rows.map((row) => row.tablename)).toContain('later_name');
  } finally {
    await db.destroy();
    await sql`drop database if exists ${sql.id(scratch)}`.execute(admin);
    await admin.destroy();
  }
});
