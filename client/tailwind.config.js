/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        farm: {
          50: '#f3f8f2',
          100: '#e2efe0',
          200: '#c6dfc2',
          300: '#9ac694',
          400: '#67a461',
          500: '#42833d',
          600: '#2f682b',
          700: '#275325',
          800: '#214320',
          900: '#1c371c',
          950: '#0d1e0e',
        },
        earth: {
          50: '#faf7f2',
          100: '#f3ecdf',
          200: '#e5d6bc',
          300: '#d4ba91',
          400: '#c29a65',
          500: '#b48046',
          600: '#a66b3a',
          700: '#8a5432',
          800: '#71452e',
          900: '#5c3a28',
        },
        harvest: {
          50: '#fef9ec',
          100: '#fcedca',
          400: '#f4b43f',
          500: '#ed9720',
          600: '#d37615',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        display: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
