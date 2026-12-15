import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// O renderer é construído para dist/renderer e carregado pelo Electron.
// base './' é necessário para que os caminhos funcionem com file://.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist/renderer',
    emptyOutDir: true,
    target: 'chrome130',
  },
  server: { port: 5173, strictPort: true },
});
