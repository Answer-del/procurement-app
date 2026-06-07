const express = require('express');
const session = require('express-session');
const path = require('path');
const fs = require('fs');
const { initDb } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

const uploadsDir = path.join(__dirname, 'public/uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(session({
  secret: 'procurement-2026-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 8 * 60 * 60 * 1000 }
}));

app.use('/', require('./routes/auth'));
app.use('/api', require('./routes/api'));
app.use('/api', require('./routes/inventory'));
app.use(express.static(path.join(__dirname, 'public')));

const { requireLogin } = require('./middleware/auth');
app.get('/', requireLogin, (req, res) => res.sendFile(path.join(__dirname, 'public/index.html')));
app.use('/api/*', (req, res) => res.status(404).json({ error: 'API route олдсонгүй' }));

// Init DB first, then start server
initDb().then(() => {
  app.listen(PORT, () => {
    console.log(`\n✅  http://localhost:${PORT}`);
    console.log('   admin/admin123  |  manager/manager123  |  viewer/viewer123\n');
  });
}).catch(err => {
  console.error('DB init failed:', err);
  process.exit(1);
});
