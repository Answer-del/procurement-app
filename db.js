const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const path = require('path');

const db = new Database(path.join(__dirname, 'data.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    fullname TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'viewer',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS companies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    register_num TEXT,
    contact TEXT,
    address TEXT,
    note TEXT,
    active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    code TEXT,
    company_id INTEGER REFERENCES companies(id),
    location TEXT,
    start_date TEXT,
    end_date TEXT,
    budget REAL DEFAULT 0,
    status TEXT DEFAULT 'Идэвхтэй',
    note TEXT,
    active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    color TEXT NOT NULL DEFAULT '#378ADD'
  );
  CREATE TABLE IF NOT EXISTS suppliers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    contact TEXT,
    cat_id INTEGER REFERENCES categories(id),
    note TEXT,
    active INTEGER DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS payment_conditions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    days INTEGER DEFAULT 30,
    advance INTEGER DEFAULT 0,
    color TEXT DEFAULT '#378ADD',
    note TEXT
  );
  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    doc TEXT NOT NULL,
    supplier_id INTEGER REFERENCES suppliers(id),
    payment_id INTEGER REFERENCES payment_conditions(id),
    company_id INTEGER REFERENCES companies(id),
    project_id INTEGER REFERENCES projects(id),
    status TEXT NOT NULL DEFAULT 'Хүлээн авсан',
    created_by INTEGER REFERENCES users(id),
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS transaction_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    txn_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    cat_id INTEGER REFERENCES categories(id),
    qty REAL NOT NULL,
    price REAL NOT NULL
  );
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    num TEXT NOT NULL,
    date TEXT NOT NULL,
    company_id INTEGER REFERENCES companies(id),
    project_id INTEGER REFERENCES projects(id),
    total REAL DEFAULT 0,
    status TEXT DEFAULT 'Хүлээгдэж байна',
    items TEXT,
    note TEXT,
    created_by INTEGER REFERENCES users(id),
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS order_images (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    filename TEXT NOT NULL
  );
