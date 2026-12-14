import { expect, test } from 'vitest';
import { fromOwnPage, startApp, type TestApp } from './support/app.js';
import { heic, jpeg, mb, png, textFile } from './support/images.js';
import { sendConfirmedRequest, sendRequest, validRequestForm } from './support/requests.js';
import { signedInHandler, signedInOperator } from './support/staff.js';

/** The staff address of the newest request, from the operator email about it. */
function newestRequestPath(app: TestApp): string {
  return new URL(app.outbox.to('operator.olev@example.com').at(-1)!.links[0]!).pathname;
}

/** Checks that what the requester typed is on the form again. */
function expectTypedValuesKept(html: string): void {
  expect(html).toContain('value="Mari Maasikas"');
  expect(html).toContain('value="mari@example.com"');
  expect(html).toContain('Kodulehe üritustekalender ei avane.');
  expect(html).toMatch(/value="website" checked/);
  expect(html).toMatch(/value="major" checked/);
}

test('the form offers one optional image, after the description, and says which kinds and how large', async () => {
  const { browser } = startApp();

  const html = await (await browser().get('/request')).text();

  expect(html).toContain('enctype="multipart/form-data"');
  expect(html).toMatch(/<input type="file" id="image" name="image" accept="[^"]*image\/png[^"]*"/);
  expect(html.indexOf('name="image"')).toBeGreaterThan(html.indexOf('name="description"'));
  expect(html).toContain('PNG, JPG või HEIC, kuni 10 MB');
});

test('the form warns about a too-large image as soon as it is chosen, before anything is sent', async () => {
  const { browser } = startApp();

  const html = await (await browser().get('/request?lang=en')).text();

  // Empty until the page's script finds a chosen file over 10 MB; the server still checks it too.
  expect(html).toContain(
    '<p class="error" id="image-too-large" aria-live="polite" data-message="The image is too large: at most 10 MB."></p>',
  );
  expect(html).toMatch(/<input type="file"[^>]*aria-describedby="[^"]*image-too-large/);
  expect(html).toContain('<script>');
  expect(html).toContain(String(10 * 1024 * 1024));
});

test('a request without an image is sent as before, with or without an empty file field', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);

  await sendConfirmedRequest(app);
  await sendConfirmedRequest(app, { email: 'tiina@example.com', image: new File([], '') });

  const html = await (await operator.get(newestRequestPath(app))).text();
  expect(html).toContain('Pilti ei lisatud.');
  expect(html).not.toContain('<img');
  const image = await operator.get(`${newestRequestPath(app)}/image`);
  expect(image.status).toBe(404);
});

test('an operator sees a PNG inline in the request view, served as a PNG that is never sniffed', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const sent = png('screenshot.png');

  await sendConfirmedRequest(app, { image: sent });

  const path = newestRequestPath(app);
  const html = await (await operator.get(path)).text();
  expect(html).toContain(`<img src="${path}/image"`);
  const image = await operator.get(`${path}/image`);
  expect(image.status).toBe(200);
  expect(image.headers.get('Content-Type')).toBe('image/png');
  expect(image.headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect(image.headers.get('Content-Disposition')).toBe('inline');
  expect(new Uint8Array(await image.arrayBuffer())).toEqual(new Uint8Array(await sent.arrayBuffer()));
});

test('a JPG shows inline too, named .jpg or .jpeg, in any case', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);

  for (const [email, name] of [
    ['jaan@example.com', 'photo.jpg'],
    ['juta@example.com', 'PHOTO.JPEG'],
  ] as const) {
    await sendConfirmedRequest(app, { email, image: jpeg(name) });
    const path = newestRequestPath(app);
    expect(await (await operator.get(path)).text()).toContain(`<img src="${path}/image"`);
    expect((await operator.get(`${path}/image`)).headers.get('Content-Type')).toBe('image/jpeg');
  }
});

test('a HEIC is offered as a download, not shown', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { language: 'en' });

  await sendConfirmedRequest(app, { image: heic('IMG_0001.HEIC') });

  const path = newestRequestPath(app);
  const html = await (await operator.get(path)).text();
  expect(html).not.toContain('<img');
  expect(html).toContain(`href="${path}/image"`);
  expect(html).toContain('Download the image (HEIC)');
  const image = await operator.get(`${path}/image`);
  expect(image.status).toBe(200);
  expect(image.headers.get('Content-Type')).toBe('image/heic');
  expect(image.headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect(image.headers.get('Content-Disposition')).toMatch(/^attachment; filename="request-\d+\.heic"$/);
});

