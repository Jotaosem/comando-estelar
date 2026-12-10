/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    container: {
      center: true,
      padding: '1.5rem',
      screens: {
        '2xl': '1400px',
      },
    },
    extend: {
      fontFamily: {
        sans: ['"Inter"', '"Inter Tight"', 'Helvetica Neue', 'Arial', 'sans-serif'],
        display: ['"Inter Tight"', '"Inter"', 'Helvetica Neue', 'Arial', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        border: 'color-mix(in srgb, var(--border) calc(<alpha-value> * 100%), transparent)',
        'border-strong': 'color-mix(in srgb, var(--border-strong) calc(<alpha-value> * 100%), transparent)',
        input: 'color-mix(in srgb, var(--input) calc(<alpha-value> * 100%), transparent)',
        ring: 'rgb(var(--ring-rgb) / <alpha-value>)',
        background: 'rgb(var(--background-rgb) / <alpha-value>)',
        foreground: 'rgb(var(--foreground-rgb) / <alpha-value>)',
        surface: 'rgb(var(--surface-rgb) / <alpha-value>)',
        card: {
          DEFAULT: 'rgb(var(--card-rgb) / <alpha-value>)',
          foreground: 'rgb(var(--card-foreground-rgb) / <alpha-value>)',
        },
        primary: {
          DEFAULT: 'rgb(var(--primary-rgb) / <alpha-value>)',
          foreground: 'rgb(var(--primary-foreground-rgb) / <alpha-value>)',
        },
        secondary: {
          DEFAULT: 'rgb(var(--secondary-rgb) / <alpha-value>)',
          foreground: 'rgb(var(--secondary-foreground-rgb) / <alpha-value>)',
        },
        destructive: {
          DEFAULT: 'rgb(var(--destructive-rgb) / <alpha-value>)',
          foreground: 'rgb(var(--destructive-foreground-rgb) / <alpha-value>)',
        },
        muted: {
          DEFAULT: 'rgb(var(--muted-rgb) / <alpha-value>)',
          foreground: 'rgb(var(--muted-foreground-rgb) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'rgb(var(--accent-rgb) / <alpha-value>)',
          foreground: 'rgb(var(--accent-foreground-rgb) / <alpha-value>)',
        },
        // WWP Brand tokens
        'brand-carbon': 'var(--brand-carbon)',
        'brand-white': 'var(--brand-white)',
        'brand-stone': 'var(--brand-stone)',
        terracotta: 'rgb(var(--terracotta-rgb) / <alpha-value>)',
        'terracotta-text': 'rgb(var(--terracotta-text-rgb) / <alpha-value>)',
        taupe: 'rgb(var(--taupe-rgb) / <alpha-value>)',
        'taupe-soft': 'rgb(var(--taupe-soft-rgb) / <alpha-value>)',
        sand: 'rgb(var(--sand-rgb) / <alpha-value>)',
        olive: 'rgb(var(--olive-rgb) / <alpha-value>)',
        ochre: 'rgb(var(--ochre-rgb) / <alpha-value>)',
        slate: 'var(--slate)',
        mauve: 'rgb(var(--mauve-rgb) / <alpha-value>)',
        ink: 'rgb(var(--ink-rgb) / <alpha-value>)',
        'health-green': 'rgb(var(--health-green-rgb) / <alpha-value>)',
        'health-green-soft': 'rgb(var(--health-green-soft-rgb) / <alpha-value>)',
        'health-amber': 'rgb(var(--health-amber-rgb) / <alpha-value>)',
        'health-amber-soft': 'rgb(var(--health-amber-soft-rgb) / <alpha-value>)',
        'health-red': 'rgb(var(--health-red-rgb) / <alpha-value>)',
        'health-red-soft': 'rgb(var(--health-red-soft-rgb) / <alpha-value>)',
        'chart-1': 'var(--chart-1)',
        'chart-2': 'var(--chart-2)',
        'chart-3': 'var(--chart-3)',
        'chart-4': 'var(--chart-4)',
        'chart-5': 'var(--chart-5)',
        'viz-average': 'var(--viz-average)',
        'viz-member': 'var(--viz-member)',
        'viz-n1': 'var(--viz-n1)',
        'viz-n2': 'var(--viz-n2)',
        'viz-n3': 'var(--viz-n3)',
        'viz-n4': 'var(--viz-n4)',
        'viz-n5': 'var(--viz-n5)',
        // Semáforo backward compatibility mapping to brand health tokens
        semaforo: {
          verde: 'var(--health-green)',
          amarillo: 'var(--health-amber)',
          rojo: 'var(--health-red)',
          gris: 'var(--sand)',
        },
        hud: {
          cyan: 'var(--terracotta)',
          violet: 'var(--taupe)',
          purple: 'var(--mauve)',
          blue: 'var(--slate)',
          dark: 'var(--ink)',
          surface: 'var(--surface)',
          card: 'var(--card)',
        }
      },
      borderRadius: {
        '3xl': '34px',
        '2xl': '26px',
        xl: '20px',
        lg: '16px',
        md: '14px',
        sm: '12px',
        full: '9999px',
      },
      boxShadow: {
        panel: 'var(--shadow-panel)',
        cta: 'var(--shadow-cta)',
      }
    },
  },
  plugins: [],
}
