/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      colors: {
        quely: {
          bg: '#FAFAFA',
          canvas: '#F5F5F7',
          surface: '#FFFFFF',
          text: '#1D1D1F',
          muted: '#86868B',
          border: '#E8E8ED',
          field: '#E5E5EA',
          orange: '#F36C21',
          link: '#0066cc',
        },
      },
    },
  },
  plugins: [],
};
