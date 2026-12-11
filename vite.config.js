import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  optimizeDeps: {
    include: ['lucide-react', 'motion/react', 'react', 'react-dom']
  },
  plugins: [react()],
  build: {
    target: 'esnext',
    chunkSizeWarningLimit: 700,
    reportCompressedSize: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          minSize: 0,
          groups: [
            {
              name: 'vendor-lucide',
              test: /[\\/]node_modules[\\/]lucide-react[\\/]/,
              priority: 10
            },
            {
              name: 'vendor-three',
              test: /[\\/]node_modules[\\/]three[\\/]/,
              priority: 10
            },
            {
              name: 'vendor-postprocessing',
              test: /[\\/]node_modules[\\/]postprocessing[\\/]/,
              priority: 10
            },
            {
              name: 'vendor-gsap',
              test: /[\\/]node_modules[\\/]gsap[\\/]/,
              priority: 10
            },
            {
              name: 'vendor-motion',
              test: /[\\/]node_modules[\\/]motion[\\/]/,
              priority: 10
            },
            {
              name: 'vendor-pusher',
              test: /[\\/]node_modules[\\/]pusher-js[\\/]/,
              priority: 10
            },
            {
              name: 'vendor-markdown',
              test: /[\\/]node_modules[\\/](react-markdown|remark-.*|rehype-.*|katex|unified|mdast.*|hast.*|micromark.*)[\\/]/,
              priority: 10
            },
            {
              name: 'vendor-react',
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 10
            }
          ]
        }
      }
    }
  },
  server: {
    host: true,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        secure: false
      },
      '/uploads': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        secure: false
      },
      '/ws': {
        target: 'ws://localhost:5000',
        ws: true,
        changeOrigin: true
      }
    }
  },
  preview: {
    host: true,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        secure: false
      },
      '/uploads': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        secure: false
      },
      '/ws': {
        target: 'ws://localhost:5000',
        ws: true,
        changeOrigin: true
      }
    }
  }
})
