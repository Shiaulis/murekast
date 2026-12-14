/**
 * Turns a reply into the message it carries: the new text only,
 * without the earlier conversation that mail apps quote below it and
 * without the signature. Written by hand for the mail apps people use:
 * Gmail, Outlook and Apple Mail, in Estonian and English. It cuts at the
 * first line that starts the quoted part; when it gets it wrong, staff
 * still have the original email.
 */
export function cleanReply(text: string): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const cut = lines.findIndex((_, index) => startsQuotedPart(lines, index));
  const kept = cut === -1 ? lines : lines.slice(0, cut);
  return kept
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * The message without the lines a mail app left where its files sat:
 * Apple Mail writes a pasted picture's file name in brackets on a line of
 * its own, "[PastedGraphic-1.png]". Only a line that names one of `names`
 * goes, since the app's own line about the files names it already; any
 * other bracketed line is the writer's text. Other mail apps' forms are
 * not covered until one is seen.
 */
export function withoutFilePlaceholders(message: string, names: string[]): string {
  const placeholders = new Set(names.map((name) => `[${name}]`));
  return message
    .split('\n')
    .filter((line) => !placeholders.has(line.trim()))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Whether the line at `index` starts what is not new: a quoted line, the
 * line introducing a quote (which Gmail may wrap over two lines), Outlook's
 * separator or header block, a signature, or a phone's "Sent from".
 */
function startsQuotedPart(lines: string[], index: number): boolean {
  const line = lines[index]!.trim();
  const next = (lines[index + 1] ?? '').trim();
  if (line.startsWith('>')) return true;
  if (isAttribution(line) || (line !== '' && next !== '' && !next.startsWith('>') && isAttribution(`${line} ${next}`))) return true;
  if (/^-{2,}\s*(original message|algne sõnum|originaalsõnum|forwarded message|edastatud sõnum)\s*-{2,}$/i.test(line)) return true;
  if (/^_{10,}$/.test(line)) return true;
  if (isOutlookHeader(lines, index)) return true;
  // The signature delimiter, "-- ", and phones' own lines.
  if (/^--\s*$/.test(lines[index]!)) return true;
  if (/^(sent from my |sent from outlook|get outlook for |saadetud minu |saadetud (iphone|android|outlook)|saadetud mobiilist|hangi outlook)/i.test(line)) return true;
  return false;
}

/**
 * "On Mon, 14 Dec 2026 at 10:05, Murekast <murekast@example.com> wrote:"
 * (Gmail), "On 14 Dec 2026, at 10:05, Murekast <...> wrote:" (Apple Mail),
 * and their Estonian forms ending in "kirjutas:". A date or an address
 * must be in it, so a sentence of the reply that ends "wrote:" stays.
 */
function isAttribution(text: string): boolean {
  return /\b(wrote|kirjutas|kirjutab)\s*:$/i.test(text) && (/@/.test(text) || /\d/.test(text)) && text.length <= 300;
}

/**
 * Outlook quotes nothing with ">": it puts the earlier email's headers
 * above it, "From:" then "Sent:" ("Saatja:", "Saadetud:" in Estonian).
 */
function isOutlookHeader(lines: string[], index: number): boolean {
  const from = /^\**(from|saatja|kellelt|lähetaja)\s*:\**\s/i;
  const sent = /^\**(sent|date|saadetud|kuupäev|saatmisaeg|to|kellele|adressaat)\s*:\**\s/i;
  if (!from.test(lines[index]!.trim())) return false;
  return lines.slice(index + 1, index + 4).some((line) => sent.test(line.trim()));
}

/**
 * The text of an email that came only as HTML. The quoted part is left
 * out where the mail apps mark it (a blockquote, Gmail's `gmail_quote`,
 * Outlook's reply divider), the rest is reduced to lines of text, and the
 * clean-up above takes it from there.
 */
export function htmlToText(html: string): string {
  let body = html
    .replace(/<(head|style|script|title)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');
  const quoteStart = body.search(/<(div|blockquote)\b[^>]*(class="[^"]*gmail_quote|id="divRplyFwdMsg"|id="appendonsend"|type="cite")/i);
  if (quoteStart !== -1) body = body.slice(0, quoteStart);
  body = body.replace(/<blockquote\b[\s\S]*?<\/blockquote\s*>/gi, '');
  return decodeEntities(
    body
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h[1-6])\s*>/gi, '\n')
      .replace(/<[^>]*>/g, ''),
  )
    .replace(/[ \t ]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (entity, code: string) => {
    if (code[0] === '#') {
      const point = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
    }
    return named[code] ?? named[code.toLowerCase()] ?? entity;
  });
}

const named: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  shy: '',
  hellip: '…',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  bdquo: '„',
  auml: 'ä',
  ouml: 'ö',
  uuml: 'ü',
  otilde: 'õ',
  scaron: 'š',
  zcaron: 'ž',
  Auml: 'Ä',
  Ouml: 'Ö',
  Uuml: 'Ü',
  Otilde: 'Õ',
  Scaron: 'Š',
  Zcaron: 'Ž',
};
