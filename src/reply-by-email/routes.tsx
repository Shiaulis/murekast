import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { requireOperator, requireStaff, type StaffEnv } from '../accounts/guard.js';
import type { AppDeps, AppEnv } from '../app.js';
import { isSignedByLettermint, readLettermintWebhook, signatureHeader } from '../lettermint-inbound.js';
import { findRequest, mayOpenRequest } from '../requests/lifecycle.js';
import { triagePath } from '../triage/routes.js';
import { receiveEmail } from './receive.js';
import { messageImage } from './store.js';

/** Where Lettermint posts each received email. Registered as the inbound route's webhook. */
export const inboundWebhookPath = '/email/inbound';

/**
 * Lettermint takes emails of up to 25 MB, and attachments grow by a third
 * as Base64: a webhook larger than this is not one of theirs.
 */
const maxWebhookBytes = 40 * 1024 * 1024;

/**
 * Replying by email:
 * - `POST /email/inbound`: Lettermint's webhook. While replying by email
 *   is off it answers 404, as for any address the app doesn't have. A
 *   webhook that isn't signed with the secret, or is older than five
 *   minutes, gets 401, which Lettermint does not send again. Every email
 *   the app understood gets 200, posted or not, so it isn't sent again;
 *   a failure of the app's own, or an email it can't read, gets 500, and
 *   Lettermint sends it again later.
 * - `POST /received-emails/<id>/dismiss`: an operator dismisses an unposted email.
 * - `GET /requests/<id>/message-images/<image id>`: an image that came with
 *   a message by email, for staff who may open the request.
 */
export function replyByEmailRoutes(deps: AppDeps): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.post(
    inboundWebhookPath,
    async (c, next) => {
      if (!deps.settings.replyByEmail) return c.notFound();
      await next();
    },
    bodyLimit({ maxSize: maxWebhookBytes, onError: (c) => c.text('Too large', 413) }),
    async (c) => {
      const settings = deps.settings.replyByEmail!;
      const raw = new Uint8Array(await c.req.arrayBuffer());
      if (!isSignedByLettermint(settings.webhookSecret, c.req.header(signatureHeader), raw, deps.clock.now())) {
        console.log('Email webhook refused: wrong or old signature');
        return c.text('Wrong signature', 401);
      }
      const webhook = readLettermintWebhook(raw);
      if (webhook.kind === 'other') return c.text(`Ignored: ${webhook.event}`.slice(0, 100), 200);
      if (webhook.kind === 'unreadable') {
        // 500, not 400: Lettermint sends it again for about 14 hours, time to fix the app without losing the email.
        console.log(`Email webhook unreadable: ${webhook.problem}`.slice(0, 300));
        return c.text('Unreadable', 500);
      }
      const received = await receiveEmail(deps, webhook.email);
      return c.text(received.outcome, 200);
    },
  );

  const staff = new Hono<StaffEnv>();

  staff.post('/received-emails/:id/dismiss', requireOperator(deps), async (c) => {
    const id = c.req.param('id');
    if (/^[1-9][0-9]{0,17}$/.test(id)) {
      // Only an unposted one: the original of a posted message stays with it.
      await deps.db.deleteFrom('received_emails').where('id', '=', id).where('outcome', '!=', 'posted').execute();
    }
    return c.redirect(`${triagePath}#unposted-emails`, 303);
  });

  staff.get('/requests/:id/message-images/:imageId', requireStaff(deps), async (c) => {
    const request = await findRequest(deps.db, c.req.param('id'));
    if (!request || !mayOpenRequest(c.var.account, request)) return c.notFound();
    const image = await messageImage(deps.db, request.id, c.req.param('imageId'));
    if (!image) return c.notFound();

    // As the form's image is served: only with the type found in it, never sniffed.
    return c.body(new Uint8Array(image.data), 200, {
      'Content-Type': image.contentType,
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition':
        image.contentType === 'image/heic' ? `attachment; filename="request-${request.id}-image-${image.id}.heic"` : 'inline',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, no-store',
    });
  });

  routes.route('/', staff);
  return routes;
}