test('a HEIC is accepted when the browser declares no type for it, and with other HEIC brands', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);

  await sendConfirmedRequest(app, { email: 'a@example.com', image: heic('a.heic', { type: '' }) });
  expect((await operator.get(`${newestRequestPath(app)}/image`)).status).toBe(200);
  await sendConfirmedRequest(app, {
    email: 'b@example.com',
    image: heic('b.heif', { type: 'image/heif', majorBrand: 'mif1', compatibleBrands: ['heix'] }),
  });
  expect((await operator.get(`${newestRequestPath(app)}/image`)).status).toBe(200);
  await sendConfirmedRequest(app, {
    email: 'c@example.com',
    image: heic('c.heic', { type: 'application/octet-stream', majorBrand: 'hevc', compatibleBrands: [] }),
  });
  expect((await operator.get(`${newestRequestPath(app)}/image`)).status).toBe(200);
});

test.each([
  ['HTML named like a PNG', textFile('picture.png', '<html><script>alert(1)</script></html>', 'image/png')],
  ['a PNG named like a JPG', png('picture.jpg', { type: 'image/jpeg' })],
  ['a PNG declared as a JPG', png('picture.png', { type: 'image/jpeg' })],
  ['a JPG named .png', jpeg('picture.png')],
  ['a PDF', textFile('form.pdf', '%PDF-1.7', 'application/pdf')],
  ['a PNG with no extension', png('picture')],
  ['an AVIF named like a HEIC', heic('picture.heic', { majorBrand: 'avif', compatibleBrands: ['mif1', 'miaf'] })],
  ['a generic HEIF with no HEVC brand', heic('picture.heic', { majorBrand: 'mif1', compatibleBrands: ['miaf'] })],
  ['an MP4 named like a HEIC', heic('picture.heic', { majorBrand: 'isom', compatibleBrands: ['mp41'] })],
])('%s is refused, with everything typed kept and nothing sent', async (_kind, image) => {
  const { browser, outbox } = startApp();

  const response = await browser().post('/request', { ...validRequestForm, image });
  const html = await response.text();

  expect(response.status).toBe(422);
  expect(html).toContain('id="image-error"');
  expect(html).toContain('Lisa pilt PNG, JPG või HEIC vormingus.');
  expect(html).toContain('Vali pilt uuesti');
  expectTypedValuesKept(html);
  expect(outbox.emails).toEqual([]);
});

test('an image of exactly 10 MB is accepted', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);

  await sendConfirmedRequest(app, { image: jpeg('large.jpg', { size: 10 * mb }) });

  const image = await operator.get(`${newestRequestPath(app)}/image`);
  expect((await image.arrayBuffer()).byteLength).toBe(10 * mb);
});

test('an image just over 10 MB is refused, with everything typed kept', async () => {
  const { browser, outbox } = startApp();

  const response = await browser().post('/request', {
    ...validRequestForm,
    image: jpeg('large.jpg', { size: 10 * mb + 1 }),
  });
  const html = await response.text();

  expect(response.status).toBe(422);
  expect(html).toContain('id="image-error"');
  expect(html).toContain('Pilt on liiga suur: kõige rohkem 10 MB.');
  expectTypedValuesKept(html);
  expect(outbox.emails).toEqual([]);
});

test('a far larger upload is refused by its length without reading it all, with everything typed kept', async () => {
  const { browser, outbox } = startApp({ settings: { languages: ['et', 'en'] } });

  const response = await browser().post('/request?lang=en', {
    ...validRequestForm,
    image: jpeg('huge.jpg', { size: 40 * mb }),
  });
  const html = await response.text();

  expect(response.status).toBe(413);
  expect(html).toContain('<html lang="en">');
  expect(html).toContain('id="image-error"');
  expect(html).toContain('The image is too large: at most 10 MB.');
  expect(html).toContain('Choose the image again');
  expect(html).toContain('value="Mari Maasikas"');
  expect(html).toContain('Kodulehe üritustekalender ei avane.');
  expect(html).toMatch(/value="major" checked/);
  expect(outbox.emails).toEqual([]);
});

/**
 * A form posted the way a browser on a slow line sends it: with its length
 * first, then the typed fields and an image of `imageBytes`, a megabyte at a
 * time as the app asks for it. `read` says how much the app has asked for.
 */
async function slowUpload(app: TestApp, imageBytes: number) {
  const form = new FormData();
  for (const [name, value] of Object.entries(validRequestForm)) form.append(name, value);
  form.append('image', jpeg('video.jpg'));
  const encoded = new Response(form);
  const small = new Uint8Array(await encoded.arrayBuffer());
  // The image's few bytes are its signature; the rest of it follows as zeros.
  const closing = small.lastIndexOf(0x0d, small.length - 3);
  const head = small.subarray(0, closing);
  const tail = small.subarray(closing);
  const length = head.length + imageBytes + tail.length;

  const sent = { bytes: 0, finished: false };
  const zeros = new Uint8Array(mb);
  let imageSent = 0;
  let headSent = false;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      let chunk: Uint8Array;
      if (!headSent) {
        headSent = true;
        chunk = head;
      } else if (imageSent < imageBytes) {
        chunk = zeros.subarray(0, Math.min(mb, imageBytes - imageSent));
        imageSent += chunk.length;
      } else if (sent.bytes < length) {
        chunk = tail;
      } else {
        sent.finished = true;
        controller.close();
        return;
      }
      sent.bytes += chunk.length;
      controller.enqueue(chunk);
    },
  });

  const response = app.app.request('https://murekast.example.com/request', {
    method: 'POST',
    headers: { ...fromOwnPage(app), 'Content-Type': encoded.headers.get('Content-Type')!, 'Content-Length': String(length) },
    body,
    duplex: 'half',
  } as RequestInit);
  return { response, sent, length };
}

