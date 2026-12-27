/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        poe: {
          bg: '#0c0d10',
          panel: '#14161c',
          panelHover: '#1c1f27',
          border: '#262a35',
          gold: '#c8aa6e',
          goldBright: '#e6cc80',
          rare: '#ffff77',
          magic: '#8888ff',
          unique: '#af6025',
          normal: '#c8c8c8',
          fire: '#e0533c',
          cold: '#50a6e6',
          lightning: '#e8c448',
          chaos: '#b556cf',
          life: '#c93b3b',
          mana: '#3b7dd8',
          es: '#7cb5ec',
        },
      },
    },
  },
  plugins: [],
};
