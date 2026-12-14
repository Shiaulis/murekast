import type { Context } from 'hono';
import type { Child } from 'hono/jsx';
import type { AppEnv } from '../app.js';
import { Layout } from '../layout/layout.js';

/**
 * Every sign-in page is one card in the middle of the page; only what is in
 * the card changes. `below` goes under the card.
 */
export function SignInCard(props: { c: Context<AppEnv>; title: string; children?: Child; below?: Child }) {
  return (
    <Layout c={props.c} title={props.title}>
      <div class="sign-in">
        <div class="sign-in-card">{props.children}</div>
        {props.below}
      </div>
    </Layout>
  );
}
