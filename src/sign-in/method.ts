import type { Context, Hono } from 'hono';
import type { AppDeps, AppEnv } from '../app.js';

/**
 * A way to sign in. Accounts and sessions know nothing about any of them.
 *
 * A method is given the app's parts and one function, `signIn`. It returns
 * its own pages (under `/sign-in`), keeps its own tables, and once it has
 * made sure who is there it calls `signIn(c, accountId)`, which starts the
 * session and answers the request. The one-time email link
 * (`email-link.tsx`) is the only method now; a password or passkey method
 * would be another function of this type, mounted beside it in
 * `routes.tsx`, with no change to accounts.
 */
export type SignInMethod = (deps: AppDeps, signIn: SignIn) => Hono<AppEnv>;

/** Starts a session on this device for the account and sends the browser on. */
export type SignIn = (c: Context<AppEnv>, accountId: number) => Promise<Response>;
