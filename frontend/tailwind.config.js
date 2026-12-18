/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        sage: '#9CAF88',
        concrete: '#A7A7A7',
        burnt: '#CC5500',
      },
    },
  },
  plugins: [],
};
