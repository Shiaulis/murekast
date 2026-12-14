import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { startApp } from './support/app.js';
import { png } from './support/images.js';
import { newestRequestPath } from './support/assign.js';
import { sendConfirmedRequest } from './support/requests.js';
import { signedInOperator } from './support/staff.js';

test('every page tells the browser to load only the app’s own files and never to show it in a frame', async () => {
  const { browser } = startApp();

  for (const path of ['/', '/request', '/sign-in', '/no-such-page']) {
    const page = await browser().get(path);
    const policy = page.headers.get('Content-Security-Policy') ?? '';

    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("style-src 'self'");
    expect(policy).toContain("img-src 'self'");
    expect(policy).toContain("form-action 'self'");
    expect(policy).toContain("base-uri 'none'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).not.toContain('unsafe-inline');
    expect(page.headers.get('X-Frame-Options')).toBe('DENY');
    expect(page.headers.get('X-Content-Type-Options')).toBe('nosniff');
  }
});

test('a page asks for HTTPS on its own address only, and keeps its address from other sites', async () => {
  const page = await startApp().browser().get('/');

  // Not includeSubDomains: the organisation's other sites are not the app's to decide for.
  expect(page.headers.get('Strict-Transport-Security')).toMatch(/^max-age=[0-9]+$/);
  // A request page's address holds its secret. `same-origin` rather than `no-referrer`,
  // which would make browsers send `Origin: null` with the app's own forms.
  expect(page.headers.get('Referrer-Policy')).toBe('same-origin');
});

test('the request form’s one script is the only script a page may run', async () => {
  const page = await startApp().browser().get('/request');
  const scripts = [...(await page.text()).matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]!);
  const policy = page.headers.get('Content-Security-Policy') ?? '';

  expect(scripts).toHaveLength(1);
  const hash = createHash('sha256').update(scripts[0]!).digest('base64');
  expect(policy).toContain(`script-src 'sha256-${hash}'`);
});

test('an image keeps its own stricter rules', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await sendConfirmedRequest(app, { image: png() });

  const view = await (await operator.get(newestRequestPath(app))).text();
  const image = await operator.get(/(?:src|href)="([^"]*\/image[^"]*)"/.exec(view)![1]!);

  expect(image.headers.get('Content-Type')).toBe('image/png');
  expect(image.headers.get('Content-Security-Policy')).toBe("default-src 'none'; sandbox");
});

/** A form post to sign-out as some site's page would send it; nobody is signed in, so it changes nothing. */
function post(app: ReturnType<typeof startApp>, headers: Record<string, string>) {
  return app.app.request(`${app.settings.baseUrl}/sign-out`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
    body: '',
  });
}

test('a form posted from another site is refused', async () => {
  const app = startApp();

  expect((await post(app, { Origin: 'https://evil.example' })).status).toBe(403);
  expect((await post(app, { Origin: 'null' })).status).toBe(403);
  expect((await post(app, { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403);
  expect((await post(app, { 'Sec-Fetch-Site': 'same-site' })).status).toBe(403);
  // Neither header: not a browser's form.
  expect((await post(app, {})).status).toBe(403);
});

test('a form posted from the app’s own page goes through', async () => {
  const app = startApp();

  expect((await post(app, { Origin: app.settings.baseUrl })).status).toBe(303);
  // An older browser sends only Origin, a newer one also says where the form was.
  expect((await post(app, { 'Sec-Fetch-Site': 'same-origin' })).status).toBe(303);
});

test('the app’s address is the one in its settings, not the one the host’s proxy asked for', async () => {
  const app = startApp();

  // Behind the proxy the app sees `http://`, while the browser is on `https://`.
  const response = await app.app.request('http://murekast.example.com/sign-out', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://murekast.example.com' },
    body: '',
  });

  expect(response.status).toBe(303);
});
