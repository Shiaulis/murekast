import { defineText } from '../i18n.js';
import type { UnpostedReason } from './tables.js';

/** Replying by email: the lines on a message about its files, the request view's extras and the operator's list of unposted emails. */
export const text = defineText({
  et: {
    imagesKept: (names: string[]) => `(E-kirjaga ${names.length === 1 ? 'tuli pilt' : 'tulid pildid'}: ${names.join(', ')})`,
    filesDropped: (names: string[]) =>
      `(E-kirjaga tulnud ${names.length === 1 ? 'faili' : 'faile'} ei salvestatud, sest vastu võetakse ainult pilte (PNG, JPG, HEIC, kuni 10 MB): ${names.join(', ')})`,

    staffFilesDropped: (names: string[]) =>
      `(E-kirjaga ${names.length === 1 ? 'lisatud faili' : 'lisatud faile'} siin ei näidata: ${names.join(', ')})`,

    byEmail: 'saadetud e-kirjaga',
    original: 'Näita algset e-kirja',
    originalHint: 'Nii nagu see saabus, enne tsiteeritud teksti ja allkirja eemaldamist. Seda näevad ainult töötajad.',
    image: (n: number) => `Pilt ${n}`,

    unpostedTitle: 'E-kirjad, mida ei postitatud',
    unpostedHint:
      'Need e-kirjad saabusid pöördumise vastamisaadressile, aga neid ei lisatud vestlusse. Keegi ei saanud nende kohta e-kirja. Loe, tegutse vajadusel ise ja eemalda.',
    from: 'Saatja',
    request: 'Pöördumine',
    noRequest: 'Tundmatu',
    subject: 'Teema',
    received: 'Saabus',
    why: 'Miks',
    text: 'Tekst',
    showText: 'Näita teksti',
    dismiss: 'Eemalda',
    reason: {
      'unknown address': 'Vastamisaadress ei kuulu ühelegi pöördumisele.',
      'unknown sender': 'Saatja pole see, kellele vastamisaadress tehti.',
      'not verified': 'Saatja domeen ei kinnitanud, et e-kiri on tõesti sealt (DMARC): keegi võis kasutada võõrast aadressi.',
      spam: 'Lettermint märkis selle rämpspostiks, kuigi saatja on õige.',
      'not allowed': 'Saatja ei vasta enam sellele pöördumisele.',
      'too many': 'Sellele pöördumisele tuli tunni jooksul liiga palju e-kirju.',
      empty: 'Pärast tsiteeritud teksti ja allkirja eemaldamist ei jäänud midagi alles.',
      'too long': 'Sõnum on liiga pikk.',
    } satisfies Record<UnpostedReason, string>,
  },
  en: {
    imagesKept: (names: string[]) => `(${names.length === 1 ? 'Image' : 'Images'} sent by email: ${names.join(', ')})`,
    filesDropped: (names: string[]) =>
      `(${names.length === 1 ? 'A file' : 'Files'} sent by email ${names.length === 1 ? 'was' : 'were'} not kept, as only images are taken (PNG, JPG, HEIC, up to 10 MB): ${names.join(', ')})`,

    staffFilesDropped: (names: string[]) =>
      `(${names.length === 1 ? 'A file' : 'Files'} attached to the email ${names.length === 1 ? 'is' : 'are'} not shown here: ${names.join(', ')})`,

    byEmail: 'sent by email',
    original: 'Show the original email',
    originalHint: 'As it arrived, before the quoted text and the signature were removed. Only staff see it.',
    image: (n: number) => `Image ${n}`,

    unpostedTitle: 'Emails not posted',
    unpostedHint:
      'These emails came to a request’s reply address but were not added to its conversation. Nobody got an email about them. Read them, act yourself if needed, and dismiss them.',
    from: 'From',
    request: 'Request',
    noRequest: 'Unknown',
    subject: 'Subject',
    received: 'Received',
    why: 'Why',
    text: 'Text',
    showText: 'Show the text',
    dismiss: 'Dismiss',
    reason: {
      'unknown address': 'The reply address belongs to no request.',
      'unknown sender': 'The sender is not the person the reply address was made for.',
      'not verified': 'The sender’s domain did not confirm the email came from it (DMARC): someone may have used another person’s address.',
      spam: 'Lettermint marked it as spam, though the sender is the right one.',
      'not allowed': 'The sender no longer answers this request.',
      'too many': 'Too many emails came for this request within an hour.',
      empty: 'Nothing was left once the quoted text and the signature were removed.',
      'too long': 'The message is too long.',
    } satisfies Record<UnpostedReason, string>,
  },
});
