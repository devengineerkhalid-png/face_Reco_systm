
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  define: {
    'process.env.API_KEY': JSON.stringify(process.env.API_KEY),
    'process.env.MONGODB_API_KEY': JSON.stringify(process.env.MONGODB_API_KEY),
    'process.env.MONGODB_URL': JSON.stringify(process.env.MONGODB_URL),
    'process.env.MONGODB_DATA_SOURCE': JSON.stringify(process.env.MONGODB_DATA_SOURCE),
    'process.env.MONGODB_DATABASE': JSON.stringify(process.env.MONGODB_DATABASE),
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  }
});
