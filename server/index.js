import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import identifyHandler from '../api/identify.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '4.5mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'rasoisakhi-server',
    firebaseProjectConfigured: Boolean(
      process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID
    ),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
  });
});

app.post('/api/identify', identifyHandler);

app.listen(PORT, () => {
  console.log(`[server] Rasoi-Sakhi API running at http://localhost:${PORT}`);
});
