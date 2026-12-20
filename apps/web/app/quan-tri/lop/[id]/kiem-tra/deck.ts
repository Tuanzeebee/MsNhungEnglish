/** Where the in-class check is: `step` cards into words from..to, read forwards or backwards. Never saved. */
export type Deck = { from: number; to: number; step: number; reversed: boolean };

export const size = (d: Deck) => d.to - d.from + 1;

/** The word number on screen. */
export const position = (d: Deck) => (d.reversed ? d.to - d.step : d.from + d.step);

export const move = (d: Deck, delta: number): Deck => ({
  ...d,
  step: Math.min(Math.max(d.step + delta, 0), size(d) - 1),
});

/** Back to the first card in the current reading direction (the next student starts over). */
export const reset = (d: Deck): Deck => ({ ...d, step: 0 });

/** Read the other way, starting from that end. */
export const reverse = (d: Deck): Deck => ({ ...d, reversed: !d.reversed, step: 0 });
