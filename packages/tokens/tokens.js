// Design tokens from legacy-html (the approved design). Single source for web (Tailwind v4 @theme,
// via the generated tokens.css) and mobile (NativeWind / Tailwind v3 config).
// After editing: `pnpm --filter @msnhung/tokens build` to regenerate tokens.css.
module.exports = {
  colors: {
    brand: {
      DEFAULT: '#0E4D8C', // buttons, links, scores
      dark: '#0A3B6C', // hover
      ink: '#001B38', // headings, footer
      soft: '#F1F8FF', // light blue section background
      sky: '#E2F1FF', // tags, light borders
      accent: '#F28C28', // orange highlight ("miễn phí")
      deep: '#0B3F78', // hero slogan pill
      'hero-from': '#2B7BE0', // hero gradient start
      'hero-via': '#1C66C9', // hero gradient middle
    },
    tint: {
      mint: '#E4F6DD',
      peach: '#FDE8D8',
      cream: '#FFF6DD',
      blue: '#D6E8FB',
      'cream-ink': '#8A6D1D', // text on cream tags ("Đề mẫu")
    },
    body: '#575757',
    danger: '#DC2626', // timer under one minute, wrong answers
  },
  // Colored band on exam cards, by skill.
  skillBand: {
    Grammar: '#2F7D4F',
    Reading: '#0E4D8C',
    Listening: '#3B5BCC',
    Vocabulary: '#B5651D',
    Writing: '#7A3FB0',
    TOEIC: '#0F766E',
  },
  // Web only: the three looks of the site (mockups/*.css). `atlas` is the default, `tide` is also the admin area.
  // Same names as `colors`, so a page is written once: bg-brand, text-brand-ink, bg-brand-soft...
  // `text` = brand as text (Orbit needs a lighter violet on its dark cards than on its buttons).
  // `surface` = what bg-white paints. text-white stays white. `solid` = dark blocks with white text (footer).
  themes: {
    atlas: {
      brand: {
        DEFAULT: '#187557',
        dark: '#115B43',
        ink: '#154E40',
        soft: '#F1F7EA',
        sky: '#DDEFD8',
        accent: '#AF4C18',
        deep: '#0F4A38',
        'hero-from': '#25805F',
        'hero-via': '#1B7759',
      },
      text: '#187557',
      surface: '#FFFEFA',
      page: '#FFFCF3',
      solid: '#123F34',
      body: '#506856',
      danger: '#C02626',
      sun: '#FFCD57',
      tint: {
        mint: '#E0F2D9',
        peach: '#FFEBD9',
        cream: '#FFF3CF',
        blue: '#DDF1F2',
        'cream-ink': '#7A5510',
      },
      gray: {
        50: '#F8F7EE',
        100: '#EFF0E3',
        200: '#DFE4D5',
        300: '#C3CDBB',
        400: '#6F8272',
        500: '#5B6F60',
      },
    },
    tide: {
      brand: {
        DEFAULT: '#225EDE',
        dark: '#184AB8',
        ink: '#12284C',
        soft: '#F2F7FC',
        sky: '#E0ECFF',
        accent: '#AD4607',
        deep: '#0C439B',
        'hero-from': '#2F6BEA',
        'hero-via': '#225EDE',
      },
      text: '#1854C9',
      surface: '#FFFFFF',
      page: '#F2F7FC',
      solid: '#12284C',
      body: '#596E88',
      danger: '#C62828',
      sun: '#FFB13D',
      tint: {
        mint: '#DDF5F0',
        peach: '#FFEEDD',
        cream: '#FFF5DB',
        blue: '#E6F0FF',
        'cream-ink': '#7A5510',
      },
      gray: {
        50: '#F6F9FD',
        100: '#EBF1F8',
        200: '#DFE8F1',
        300: '#C2CFDD',
        400: '#66798F',
        500: '#596E88',
      },
    },
    orbit: {
      brand: {
        DEFAULT: '#7857EE',
        dark: '#6746DC',
        ink: '#FAF9FF',
        soft: '#13122E',
        sky: '#30295A',
        accent: '#FFB66A',
        deep: '#2A2158',
        'hero-from': '#7F60F0',
        'hero-via': '#6D4CE0',
      },
      text: '#C1ADFF',
      surface: '#191936',
      page: '#0B0B25',
      solid: '#08081C',
      body: '#B5B6D8',
      danger: '#FF949F',
      sun: '#FFCF61',
      tint: {
        mint: '#173F3E',
        peach: '#45302E',
        cream: '#40361F',
        blue: '#23305F',
        'cream-ink': '#FFD98A',
      },
      gray: {
        50: '#20203F',
        100: '#282849',
        200: '#34345A',
        300: '#4C4C78',
        400: '#A0A1C6',
        500: '#B5B6D8',
      },
      // Tailwind's status colors are made for white cards; these are the ones the pages use, for dark ones.
      status: {
        'red-50': '#3D1D2F',
        'red-200': '#6B3246',
        'red-400': '#E2707E',
        'red-500': '#D94A5B',
        'red-600': '#FF949F',
        'red-700': '#FFB0B8',
        'green-50': '#143A36',
        'green-100': '#17483F',
        'green-200': '#23685A',
        'green-400': '#3FC79E',
        'green-500': '#3FC79E',
        'green-600': '#70EDC8',
        'green-700': '#70EDC8',
        'green-800': '#93F3D6',
        'amber-50': '#40361F',
        'amber-200': '#6B5830',
        'amber-800': '#FFD98A',
      },
    },
  },
  fontFamily: 'Nunito',
  maxWidthSite: '1140px',
};
