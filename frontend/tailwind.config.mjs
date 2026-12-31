// @ts-ignore
import daisyui from 'daisyui';

const shape = {
  '--rounded-box': '0.75rem',
  '--rounded-btn': '0.5rem',
  '--animation-btn': '0',
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./*.html', './projects/**/*.html', './src/**/*.{html,ts}'],
  theme: {
    extend: {
      fontFamily: {
        serif: ['"Iowan Old Style"', '"Palatino Linotype"', 'Palatino', '"Book Antiqua"', 'Georgia', 'serif'],
      },
    },
  },
  plugins: [
    daisyui,
  ],
  daisyui: {
    // `light` is the default; `dark` is used when the visitor's system asks for it.
    themes: [
      {
        light: {
          'color-scheme': 'light',
          primary: '#1c5a4c',
          'primary-content': '#ffffff',
          secondary: '#8a4b12',
          accent: '#8a4b12',
          neutral: '#1b2a26',
          'base-100': '#ffffff',
          'base-200': '#f1f5f3',
          'base-300': '#cfdad5',
          'base-content': '#1b2a26',
          error: '#a62b1f',
          ...shape,
        },
      },
      {
        dark: {
          'color-scheme': 'dark',
          primary: '#86cfb9',
          'primary-content': '#0b231c',
          secondary: '#e6ae74',
          accent: '#e6ae74',
          neutral: '#dfe9e5',
          'base-100': '#1a2421',
          'base-200': '#121a18',
          'base-300': '#3a4a45',
          'base-content': '#e4ece9',
          error: '#f2988c',
          ...shape,
        },
      },
    ],
    darkTheme: 'dark',
  },
}
