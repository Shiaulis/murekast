import { expect, test } from 'vitest';
import { startApp } from './support/app.js';
import { signedInHandler, signedInOperator } from './support/staff.js';

test('the home page leads to the request form and to signing in', async () => {
  const { browser } = startApp();

  const html = await (await browser().get('/?lang=en')).text();

  expect(html).toContain('href="/request"');
  expect(html).toContain('Send a request');
  expect(html).toContain('href="/sign-in"');
  expect(html).toContain('Staff sign-in');
});

test('a public page has no staff menu', async () => {
  const { browser } = startApp();

  const html = await (await browser().get('/')).text();

  expect(html).not.toContain('class="staff-menu"');
  expect(html).not.toContain('href="/board"');
});

test('every staff page of an operator leads to the other staff pages and to signing out', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);

  for (const address of ['/staff', '/board', '/triage', '/staff/profile', '/staff/accounts']) {
    const html = await (await operator.get(address)).text();
    const menu = html.slice(html.indexOf('class="staff-menu"'), html.indexOf('</header>'));

    expect(menu, address).toContain('href="/staff"');
    expect(menu, address).toContain('href="/board"');
    expect(menu, address).toContain('href="/triage"');
    expect(menu, address).toContain('href="/staff/accounts"');
    expect(menu, address).toContain('href="/staff/profile"');
    expect(menu, address).toContain('action="/sign-out"');
  }
});

test('the organisation name on a staff page leads to the staff page, not the public home', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);

  const html = await (await operator.get('/board')).text();

  expect(html).toContain('<a class="site-name" href="/staff">');
});

test('a handler gets the menu without the operator pages', async () => {
  const app = startApp();
  const handler = await signedInHandler(app);

  const html = await (await handler.get('/board')).text();
  const menu = html.slice(html.indexOf('class="staff-menu"'), html.indexOf('</header>'));

  expect(menu).toContain('href="/staff"');
  expect(menu).toContain('href="/board"');
  expect(menu).toContain('href="/staff/profile"');
  expect(menu).toContain('action="/sign-out"');
  expect(html).not.toContain('href="/triage"');
  expect(html).not.toContain('href="/staff/accounts"');
});
