declare const tokens: {
  colors: {
    brand: {
      DEFAULT: string;
      dark: string;
      ink: string;
      soft: string;
      sky: string;
      accent: string;
      deep: string;
      'hero-from': string;
      'hero-via': string;
    };
    tint: { mint: string; peach: string; cream: string; blue: string; 'cream-ink': string };
    body: string;
    danger: string;
  };
  skillBand: Record<
    'Grammar' | 'Reading' | 'Listening' | 'Vocabulary' | 'Writing' | 'TOEIC',
    string
  >;
  fontFamily: string;
  maxWidthSite: string;
};
export = tokens;
