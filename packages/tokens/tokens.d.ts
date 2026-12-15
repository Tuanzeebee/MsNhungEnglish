declare const tokens: {
  colors: {
    brand: { DEFAULT: string; dark: string; ink: string; soft: string; sky: string; accent: string };
    tint: { mint: string; peach: string; cream: string; blue: string };
    body: string;
  };
  skillBand: Record<'Grammar' | 'Reading' | 'Listening' | 'Vocabulary' | 'Writing', string>;
  fontFamily: string;
  maxWidthSite: string;
};
export = tokens;