`);

// ALTER existing tables if columns missing (safe migration)
function safeAlter(sql) { try { db.exec(sql); } catch(e) {} }
safeAlter('ALTER TABLE transactions ADD COLUMN company_id INTEGER REFERENCES companies(id)');
safeAlter('ALTER TABLE transactions ADD COLUMN project_id INTEGER REFERENCES projects(id)');
safeAlter('ALTER TABLE orders ADD COLUMN company_id INTEGER REFERENCES companies(id)');
safeAlter('ALTER TABLE orders ADD COLUMN project_id INTEGER REFERENCES projects(id)');

// Seed once
if (!db.prepare('SELECT id FROM users LIMIT 1').get()) {
  db.prepare('INSERT INTO users(username,password,fullname,role) VALUES(?,?,?,?)').run('admin',bcrypt.hashSync('admin123',10),'Системийн Админ','admin');
  db.prepare('INSERT INTO users(username,password,fullname,role) VALUES(?,?,?,?)').run('manager',bcrypt.hashSync('manager123',10),'Хангамжийн Дарга','manager');
  db.prepare('INSERT INTO users(username,password,fullname,role) VALUES(?,?,?,?)').run('viewer',bcrypt.hashSync('viewer123',10),'Хэрэглэгч','viewer');

  const cats=[['Тоног төхөөрөмж','#378ADD'],['Химийн бодис','#1D9E75'],['ХАБ хэрэгсэл','#EF9F27'],['Мэдээлэл технологи','#D4537E']];
  cats.forEach(c=>db.prepare('INSERT INTO categories(name,color) VALUES(?,?)').run(...c));

  db.prepare('INSERT INTO suppliers(name,contact,cat_id) VALUES(?,?,?)').run('МонгоТех ХХК','9911-2233',1);
  db.prepare('INSERT INTO suppliers(name,contact,cat_id) VALUES(?,?,?)').run('Хими Трейд','9922-4455',2);
  db.prepare('INSERT INTO suppliers(name,contact,cat_id) VALUES(?,?,?)').run('SafeWork','9933-6677',3);
  db.prepare('INSERT INTO suppliers(name,contact,cat_id) VALUES(?,?,?)').run('ITMongolia','9944-8899',4);

  db.prepare('INSERT INTO payment_conditions(name,days,advance,color) VALUES(?,?,?,?)').run('Урьдчилгаагүй / 30 хоног',30,0,'#378ADD');
  db.prepare('INSERT INTO payment_conditions(name,days,advance,color) VALUES(?,?,?,?)').run('50% урьдчилгаа',14,50,'#1D9E75');
  db.prepare('INSERT INTO payment_conditions(name,days,advance,color) VALUES(?,?,?,?)').run('100% урьдчилгаа',0,100,'#EF9F27');
  db.prepare('INSERT INTO payment_conditions(name,days,advance,color) VALUES(?,?,?,?)').run('60 хоногийн дотор',60,0,'#D4537E');

  // Sample companies & projects
  const c1=db.prepare('INSERT INTO companies(name,register_num,contact,address) VALUES(?,?,?,?)').run('Оюу Толгой ХХК','1234567','7700-1111','Өмнөговь аймаг').lastInsertRowid;
  const c2=db.prepare('INSERT INTO companies(name,register_num,contact,address) VALUES(?,?,?,?)').run('Эрдэнэт Үйлдвэр','7654321','7700-2222','Орхон аймаг').lastInsertRowid;

  const p1=db.prepare('INSERT INTO projects(name,code,company_id,location,status,budget) VALUES(?,?,?,?,?,?)').run('Медведев гүний уурхай','OT-2026-01',c1,'Өмнөговь','Идэвхтэй',5000000000).lastInsertRowid;
  const p2=db.prepare('INSERT INTO projects(name,code,company_id,location,status,budget) VALUES(?,?,?,?,?,?)').run('Шинэ цех барилга','ER-2026-02',c2,'Орхон','Идэвхтэй',2000000000).lastInsertRowid;

  const aid=1;
  const t1=db.prepare('INSERT INTO transactions(date,doc,supplier_id,payment_id,company_id,project_id,status,created_by) VALUES(?,?,?,?,?,?,?,?)').run('2026-05-02','ЗА-2026-031',1,1,c1,p1,'Хүлээн авсан',aid).lastInsertRowid;
  db.prepare('INSERT INTO transaction_items(txn_id,name,cat_id,qty,price) VALUES(?,?,?,?,?)').run(t1,'Drill bit set',1,10,450000);
  db.prepare('INSERT INTO transaction_items(txn_id,name,cat_id,qty,price) VALUES(?,?,?,?,?)').run(t1,'Pump seal kit',1,5,280000);
  const t2=db.prepare('INSERT INTO transactions(date,doc,supplier_id,payment_id,company_id,project_id,status,created_by) VALUES(?,?,?,?,?,?,?,?)').run('2026-05-05','ЗА-2026-032',2,1,c2,p2,'Хүлээн авсан',aid).lastInsertRowid;
  db.prepare('INSERT INTO transaction_items(txn_id,name,cat_id,qty,price) VALUES(?,?,?,?,?)').run(t2,'Sodium cyanide',2,50,320000);

  console.log('✅ Seed data created. admin/admin123 | manager/manager123 | viewer/viewer123');
}

module.exports = db;

// ── Inventory tables (safe add) ──────────────────────────────────────
db.exec(`
  CREATE TABLE IF NOT EXISTS inventory_categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    color TEXT NOT NULL DEFAULT '#378ADD',
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS inventory_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    unit TEXT NOT NULL DEFAULT 'ш',
    cat_id INTEGER REFERENCES inventory_categories(id),
    supplier_id INTEGER REFERENCES suppliers(id),
    unit_price REAL DEFAULT 0,
    qty_balance REAL DEFAULT 0,
    note TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS receipts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    month TEXT NOT NULL,
    note TEXT,
    status TEXT DEFAULT 'Нээлттэй',
    created_by INTEGER REFERENCES users(id),
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS receipt_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    receipt_id INTEGER NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
    seq INTEGER NOT NULL,
    item_name TEXT NOT NULL,
    cat_id INTEGER REFERENCES inventory_categories(id),
    supplier_id INTEGER REFERENCES suppliers(id),
    unit TEXT NOT NULL DEFAULT 'ш',
    unit_price REAL NOT NULL DEFAULT 0,
    qty REAL NOT NULL DEFAULT 0,
    total_price REAL DEFAULT 0,
    date TEXT NOT NULL,
    note TEXT,
    item_id INTEGER REFERENCES inventory_items(id)
  );
`);

// Seed inventory categories if empty
if (!db.prepare('SELECT id FROM inventory_categories LIMIT 1').get()) {
  [
    ['Тоног төхөөрөмж','#378ADD'],
    ['Химийн бодис','#1D9E75'],
    ['ХАБ хэрэгсэл','#EF9F27'],
    ['Мэдээлэл технологи','#D4537E'],
    ['Аж ахуйн хэрэгсэл','#7F77DD'],
    ['Сэлбэг хэрэгсэл','#D85A30'],
  ].forEach(c => db.prepare('INSERT INTO inventory_categories(name,color) VALUES(?,?)').run(...c));
}
