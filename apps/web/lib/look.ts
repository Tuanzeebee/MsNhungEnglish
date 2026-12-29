import type { Schemas } from './api';

// The look a student picked (theme + background). Saved in the account; a copy in localStorage lets the page
// paint with it at once, before GET /v1/me answers. Guests always see Atlas.
export type Look = Schemas['Look'];
export type Theme = Look['theme'];
export type Background = Look['background'];

export const DEFAULT_LOOK: Look = { theme: 'atlas', background: 'default' };
const KEY = 'look';

export const THEMES: {
  id: Theme;
  name: string;
  tagline: string;
  mascot: string; // file prefix in public/art
  friend: string;
  rank: string;
}[] = [
  {
    id: 'atlas',
    name: 'Atlas',
    tagline: 'Đường lên đỉnh Mây',
    mascot: 'pip',
    friend: 'Pip',
    rank: 'Nhà thám hiểm',
  },
  {
    id: 'orbit',
    name: 'Orbit',
    tagline: 'Vũ trụ của Cosmo',
    mascot: 'cosmo',
    friend: 'Cosmo',
    rank: 'Nhà du hành',
  },
  {
    id: 'tide',
    name: 'Tide',
    tagline: 'Trạm lặn của Umi',
    mascot: 'umi',
    friend: 'Umi',
    rank: 'Thợ lặn',
  },
];

/** The pictures are in public/bg, the colors in app/shell.css ([data-bg]). */
export const BACKGROUNDS: { id: Background; name: string }[] = [
  { id: 'default', name: 'Theo giao diện' },
  { id: 'atlas', name: 'Thung lũng' },
  { id: 'orbit', name: 'Không gian' },
  { id: 'tide', name: 'Rạn san hô' },
  { id: 'summit', name: 'Đỉnh núi' },
  { id: 'whale', name: 'Cá voi' },
  { id: 'plain', name: 'Màu trơn' },
  { id: 'dawn', name: 'Bình minh' },
  { id: 'mint', name: 'Bạc hà' },
  { id: 'lavender', name: 'Oải hương' },
];

/** Tide is a plain dashboard: its picture is inside the page, not behind it. */
export const shownBackground = ({ theme, background }: Look) =>
  background !== 'default' ? background : theme === 'tide' ? 'plain' : theme;

/** On every #app: Next.js keeps the pages you came from in the document, hidden. */
export function applyLook(look: Look) {
  document.querySelectorAll<HTMLElement>('.app').forEach((root) => {
    root.dataset.theme = look.theme;
    root.dataset.bg = shownBackground(look);
  });
}

export function rememberedLook(): Look | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}

export function rememberLook(look: Look | null) {
  try {
    if (look) localStorage.setItem(KEY, JSON.stringify(pick(look)));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage is off (private window): the look still comes with /v1/me.
  }
}

const pick = ({ theme, background }: Look): Look => ({ theme, background });

/** Runs while the page is parsed, inside #app and before its content. Same rules as applyLook.
 *  data-known = signed in last time, so the student menu can show before /v1/me answers. */
export const LOOK_SCRIPT = `(function(r){try{var l=JSON.parse(localStorage.getItem('${KEY}'));if(l&&/^[a-z]+$/.test(l.theme+l.background)){r.dataset.known='';r.dataset.theme=l.theme;r.dataset.bg=l.background!=='default'?l.background:l.theme==='tide'?'plain':l.theme}}catch(e){}})(document.currentScript.parentElement)`;
