import { Hono } from 'hono';
import { requireStaff, type StaffEnv } from '../accounts/guard.js';
import type { AppDeps, AppEnv } from '../app.js';
import { findRequest, mayOpenRequest } from '../requests/lifecycle.js';
import { requestImage } from './store.js';

/**
 * `/requests/<id>/image`: the image a requester attached, for staff who may
 * open the request (`mayOpenRequest`), so whoever may open a request may
 * see its image and nobody else. Anyone else gets a plain 404. The bytes
 * are only ever served with the type found in them, never sniffed, and a
 * HEIC is a download, since most browsers can't show one.
 */
export function requestImageRoutes(deps: AppDeps): Hono<AppEnv> {
  const staff = new Hono<StaffEnv>();

  staff.get('/requests/:id/image', requireStaff(deps), async (c) => {
    const request = await findRequest(deps.db, c.req.param('id'));
    if (!request || !mayOpenRequest(c.var.account, request)) return c.notFound();
    const image = await requestImage(deps.db, request.id);
    if (!image) return c.notFound();

    return c.body(new Uint8Array(image.data), 200, {
      'Content-Type': image.contentType,
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition':
        image.contentType === 'image/heic' ? `attachment; filename="request-${request.id}.heic"` : 'inline',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, no-store',
    });
  });

  const routes = new Hono<AppEnv>();
  routes.route('/', staff);
  return routes;
}
