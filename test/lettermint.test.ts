/**
 * The real email sender. Every other test fakes it with the outbox, so this
 * one file calls it directly, with a fake `fetch` in place of Lettermint.
 */
import { expect, test } from 'vitest';
import type { Email } from '../src/email.js';
import { emailSenderFromEnvironment } from '../src/lettermint.js';

const email: Email = {
  to: 'mari.maasikas@example.com',
  subject: '[Kõrge] Veebileht ei avane',
  replyTo: 'operator@example.com',
  language: 'et',
  html: '<!doctype html><html lang="et"><body><p>Salajane sisu</p></body></html>',
  plainText: 'Salajane sisu',
};

const lettermintEnv = {
  LETTERMINT_API_TOKEN: 'test-token',
  EMAIL_FROM: 'Murekast <murekast@example.com>',
  LETTERMINT_BASE_URL: 'https://lettermint.example.com/v1',
};

interface SentRequest {
  url: string;
  method: string;
  headers: Headers;
  body: Record<string, unknown>;
  signal: AbortSignal | null | undefined;
}

function fakeLettermint(answer: () => Promise<Response>) {
  const requests: SentRequest[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    requests.push({
      url: String(input),
      method: init?.method ?? 'GET',
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      signal: init?.signal,
    });
    return answer();
  };
  const logs: string[] = [];
  const log = (line: string) => logs.push(line);
  return { fetch, requests, logs, log };
}

const accepted = () =>
  Promise.resolve(Response.json({ message_id: 'msg-1', status: 'pending' }, { status: 202 }));

test('sends one email to Lettermint with Reply-To set and tracking off', async () => {
  const lettermint = fakeLettermint(accepted);
  const sender = emailSenderFromEnvironment(lettermintEnv, lettermint);

  await sender.send(email);

  expect(lettermint.requests).toHaveLength(1);
  const request = lettermint.requests[0]!;
  expect(request.method).toBe('POST');
  expect(request.url).toBe('https://lettermint.example.com/v1/send');
  expect(request.headers.get('x-lettermint-token')).toBe('test-token');
  expect(request.headers.get('content-type')).toBe('application/json');
  expect(request.body).toEqual({
    from: 'Murekast <murekast@example.com>',
    to: ['mari.maasikas@example.com'],
    reply_to: ['operator@example.com'],
    subject: '[Kõrge] Veebileht ei avane',
    html: email.html,
    text: 'Salajane sisu',
    settings: { track_opens: false, track_clicks: false },
  });
  expect(lettermint.logs.join('\n')).toContain('msg-1');
});

test('an email that may be answered by email keeps its own Message-ID and carries its thread headers', async () => {
  const lettermint = fakeLettermint(accepted);
  const sender = emailSenderFromEnvironment(lettermintEnv, lettermint);
  const headers = {
    'Message-ID': '<0123456789abcdef0123456789abcdef@reply.example.com>',
    'In-Reply-To': '<fedcba9876543210fedcba9876543210@reply.example.com>',
    References: '<fedcba9876543210fedcba9876543210@reply.example.com>',
  };

  await sender.send({ ...email, replyTo: 'reply+fedcba9876543210fedcba9876543210@reply.example.com', headers });

  const body = lettermint.requests[0]!.body;
  expect(body.reply_to).toEqual(['reply+fedcba9876543210fedcba9876543210@reply.example.com']);
  expect(body.headers).toEqual({ ...headers, 'X-LM-Preserve-Message-ID': 'true' });
});

test('uses the Lettermint API address when no base URL is set', async () => {
  const lettermint = fakeLettermint(accepted);
  const { LETTERMINT_BASE_URL: _, ...env } = lettermintEnv;

  await emailSenderFromEnvironment(env, lettermint).send(email);

  expect(lettermint.requests[0]!.url).toBe('https://api.lettermint.co/v1/send');
});

