import { useSyncExternalStore } from 'react';

// The cart is only a list of ids in this browser. Every price comes from the API.
export type Cart = { examIds: number[]; bundleIds: number[]; coupon: string };

export const EMPTY: Cart = { examIds: [], bundleIds: [], coupon: '' };
const KEY = 'msnhung.cart';
const CHANGED = 'msnhung:cart'; // "storage" events only reach the other tabs

const ids = (v: unknown): number[] =>
  Array.isArray(v) ? [...new Set(v.filter((x) => Number.isInteger(x) && x > 0))] : [];

/** Anything may be in localStorage: whatever is not a cart is an empty one. */
export function parseCart(raw: string | null): Cart {
  try {
    const v = JSON.parse(raw ?? '') as Record<string, unknown> | null;
    return {
      examIds: ids(v?.examIds),
      bundleIds: ids(v?.bundleIds),
      coupon: typeof v?.coupon === 'string' ? v.coupon : '',
    };
  } catch {
    return EMPTY;
  }
}

export function toggle(cart: Cart, kind: 'examIds' | 'bundleIds', id: number): Cart {
  const has = cart[kind].includes(id);
  return { ...cart, [kind]: has ? cart[kind].filter((x) => x !== id) : [...cart[kind], id] };
}

export const count = (c: Cart): number => c.examIds.length + c.bundleIds.length;

// useSyncExternalStore needs the same object back while nothing changed.
let lastRaw: string | null = null;
let last: Cart = EMPTY;
function read(): Cart {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return last; // storage blocked: the cart lasts as long as the page
  }
  if (raw !== lastRaw) {
    lastRaw = raw;
    last = parseCart(raw);
  }
  return last;
}

export function setCart(next: Cart) {
  last = next;
  try {
    lastRaw = JSON.stringify(next);
    localStorage.setItem(KEY, lastRaw);
  } catch {
    // kept in memory only
  }
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

export function useCart(): [Cart, (next: Cart) => void] {
  return [useSyncExternalStore(subscribe, read, () => EMPTY), setCart];
}
