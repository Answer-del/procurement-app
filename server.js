const express = require('express');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

const uploadsDir = path.join(__dirname, 'public/uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

// Body parsers — ЭХЛЭЭД
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Session
app.use(session({
  store: new SQLiteStore({ db: 'sessions.db', dir: __dirname }),
  secret: 'procurement-2026-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 8 * 60 * 60 * 1000 }
}));

// API routes — static-аас ӨМНӨ
app.use('/', require('./routes/auth'));
app.use('/api', require('./routes/api'));
app.use('/api', require('./routes/inventory'));

// Static files — routes-ийн ДАРАА
app.use(express.static(path.join(__dirname, 'public')));

const { requireLogin } = require('./middleware/auth');
app.get('/', requireLogin, (req, res) => res.sendFile(path.join(__dirname, 'public/index.html')));

// 404 handler for /api routes
app.use('/api', (req, res) => res.status(404).json({ error: 'API route олдсонгүй' }));

app.listen(PORT, () => {
  console.log(`\n✅  http://localhost:${PORT}`);
  console.log('   admin/admin123  |  manager/manager123  |  viewer/viewer123\n');
});
