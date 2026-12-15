// NativeWind 4 runs on Tailwind v3 (the web uses v4). Colors come from the shared tokens.
const tokens = require('@msnhung/tokens');

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: { ...tokens.colors, skill: tokens.skillBand },
      // React Native needs one font family per weight (loaded in src/app/_layout.tsx).
      fontFamily: {
        nunito: ['Nunito_400Regular'],
        'nunito-semibold': ['Nunito_600SemiBold'],
        'nunito-bold': ['Nunito_700Bold'],
        'nunito-black': ['Nunito_900Black'],
      },
    },
  },
};
