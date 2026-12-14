import { createHash } from 'node:crypto';
import type { MiddlewareHandler } from 'hono';
import { csrf } from 'hono/csrf';
import { secureHeaders } from 'hono/secure-headers';
import { imageFieldScript } from './request-form/image-field.js';
import type { Settings } from './settings.js';

/**
 * What every answer tells the browser, and the one check on every form
 * before any page sees it. Both are mounted once, in `app.tsx`.
 */

/** A script the pages carry in their own HTML is allowed by the hash of its exact text. */
const scriptHash = (script: string) => `'sha256-${createHash('sha256').update(script).digest('base64')}'`;

/**
 * The headers of every answer:
 * - the page may load only the app's own stylesheet and images, run only
 *   the request form's one script, and send its forms only to the app;
 * - no other site may show it in a frame;
 * - the browser comes back over HTTPS, to this address only: the
 *   organisation's other sites are not the app's to decide for;
 * - the address of a page is not passed on to other sites, since a request
 *   page's address holds its secret. `same-origin`, not `no-referrer`,
 *   which would make browsers send `Origin: null` with the app's own forms.
 *
 * A route that sets a stricter header of its own (an image is served with
 * `default-src 'none'; sandbox`) keeps it.
 *
 * A new script in a page is added to `script-src` here, by its hash; a
 * page that needs a file from elsewhere doesn't get one.
 */
export function browserRules(): MiddlewareHandler {
  return secureHeaders({
    overwrite: false,
    contentSecurityPolicy: {
      defaultSrc: ["'none'"],
      scriptSrc: [scriptHash(imageFieldScript)],
      styleSrc: ["'self'"],
      imgSrc: ["'self'"],
      formAction: ["'self'"],
      baseUri: ["'none'"],
      frameAncestors: ["'none'"],
    },
    xFrameOptions: 'DENY',
    strictTransportSecurity: 'max-age=15552000',
    referrerPolicy: 'same-origin',
    permissionsPolicy: { camera: [], geolocation: [], microphone: [] },
  });
}

/**
 * A form is taken only from the app's own pages: the browser must say the
 * post is same-origin (`Sec-Fetch-Site`), or name the app's address as its
 * `Origin`. That address is `BASE_URL`, not the one the request came to:
 * behind the host's proxy the app sees `http://`. Anything else gets 403,
 * so another site can't make a signed-in browser assign, write or sign out.
 *
 * `except` is for posts that don't come from a browser and prove who sent
 * them another way: the email provider's signed webhook.
 */
export function ownFormsOnly(settings: Settings, except: readonly string[]): MiddlewareHandler {
  const check = csrf({ origin: new URL(settings.baseUrl).origin });
  return async (c, next) => {
    if (except.includes(c.req.path)) return next();
    return check(c, next);
  };
}
