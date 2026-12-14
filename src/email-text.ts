/**
 * The plain-text version of an email's body, sent beside the HTML. Spam
 * filters trust an email that has both more than one that is HTML only
 * (Outlook.com put the pilot's message emails in Junk, 14 December 2026),
 * and some mail apps show only this version.
 *
 * Made for the HTML the app's own emails use: paragraphs, line breaks,
 * lists, bold and links. A link is written out after its words, so the
 * button of an email still leads somewhere: `Open your request <https://...>`.
 */
export function plainTextOf(html: string): string {
  const text = html
    .replace(/<a\b[^>]*?\shref="([^"]*)"[^>]*>([\s\S]*?)<\/a\s*>/gi, (_, href: string, inside: string) => {
      const words = inside.replace(/<[^>]*>/g, '').trim();
      return words === '' || words === href ? `${linkStart}${href}${linkEnd}` : `${words} ${linkStart}${href}${linkEnd}`;
    })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '- ')
    .replace(/<\/li\s*>/gi, '\n')
    .replace(/<\/(p|div|ul|ol|h[1-6])\s*>/gi, '\n\n')
    .replace(/<[^>]*>/g, '');
  return decodeEntities(text)
    .replaceAll(linkStart, '<')
    .replaceAll(linkEnd, '>')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Stand-ins for the brackets around a link, so removing the tags leaves them. */
const linkStart = '\u0001';
const linkEnd = '\u0002';

/** The entities JSX writes: the five named ones and numbered ones. `&amp;` last, so `&amp;lt;` stays `&lt;`. */
function decodeEntities(text: string): string {
  return text
    .replace(/&#(x[0-9a-f]+|[0-9]+);/gi, (entity, code: string) => {
      const point = code[0] === 'x' || code[0] === 'X' ? parseInt(code.slice(1), 16) : parseInt(code, 10);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
    })
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
}
