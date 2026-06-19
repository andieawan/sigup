import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { db } from './server/db';
import apiRouter from './server/routes';

const app = express();
const PORT = 3000;

// Enable JSON parser, urlencoded, and plain text parsers
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.text({ type: 'text/plain', limit: '10mb' }));

// Register Modular API router
app.use('/api', apiRouter);

// Database logging indicator
console.log('Database instance mapped to central server runtime.');

// --- INTEGRATING VITE DEV SERVER / PRODUCTION STATIC FILES ---
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    // In development mode, load Vite as middleware
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    console.log('Vite middleware mounted for development.');
  } else {
    // In production mode, serve compiled static assets
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
    console.log('Serving production build from:', distPath);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SiGup Full-Stack application is active on http://localhost:${PORT}`);
  });
}

startServer();
