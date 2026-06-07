const LEVELS = { admin: 4, manager: 3, editor: 2, viewer: 1 };

function requireLogin(req, res, next) {
  if (req.session?.user) return next();
  // Always return JSON for /api routes
  if (req.path.startsWith('/api') || req.headers['content-type']?.includes('application/json') || req.xhr) {
    return res.status(401).json({ error: 'Нэвтрэх шаардлагатай' });
  }
  res.redirect('/login');
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session?.user) return res.status(401).json({ error: 'Нэвтрэх шаардлагатай' });
    if (!roles.includes(req.session.user.role)) {
      return res.status(403).json({ error: 'Эрх хүрэлцэхгүй' });
    }
    next();
  };
}

// requireMin болон requireMinRole хоёулаа ажиллана
function requireMinRole(minRole) {
  return (req, res, next) => {
    if (!req.session?.user) return res.status(401).json({ error: 'Нэвтрэх шаардлагатай' });
    const userLevel = LEVELS[req.session.user.role] || 0;
    const minLevel = LEVELS[minRole] || 0;
    if (userLevel < minLevel) {
      return res.status(403).json({ error: 'Эрх хүрэлцэхгүй — шаардлагатай эрх: ' + minRole });
    }
    next();
  };
}

// Alias
const requireMin = requireMinRole;

module.exports = { requireLogin, requireRole, requireMinRole, requireMin, LEVELS };
