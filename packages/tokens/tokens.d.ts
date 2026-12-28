type Theme = {
  brand: Record<
    'DEFAULT' | 'dark' | 'ink' | 'soft' | 'sky' | 'accent' | 'deep' | 'hero-from' | 'hero-via',
    string
  >;
  text: string;
  surface: string;
  page: string;
  solid: string;
  body: string;
  danger: string;
  sun: string;
  tint: Record<'mint' | 'peach' | 'cream' | 'blue' | 'cream-ink', string>;
  gray: Record<50 | 100 | 200 | 300 | 400 | 500, string>;
  status?: Record<string, string>;
};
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
  themes: Record<'atlas' | 'tide' | 'orbit', Theme>;
  fontFamily: string;
  maxWidthSite: string;
};
export = tokens;
