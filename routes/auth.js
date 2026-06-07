// routes/auth.js
const express = require('express');
const bcrypt = require('bcryptjs');
const { getDb } = require("../db");
const db = { prepare: (...a) => getDb().prepare(...a), exec: (...a) => getDb().exec(...a), transaction: (...a) => getDb().transaction(...a) };
const router = express.Router();

router.get('/login', (req, res) => {
  if (req.session?.user) return res.redirect('/');
  res.send(loginPage());
});

router.post('/login', (req, res) => {
  const { username, password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE username=? AND active=1').get(username);
  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.send(loginPage('Нэвтрэх нэр эсвэл нууц үг буруу байна'));
  }
  req.session.user = { id: user.id, username: user.username, fullname: user.fullname, role: user.role };
  res.redirect('/');
});

router.post('/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/login');
});

function loginPage(error = '') {
  return `<!DOCTYPE html>
<html lang="mn">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Нэвтрэх — Хангамжийн алба</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Segoe UI',sans-serif;background:linear-gradient(135deg,#1a2a4a 0%,#2d5a9e 100%);min-height:100vh;display:flex;align-items:center;justify-content:center}
.card{background:#fff;border-radius:16px;padding:40px 36px;width:min(400px,92vw);box-shadow:0 20px 60px rgba(0,0,0,.3)}
.logo{text-align:center;margin-bottom:28px}
.logo h1{font-size:22px;font-weight:700;color:#1a2033;margin-top:12px}
.logo p{font-size:13px;color:#6B7280;margin-top:4px}
.logo-icon{font-size:40px}
.field{margin-bottom:16px}
.field label{display:block;font-size:12px;font-weight:600;color:#374151;margin-bottom:5px;text-transform:uppercase;letter-spacing:.04em}
.field input{width:100%;padding:11px 14px;border:1.5px solid #E5E7EB;border-radius:9px;font-size:14px;transition:border-color .2s;background:#FAFAFA}
.field input:focus{outline:none;border-color:#378ADD;background:#fff}
.btn{width:100%;padding:12px;background:#378ADD;color:#fff;border:none;border-radius:9px;font-size:14px;font-weight:600;cursor:pointer;margin-top:8px;transition:background .2s}
.btn:hover{background:#185FA5}
.err{background:#FEF2F2;border:1px solid #FCA5A5;color:#B91C1C;padding:10px 14px;border-radius:8px;font-size:13px;margin-bottom:16px}
.hint{margin-top:20px;background:#F0F9FF;border-radius:8px;padding:12px 14px;font-size:12px;color:#0C447C}
.hint b{display:block;margin-bottom:4px;font-size:12px}
.hint span{display:block;color:#374151;margin-top:2px}
</style>
</head>
<body>
<div class="card">
  <div class="logo">
    <div class="logo-icon">⛏</div>
    <h1>Хангамжийн алба</h1>
    <p>Худалдан авалтын тайлан самбар</p>
  </div>
  ${error ? `<div class="err">⚠ ${error}</div>` : ''}
  <form method="POST" action="/login">
    <div class="field"><label>Нэвтрэх нэр</label><input type="text" name="username" placeholder="username" required autofocus/></div>
    <div class="field"><label>Нууц үг</label><input type="password" name="password" placeholder="••••••••" required/></div>
    <button class="btn" type="submit">Нэвтрэх →</button>
  </form>
  <div class="hint">
    <b>🔑 Анхны нэвтрэх мэдээлэл:</b>
    <span>admin / admin123 — Бүрэн эрх</span>
    <span>manager / manager123 — Менежер</span>
    <span>viewer / viewer123 — Зөвхөн харах</span>
  </div>
</div>
</body>
</html>`;
}

module.exports = router;
