import { preview } from 'vite';

export default async function startPreview() {
  const server = await preview({
    build: { outDir: process.env.PLAYWRIGHT_PREVIEW_DIST ?? 'dist' },
    preview: { host: '127.0.0.1', port: Number(process.env.PLAYWRIGHT_PREVIEW_PORT ?? 4180), strictPort: true },
  });
  return () => server.close();
}