test('a too-large form is answered only after the browser has sent all of it, so the browser shows the page', async () => {
  const app = startApp();

  const { response, sent, length } = await slowUpload(app, 30 * mb);
  const answer = await response;
  // Read here, before the page: the answer must not come while the browser is still sending.
  const finishedBeforeAnswer = sent.finished;
  const html = await answer.text();

  expect(answer.status).toBe(413);
  expect(finishedBeforeAnswer).toBe(true);
  expect(sent.bytes).toBe(length);
  expect(html).toContain('Pilt on liiga suur: kõige rohkem 10 MB.');
  expect(html).toContain('Vali pilt uuesti');
  expectTypedValuesKept(html);
  expect(app.outbox.emails).toEqual([]);
});

test('a form over 100 MB is answered without waiting for the rest of it', async () => {
  const app = startApp();

  const { response, sent, length } = await slowUpload(app, 150 * mb);
  const answer = await response;
  const html = await answer.text();

  expect(answer.status).toBe(413);
  expect(sent.bytes).toBeLessThan(length / 10);
  expect(html).toContain('Pilt on liiga suur: kõige rohkem 10 MB.');
  expectTypedValuesKept(html);
  expect(app.outbox.emails).toEqual([]);
});

test('a large upload sent without a length is cut off too', async () => {
  const { app, outbox } = startApp();
  const chunk = new Uint8Array(mb);
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent++ < 40) controller.enqueue(chunk);
      else controller.close();
    },
  });

  const response = await app.request('https://murekast.example.com/request', {
    method: 'POST',
    headers: { Origin: 'https://murekast.example.com', 'Content-Type': 'multipart/form-data; boundary=x' },
    body,
    duplex: 'half',
  } as RequestInit);

  expect(response.status).toBe(413);
  expect(await response.text()).toContain('id="image-error"');
  expect(sent).toBeLessThan(40);
  expect(outbox.emails).toEqual([]);
});

test('when another field is wrong, the form asks to choose the image again', async () => {
  const { browser, outbox } = startApp();

  const response = await browser().post('/request', { ...validRequestForm, name: '', image: png() });
  const html = await response.text();

  expect(response.status).toBe(422);
  expect(html).toContain('id="name-error"');
  expect(html).not.toContain('id="image-error"');
  expect(html).toContain('Vali pilt uuesti: brauser ei jäta seda pärast viga meelde.');
  expect(outbox.emails).toEqual([]);
});

test('only staff who may open the request can fetch its image', async () => {
  const app = startApp();
  await signedInOperator(app);
  const handler = await signedInHandler(app);
  await sendConfirmedRequest(app, { image: png() });
  const imagePath = `${newestRequestPath(app)}/image`;

  const visitor = app.browser();
  const response = await visitor.get(imagePath);
  expect(visitor.location).toBe('/sign-in');
  expect(response.headers.get('Content-Type')).not.toBe('image/png');

  // A handler may open only the requests assigned to them; this one is not.
  const forHandler = await handler.get(imagePath);
  expect(forHandler.status).toBe(404);
  expect(forHandler.headers.get('Content-Type')).not.toBe('image/png');

  const operator = await signedInOperator(app, { email: 'teine.operaator@example.com' });
  expect((await operator.get('/requests/999999/image')).status).toBe(404);
  expect((await operator.get('/requests/abc/image')).status).toBe(404);
});

test('the image is not on the requester’s request page', async () => {
  const app = startApp();
  const link = await sendRequest(app, { image: png() });

  const html = await (await app.browser().get(link)).text();

  expect(html).toContain('Kodulehe üritustekalender ei avane.');
  expect(html).not.toContain('<img');
  expect(html).not.toContain('/image');
});

test('deleting a request deletes its image with it', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await sendConfirmedRequest(app, { image: png() });
  const path = newestRequestPath(app);

  // The delete page: the image must not keep the request from being deleted.
  const ask = await (await operator.get(`${path}/delete`)).text();
  const action = [...ask.matchAll(/<form[^>]*action="([^"]*\/delete)"/g)][0]![1]!;
  await operator.post(action);

  expect((await operator.get(path)).status).toBe(404);
  expect((await operator.get(`${path}/image`)).status).toBe(404);
});
