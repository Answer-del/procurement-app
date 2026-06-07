const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');

// sql.js wrapper that mimics better-sqlite3 API
const initSqlJs = require('sql.js');

const DB_PATH = path.join(__dirname, 'data.db');

let sqlJsDbRef = null; // raw sql.js DB reference for export
let db = null;

// Save DB to disk
function saveDb() {
  if (!sqlJsDbRef) return;
  const data = sqlJsDbRef.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

// Auto-save every 2 seconds if dirty
let dirty = false;
setInterval(() => { if (dirty) { saveDb(); dirty = false; } }, 2000);

// Сервер зогсоход заавал хадгална
function shutdown() {
  if (dirty || sqlJsDbRef) {
    try { saveDb(); } catch(e) {}
  }
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('exit', () => { if (sqlJsDbRef) try { saveDb(); } catch(e) {} });

// Wrap sql.js to mimic better-sqlite3 synchronous API
function wrapDb(sqlJsDb) {
  return {
    _db: sqlJsDb,
    pragma(str) {
      try { sqlJsDb.run('PRAGMA ' + str); } catch(e) {}
    },
    exec(sql) {
      sqlJsDb.run(sql);
      saveDb();
    },
    prepare(sql) {
      return {
        _sql: sql,
        run(...params) {
          sqlJsDb.run(sql, params);
          // get last insert rowid
          const res = sqlJsDb.exec('SELECT last_insert_rowid() as id');
          const lastId = res[0]?.values[0][0] || 0;
          saveDb(); // шууд хадгална
          return { lastInsertRowid: lastId, changes: 1 };
        },
        get(...params) {
          const stmt = sqlJsDb.prepare(sql);
          stmt.bind(params);
          if (stmt.step()) {
            const cols = stmt.getColumnNames();
            const vals = stmt.get();
            stmt.free();
            const obj = {};
            cols.forEach((c, i) => obj[c] = vals[i]);
            return obj;
          }
          stmt.free();
          return undefined;
        },
        all(...params) {
          const stmt = sqlJsDb.prepare(sql);
          stmt.bind(params);
          const cols = stmt.getColumnNames();
          const rows = [];
          while (stmt.step()) {
            const vals = stmt.get();
            const obj = {};
            cols.forEach((c, i) => obj[c] = vals[i]);
            rows.push(obj);
          }
          stmt.free();
          return rows;
        }
      };
    },
    transaction(fn) {
      return (...args) => {
        sqlJsDb.run('BEGIN');
        try {
          fn(...args);
          sqlJsDb.run('COMMIT');
          saveDb(); // шууд хадгална
        } catch(e) {
          sqlJsDb.run('ROLLBACK');
          throw e;
        }
      };
    }
  };
}

async function initDb() {
  const SQL = await initSqlJs();
  let sqlJsDb;
  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    sqlJsDb = new SQL.Database(fileBuffer);
  } else {
    sqlJsDb = new SQL.Database();
  }
  sqlJsDbRef = sqlJsDb; // set raw reference for saveDb
  db = wrapDb(sqlJsDb);

  // Schema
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
      company_id INTEGER,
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
      cat_id INTEGER,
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
      supplier_id INTEGER,
      payment_id INTEGER,
      company_id INTEGER,
      project_id INTEGER,
      status TEXT NOT NULL DEFAULT 'Хүлээн авсан',
      created_by INTEGER,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS transaction_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      txn_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      cat_id INTEGER,
      qty REAL NOT NULL,
      price REAL NOT NULL
    );
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      num TEXT NOT NULL,
      date TEXT NOT NULL,
      company_id INTEGER,
      project_id INTEGER,
      total REAL DEFAULT 0,
      status TEXT DEFAULT 'Хүлээгдэж байна',
      items TEXT,
      note TEXT,
      created_by INTEGER,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS order_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      filename TEXT NOT NULL
    );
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
      cat_id INTEGER,
      supplier_id INTEGER,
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
      created_by INTEGER,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS receipt_lines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_id INTEGER NOT NULL,
      seq INTEGER NOT NULL,
      item_name TEXT NOT NULL,
      cat_id INTEGER,
      supplier_id INTEGER,
      unit TEXT NOT NULL DEFAULT 'ш',
      unit_price REAL NOT NULL DEFAULT 0,
      qty REAL NOT NULL DEFAULT 0,
      total_price REAL DEFAULT 0,
      date TEXT NOT NULL,
      note TEXT,
      item_id INTEGER
    );
  `);
  saveDb();

  // Seed
  const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  if (!userCount) {
    db.prepare('INSERT INTO users(username,password,fullname,role) VALUES(?,?,?,?)').run('admin', bcrypt.hashSync('admin123',10), 'Системийн Админ', 'admin');
    db.prepare('INSERT INTO users(username,password,fullname,role) VALUES(?,?,?,?)').run('manager', bcrypt.hashSync('manager123',10), 'Хангамжийн Дарга', 'manager');
    db.prepare('INSERT INTO users(username,password,fullname,role) VALUES(?,?,?,?)').run('viewer', bcrypt.hashSync('viewer123',10), 'Хэрэглэгч', 'viewer');

    [['Тоног төхөөрөмж','#378ADD'],['Химийн бодис','#1D9E75'],['ХАБ хэрэгсэл','#EF9F27'],['Мэдээлэл технологи','#D4537E']]
      .forEach(c => db.prepare('INSERT INTO categories(name,color) VALUES(?,?)').run(...c));

    db.prepare('INSERT INTO suppliers(name,contact,cat_id) VALUES(?,?,?)').run('МонгоТех ХХК','9911-2233',1);
    db.prepare('INSERT INTO suppliers(name,contact,cat_id) VALUES(?,?,?)').run('Хими Трейд','9922-4455',2);
    db.prepare('INSERT INTO suppliers(name,contact,cat_id) VALUES(?,?,?)').run('SafeWork','9933-6677',3);
    db.prepare('INSERT INTO suppliers(name,contact,cat_id) VALUES(?,?,?)').run('ITMongolia','9944-8899',4);

    db.prepare('INSERT INTO payment_conditions(name,days,advance,color) VALUES(?,?,?,?)').run('Урьдчилгаагүй / 30 хоног',30,0,'#378ADD');
    db.prepare('INSERT INTO payment_conditions(name,days,advance,color) VALUES(?,?,?,?)').run('50% урьдчилгаа',14,50,'#1D9E75');
    db.prepare('INSERT INTO payment_conditions(name,days,advance,color) VALUES(?,?,?,?)').run('100% урьдчилгаа',0,100,'#EF9F27');
    db.prepare('INSERT INTO payment_conditions(name,days,advance,color) VALUES(?,?,?,?)').run('60 хоногийн дотор',60,0,'#D4537E');

    [['Тоног төхөөрөмж','#378ADD'],['Химийн бодис','#1D9E75'],['ХАБ хэрэгсэл','#EF9F27'],['Мэдээлэл технологи','#D4537E'],['Аж ахуйн хэрэгсэл','#7F77DD'],['Сэлбэг хэрэгсэл','#D85A30']]
      .forEach(c => db.prepare('INSERT INTO inventory_categories(name,color) VALUES(?,?)').run(...c));

    const c1 = db.prepare('INSERT INTO companies(name,register_num,contact,address) VALUES(?,?,?,?)').run('Оюу Толгой ХХК','1234567','7700-1111','Өмнөговь аймаг').lastInsertRowid;
    const c2 = db.prepare('INSERT INTO companies(name,register_num,contact,address) VALUES(?,?,?,?)').run('Эрдэнэт Үйлдвэр','7654321','7700-2222','Орхон аймаг').lastInsertRowid;
    const p1 = db.prepare('INSERT INTO projects(name,code,company_id,location,status,budget) VALUES(?,?,?,?,?,?)').run('Медведев гүний уурхай','OT-2026-01',c1,'Өмнөговь','Идэвхтэй',5000000000).lastInsertRowid;
    const p2 = db.prepare('INSERT INTO projects(name,code,company_id,location,status,budget) VALUES(?,?,?,?,?,?)').run('Шинэ цех барилга','ER-2026-02',c2,'Орхон','Идэвхтэй',2000000000).lastInsertRowid;

    const t1 = db.prepare('INSERT INTO transactions(date,doc,supplier_id,payment_id,company_id,project_id,status,created_by) VALUES(?,?,?,?,?,?,?,?)').run('2026-05-02','ЗА-2026-031',1,1,c1,p1,'Хүлээн авсан',1).lastInsertRowid;
    db.prepare('INSERT INTO transaction_items(txn_id,name,cat_id,qty,price) VALUES(?,?,?,?,?)').run(t1,'Drill bit set',1,10,450000);
    db.prepare('INSERT INTO transaction_items(txn_id,name,cat_id,qty,price) VALUES(?,?,?,?,?)').run(t1,'Pump seal kit',1,5,280000);

    saveDb();
    console.log('✅ Seed data created');
  }

  return db;
}

module.exports = { initDb, getDb: () => db };
