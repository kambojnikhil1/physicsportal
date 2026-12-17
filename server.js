import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.disable('x-powered-by');
app.set('trust proxy', true);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Bounded in-memory fallback store for guest question flags when DB RPC is not yet installed.
const guestFlags = [];
const MAX_FLAGS = 200;
const VALID_REASONS = new Set(['wrong_key', 'typo', 'missing_figure', 'wrong_topic', 'other']);
const VALID_STATUSES = new Set(['open', 'in_review', 'resolved', 'declined']);

app.get('/robots.txt', (req, res) => {
  const base = `${req.protocol}://${req.get('host')}`;
  res.type('text/plain').send([
    'User-agent: *',
    'Allow: /',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ].join('\n'));
});

app.get('/sitemap.xml', (req, res) => {
  const base = `${req.protocol}://${req.get('host')}`;
  const urls = ['/', '/practice', '/simulators', '/generator'];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${base}${u}</loc><changefreq>weekly</changefreq></url>`)
    .join('\n')}\n</urlset>\n`;
  res.type('application/xml').send(xml);
});

app.get('/api/flags', (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const items = status
    ? guestFlags.filter((f) => (status === 'active' ? f.status === 'open' || f.status === 'in_review' : f.status === status))
    : guestFlags;
  res.json({ flags: items });
});

app.post('/api/flags', express.json({ limit: '16kb' }), (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  const reason = typeof body.reason === 'string' && VALID_REASONS.has(body.reason) ? body.reason : 'other';
  const sourceRef = typeof body.sourceRef === 'string' ? body.sourceRef.trim().slice(0, 120) : '';
  const questionId = typeof body.questionId === 'string' ? body.questionId.trim().slice(0, 80) : '';
  const context = typeof body.context === 'string' ? body.context.trim().slice(0, 80) : 'practice';

  if (message.length < 3 || message.length > 2000) {
    return res.status(400).json({ error: 'Please enter a short description (3–2000 characters).' });
  }

  const entry = {
    id: crypto.randomUUID(),
    questionId,
    sourceRef,
    reason,
    message,
    context,
    status: 'open',
    response: '',
    createdAt: new Date().toISOString(),
  };
  guestFlags.unshift(entry);
  if (guestFlags.length > MAX_FLAGS) guestFlags.length = MAX_FLAGS;
  return res.status(201).json({ ok: true, flag: entry });
});

app.patch('/api/flags/:id', express.json({ limit: '8kb' }), (req, res) => {
  const flag = guestFlags.find((f) => f.id === req.params.id);
  if (!flag) return res.status(404).json({ error: 'Flag not found' });
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (typeof body.status === 'string' && VALID_STATUSES.has(body.status)) {
    flag.status = body.status;
  }
  if (typeof body.response === 'string') {
    flag.response = body.response.trim().slice(0, 1000);
  }
  flag.updatedAt = new Date().toISOString();
  return res.json({ ok: true, flag });
});

const noCacheStatic = (dir) => express.static(path.join(__dirname, dir), {
  maxAge: 0,
  etag: true,
  setHeaders: (res) => { res.setHeader('Cache-Control', 'no-cache'); },
});
app.use('/css', noCacheStatic('css'));
app.use('/js', noCacheStatic('js'));
app.use('/sims', noCacheStatic('sims'));
app.use('/vendor', express.static(path.join(__dirname, 'vendor'), { maxAge: '7d' }));
app.use('/img', express.static(path.join(__dirname, 'img'), { maxAge: '1d' }));
app.use('/content', noCacheStatic('content'));
app.use('/tools', noCacheStatic('tools'));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Physics Portal listening on http://0.0.0.0:${PORT}`);
});
