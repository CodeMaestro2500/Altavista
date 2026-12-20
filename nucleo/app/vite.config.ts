import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// base './' para funcionar em qualquer subpasta (ex.: GitHub Pages /Altavista/nucleo/)
// fs.allow '..': o catálogo único fica em nucleo/catalogo-modulos.json, fora da pasta do app.
export default defineConfig({ base: './', plugins: [react(), tailwindcss()], server: { fs: { allow: ['..'] } } });
