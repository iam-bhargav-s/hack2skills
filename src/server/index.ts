import { createApp } from './app.js';

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '0.0.0.0';
const app = createApp();

app.listen(PORT, HOST, () => {
  process.stdout.write(`HeliosMesh API server listening on http://${HOST}:${PORT}\n`);
});
