import type { Browser } from './app.js';

/** One group of the board: its status (`todo`, `in_progress`, `waiting`, `done`), its heading and its cards. */
export interface BoardGroup {
  status: string;
  /** The heading as a reader sees it, for example `Teha 2`. */
  heading: string;
  /** Each card as one line of text, in the order shown. */
  cards: string[];
  /** Where each card's link leads, in the same order. */
  links: string[];
}

/** The board as this person sees it, group by group in the order shown. */
export async function board(browser: Browser): Promise<BoardGroup[]> {
  const html = await (await browser.get('/board')).text();
  return [...html.matchAll(/<section class="board-group" id="([^"]*)"[\s\S]*?<\/section>/g)].map((section) => ({
    status: section[1]!,
    heading: plain(section[0].match(/<h2[^>]*>([\s\S]*?)<\/h2>/)?.[1] ?? ''),
    cards: [...section[0].matchAll(/<li class="board-card">([\s\S]*?)<\/li>/g)].map((card) => plain(card[1]!)),
    links: [...section[0].matchAll(/<li class="board-card">[\s\S]*?href="([^"]*)"/g)].map((card) => card[1]!),
  }));
}

/** The cards of one group of the board. */
export async function boardCards(browser: Browser, status: string): Promise<string[]> {
  const group = (await board(browser)).find((each) => each.status === status);
  if (!group) throw new Error(`The board has no ${status} group`);
  return group.cards;
}

function plain(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}
