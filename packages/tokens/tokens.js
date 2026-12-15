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
  fontFamily: 'Nunito',
  maxWidthSite: '1140px',
};
