const express = require('express');
const { getDb } = require("../db");
const db = { prepare: (...a) => getDb().prepare(...a), exec: (...a) => getDb().exec(...a), transaction: (...a) => getDb().transaction(...a) };
const { requireLogin, requireMin } = require('../middleware/auth');

const router = express.Router();
router.use(requireLogin);

// ── Inventory Categories ─────────────────────────────────────────────
router.get('/inv-categories', (req, res) => {
  res.json(db.prepare('SELECT * FROM inventory_categories ORDER BY name').all());
});
router.post('/inv-categories', requireMin('editor'), (req, res) => {
  const { name, color } = req.body;
  if (!name) return res.status(400).json({ error: 'Нэр оруулна уу' });
  try {
    const r = db.prepare('INSERT INTO inventory_categories(name,color) VALUES(?,?)').run(name, color || '#378ADD');
    res.json({ id: r.lastInsertRowid, name, color: color || '#378ADD' });
  } catch { res.status(409).json({ error: 'Давхардсан нэр' }); }
});
router.put('/inv-categories/:id', requireMin('editor'), (req, res) => {
  const { name, color } = req.body;
  db.prepare('UPDATE inventory_categories SET name=?,color=? WHERE id=?').run(name, color, req.params.id);
  res.json({ ok: true });
});
router.delete('/inv-categories/:id', requireMin('manager'), (req, res) => {
  // check if in use
  const used = db.prepare('SELECT COUNT(*) c FROM receipt_lines WHERE cat_id=?').get(req.params.id).c;
  if (used > 0) return res.status(409).json({ error: 'Энэ ангилал ашиглагдаж байна, устгах боломжгүй' });
  db.prepare('DELETE FROM inventory_categories WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

// ── Inventory Items (balance ledger) ────────────────────────────────
router.get('/inv-items', (req, res) => {
  const rows = db.prepare(`
    SELECT i.*, c.name cat_name, c.color cat_color, s.name supplier_name
    FROM inventory_items i
    LEFT JOIN inventory_categories c ON i.cat_id=c.id
    LEFT JOIN suppliers s ON i.supplier_id=s.id
    ORDER BY i.name
  `).all();
  res.json(rows);
});

// ── Receipts ────────────────────────────────────────────────────────
router.get('/receipts', (req, res) => {
  const { month } = req.query;
  let q = `SELECT r.*,u.fullname created_by_name,
    (SELECT COUNT(*) FROM receipt_lines WHERE receipt_id=r.id) line_count,
    (SELECT SUM(qty*unit_price) FROM receipt_lines WHERE receipt_id=r.id) total_amount
    FROM receipts r LEFT JOIN users u ON r.created_by=u.id WHERE 1=1`;
  const p = [];
  if (month) { q += ' AND r.month=?'; p.push(month); }
  q += ' ORDER BY r.created_at DESC';
  res.json(db.prepare(q).all(...p));
});

router.get('/receipts/:id', (req, res) => {
  const receipt = db.prepare('SELECT * FROM receipts WHERE id=?').get(req.params.id);
  if (!receipt) return res.status(404).json({ error: 'Олдсонгүй' });
  receipt.lines = db.prepare(`
    SELECT l.*,
      c.name cat_name, c.color cat_color,
      s.name supplier_name
    FROM receipt_lines l
    LEFT JOIN inventory_categories c ON l.cat_id=c.id
    LEFT JOIN suppliers s ON l.supplier_id=s.id
    WHERE l.receipt_id=?
    ORDER BY l.seq
  `).all(req.params.id);
  res.json(receipt);
});

// POST: create receipt with lines, update balance
router.post('/receipts', requireMin('editor'), (req, res) => {
  const { month, note, lines } = req.body;
  if (!month) return res.status(400).json({ error: 'Сар оруулна уу' });
  if (!lines || !lines.length) return res.status(400).json({ error: 'Мөр байхгүй байна' });

  const receiptId = db.prepare(
    'INSERT INTO receipts(month,note,status,created_by) VALUES(?,?,?,?)'
  ).run(month, note || '', 'Нээлттэй', req.session.user.id).lastInsertRowid;

  const insLine = db.prepare(`
    INSERT INTO receipt_lines(receipt_id,seq,item_name,cat_id,supplier_id,unit,unit_price,qty,total_price,date,note,item_id)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
  `);

  // update or create inventory balance
  const getItem = db.prepare('SELECT id FROM inventory_items WHERE name=? AND cat_id=?');
  const insItem = db.prepare('INSERT INTO inventory_items(name,unit,cat_id,supplier_id,unit_price,qty_balance) VALUES(?,?,?,?,?,?)');
  const updBalance = db.prepare('UPDATE inventory_items SET qty_balance=qty_balance+?, unit_price=?, supplier_id=? WHERE id=?');

  const updateBalance = db.transaction((lines) => {
    lines.forEach((line, idx) => {
      const { item_name, cat_id, supplier_id, unit, unit_price, qty, date, note } = line;
      // upsert inventory item
      let itemRow = getItem.get(item_name, cat_id || null);
      let item_id = null;
      if (itemRow) {
        updBalance.run(qty, unit_price, supplier_id || null, itemRow.id);
        item_id = itemRow.id;
      } else {
        item_id = insItem.run(item_name, unit || 'ш', cat_id || null, supplier_id || null, unit_price, qty).lastInsertRowid;
      }
      insLine.run(receiptId, idx + 1, item_name, cat_id || null, supplier_id || null, unit || 'ш', unit_price, qty, qty * unit_price, date, note || '', item_id);
    });
  });

  updateBalance(lines);
  res.json({ id: receiptId });
});

// PUT: edit receipt lines — reverse old balance, apply new
router.put('/receipts/:id', requireMin('editor'), (req, res) => {
  const receipt = db.prepare('SELECT * FROM receipts WHERE id=?').get(req.params.id);
  if (!receipt) return res.status(404).json({ error: 'Олдсонгүй' });

  const { month, note, lines } = req.body;
  if (!lines || !lines.length) return res.status(400).json({ error: 'Мөр байхгүй байна' });

  const oldLines = db.prepare('SELECT * FROM receipt_lines WHERE receipt_id=?').all(req.params.id);

  const update = db.transaction(() => {
    // reverse old balances
    oldLines.forEach(l => {
      if (l.item_id) {
        db.prepare('UPDATE inventory_items SET qty_balance=qty_balance-? WHERE id=?').run(l.qty, l.item_id);
      }
    });
    // delete old lines
    db.prepare('DELETE FROM receipt_lines WHERE receipt_id=?').run(req.params.id);
    // update header
    db.prepare('UPDATE receipts SET month=?,note=? WHERE id=?').run(month, note || '', req.params.id);

    // insert new lines & update balances
    const insLine = db.prepare(`INSERT INTO receipt_lines(receipt_id,seq,item_name,cat_id,supplier_id,unit,unit_price,qty,total_price,date,note,item_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`);
    const getItem = db.prepare('SELECT id FROM inventory_items WHERE name=? AND cat_id=?');
    const insItem = db.prepare('INSERT INTO inventory_items(name,unit,cat_id,supplier_id,unit_price,qty_balance) VALUES(?,?,?,?,?,?)');

    lines.forEach((line, idx) => {
      const { item_name, cat_id, supplier_id, unit, unit_price, qty, date, note } = line;
      let itemRow = getItem.get(item_name, cat_id || null);
      let item_id = null;
      if (itemRow) {
        db.prepare('UPDATE inventory_items SET qty_balance=qty_balance+?,unit_price=?,supplier_id=? WHERE id=?').run(qty, unit_price, supplier_id || null, itemRow.id);
        item_id = itemRow.id;
      } else {
        item_id = insItem.run(item_name, unit || 'ш', cat_id || null, supplier_id || null, unit_price, qty).lastInsertRowid;
      }
      insLine.run(req.params.id, idx + 1, item_name, cat_id || null, supplier_id || null, unit || 'ш', unit_price, qty, qty * unit_price, date, note || '', item_id);
    });
  });

  update();
  res.json({ ok: true });
});

// DELETE receipt — reverse balances
router.delete('/receipts/:id', requireMin('manager'), (req, res) => {
  const lines = db.prepare('SELECT * FROM receipt_lines WHERE receipt_id=?').all(req.params.id);
  const del = db.transaction(() => {
    lines.forEach(l => {
      if (l.item_id) db.prepare('UPDATE inventory_items SET qty_balance=qty_balance-? WHERE id=?').run(l.qty, l.item_id);
    });
    db.prepare('DELETE FROM receipts WHERE id=?').run(req.params.id);
  });
  del();
  res.json({ ok: true });
});

module.exports = router;
