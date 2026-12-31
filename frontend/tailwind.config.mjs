// @ts-ignore
import daisyui from 'daisyui';

const shape = {
  '--rounded-box': '0.5rem',
  '--rounded-btn': '0.375rem',
  '--animation-btn': '0',
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./*.html', './projects/**/*.html', './src/**/*.{html,ts}'],
  // Touch screens keep :hover on after a tap, so only apply it where there is a real pointer.
  future: { hoverOnlyWhenSupported: true },
  theme: {
    extend: {
      // Both are bundled with the site. The fallbacks are sized to match them in global.css.
      fontFamily: {
        sans: ['"Atkinson Hyperlegible Next Variable"', '"Atkinson Fallback"', 'system-ui', 'sans-serif'],
        serif: ['"Crimson Pro Variable"', '"Crimson Fallback"', 'Georgia', 'serif'],
      },
    },
  },
  plugins: [
    daisyui,
  ],
  daisyui: {
    // The site is always light, whatever the visitor's system setting.
    // `neutral` is the deep green band at the top of the home page.
    themes: [
      {
        light: {
          'color-scheme': 'light',
          primary: '#17594a',
          'primary-content': '#ffffff',
          secondary: '#92400e',
          accent: '#92400e',
          neutral: '#103b31',
          'neutral-content': '#eaf4ef',
          'base-100': '#ffffff',
          'base-200': '#f0f4f2',
          'base-300': '#cbd8d2',
          'base-content': '#14231f',
          error: '#a62b1f',
          ...shape,
        },
      },
    ],
    darkTheme: false,
  },
}