test.each([
  [
    'an error answer',
    () =>
      Promise.resolve(
        Response.json({ message: 'Invalid sender', errors: { from: ['Salajane sisu'] } }, { status: 422 }),
      ),
    '422',
  ],
  ['a server error', () => Promise.resolve(new Response('Salajane sisu', { status: 500 })), '500'],
  ['no connection', () => Promise.reject(new TypeError('fetch failed')), 'fetch failed'],
  [
    'a timeout',
    () => Promise.reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError')),
    'timeout',
  ],
])('a failed send (%s) is logged and does not throw', async (_name, answer, expected) => {
  const lettermint = fakeLettermint(answer);
  const sender = emailSenderFromEnvironment(lettermintEnv, lettermint);

  await expect(sender.send(email)).resolves.toBeUndefined();

  const logged = lettermint.logs.join('\n');
  expect(logged).toContain('Email not sent');
  expect(logged).toContain(expected);
  expect(logged).toContain('mari.maasikas@example.com');
  expect(logged).not.toContain('Salajane sisu');
  expect(logged).not.toContain('test-token');
});

test('the send gives up after a while instead of holding the page', async () => {
  const lettermint = fakeLettermint(accepted);

  await emailSenderFromEnvironment(lettermintEnv, lettermint).send(email);

  const signal = lettermint.requests[0]!.signal;
  expect(signal).toBeInstanceOf(AbortSignal);
  expect(signal!.aborted).toBe(false);
});

test('without the Lettermint variables, emails are only logged', async () => {
  const lettermint = fakeLettermint(accepted);
  const sender = emailSenderFromEnvironment({}, lettermint);

  await sender.send(email);

  expect(lettermint.requests).toHaveLength(0);
  const logged = lettermint.logs.join('\n');
  expect(logged).toContain('mari.maasikas@example.com');
  expect(logged).not.toContain('Salajane sisu');
});

const emailWithLinks: Email = {
  ...email,
  html:
    '<!doctype html><html lang="et"><body><p>Salajane sisu</p>' +
    '<p><a href="http://localhost:3000/sign-in/abc?next=%2Fboard&amp;lang=et">Logi sisse</a></p>' +
    '<p><a href="http://localhost:3000/requests/42">Ava pöördumine</a></p>' +
    '<p><a href="http://localhost:3000/requests/42">Ava pöördumine</a></p>' +
    '</body></html>',
};

test('without the Lettermint variables, the links in an email are logged so a developer can open them', async () => {
  const lettermint = fakeLettermint(accepted);
  const sender = emailSenderFromEnvironment({}, lettermint);

  await sender.send(emailWithLinks);

  const logged = lettermint.logs.join('\n');
  expect(logged).toContain('http://localhost:3000/sign-in/abc?next=%2Fboard&lang=et');
  expect(logged.split('http://localhost:3000/requests/42')).toHaveLength(2);
  expect(logged).not.toContain('Salajane sisu');
  expect(logged).not.toContain('Logi sisse');
  expect(logged).not.toContain('Ava pöördumine');
});

test('the Lettermint sender never logs the links in an email', async () => {
  const lettermint = fakeLettermint(accepted);
  const sender = emailSenderFromEnvironment(lettermintEnv, lettermint);

  await sender.send(emailWithLinks);

  const logged = lettermint.logs.join('\n');
  expect(logged).not.toContain('localhost:3000');
  expect(logged).not.toContain('Salajane sisu');
});

test('on Railway without the Lettermint variables, the app refuses to start', () => {
  const lettermint = fakeLettermint(accepted);

  expect(() =>
    emailSenderFromEnvironment({ RAILWAY_ENVIRONMENT_NAME: 'production' }, lettermint),
  ).toThrow(/LETTERMINT_API_TOKEN/);
});

test('with only some Lettermint variables set, the app refuses to start', () => {
  const lettermint = fakeLettermint(accepted);

  expect(() =>
    emailSenderFromEnvironment({ LETTERMINT_API_TOKEN: 'test-token' }, lettermint),
  ).toThrow(/EMAIL_FROM/);
  expect(() =>
    emailSenderFromEnvironment({ EMAIL_FROM: 'murekast@example.com' }, lettermint),
  ).toThrow(/LETTERMINT_API_TOKEN/);
});
