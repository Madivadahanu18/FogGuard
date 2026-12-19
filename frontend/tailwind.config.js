/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F3F6EF',
        card: '#E4EBDD',
        leaf: '#C5D5BA',
        moss: '#829B72',
        pine: '#496344',
        linen: '#E9E9E2',
        ink: '#263326',
        muted: '#687365',
      },
    },
  },
  plugins: [],
};
