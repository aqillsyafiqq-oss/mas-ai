import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({plugins:[react(),tailwindcss()],clearScreen:false,server:{port:1420,strictPort:true,host:'127.0.0.1'},build:{target:'es2022',chunkSizeWarningLimit:750},test:{environment:'jsdom',setupFiles:['./tests/setup.ts'],include:['src/**/*.test.{ts,tsx}','tests/**/*.test.{ts,tsx}'],exclude:['tests/e2e/**']}});
