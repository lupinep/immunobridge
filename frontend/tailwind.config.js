/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#0B2A2C',
        muted: '#587273',
        stone: '#93A9AA',
        line: '#D7E8E5',
        brand: { DEFAULT: '#0F766E', deep: '#0B5C56', soft: '#DDF4EE' },
        ochre: '#B45309',
        danger: '#B42318',
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      borderRadius: { '4xl': '2rem' },
    },
  },
  plugins: [],
};
