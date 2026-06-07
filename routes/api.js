const express = require('express');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { getDb } = require("../db");
const db = { prepare: (...a) => getDb().prepare(...a), exec: (...a) => getDb().exec(...a), transaction: (...a) => getDb().transaction(...a) };
const { requireLogin, requireMin, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireLogin);

// multer
const storage = multer.diskStorage({
  destination:(req,file,cb)=>{const d=path.join(__dirname,'../public/uploads');if(!fs.existsSync(d))fs.mkdirSync(d,{recursive:true});cb(null,d);},
  filename:(req,file,cb)=>cb(null,Date.now()+'-'+Math.random().toString(36).slice(2)+path.extname(file.originalname))
});
const upload = multer({storage,limits:{files:6,fileSize:5*1024*1024}});

// ── ME ──────────────────────────────────────────────────────────────
router.get('/me',(req,res)=>res.json(req.session.user));

// ── COMPANIES ───────────────────────────────────────────────────────
router.get('/companies',(req,res)=>{
  res.json(db.prepare('SELECT * FROM companies WHERE active=1 ORDER BY name').all());
});
router.post('/companies',requireMin('editor'),(req,res)=>{
  const{name,register_num,contact,address,note}=req.body;
  if(!name) return res.status(400).json({error:'Нэр оруулна уу'});
  try{
    const r=db.prepare('INSERT INTO companies(name,register_num,contact,address,note) VALUES(?,?,?,?,?)').run(name,register_num||'',contact||'',address||'',note||'');
    res.json({id:r.lastInsertRowid,name,register_num,contact,address,note,active:1});
  }catch{res.status(409).json({error:'Давхардсан нэр'});}
});
router.put('/companies/:id',requireMin('editor'),(req,res)=>{
  const{name,register_num,contact,address,note}=req.body;
  db.prepare('UPDATE companies SET name=?,register_num=?,contact=?,address=?,note=? WHERE id=?').run(name,register_num||'',contact||'',address||'',note||'',req.params.id);
  res.json({ok:true});
});
router.delete('/companies/:id',requireMin('manager'),(req,res)=>{
  db.prepare('UPDATE companies SET active=0 WHERE id=?').run(req.params.id);
  res.json({ok:true});
});

// ── PROJECTS ────────────────────────────────────────────────────────
router.get('/projects',(req,res)=>{
  const{company_id}=req.query;
  let q='SELECT p.*,c.name company_name FROM projects p LEFT JOIN companies c ON p.company_id=c.id WHERE p.active=1';
  const params=[];
  if(company_id&&company_id!=='all'){q+=' AND p.company_id=?';params.push(company_id);}
  q+=' ORDER BY p.name';
  res.json(db.prepare(q).all(...params));
});
router.post('/projects',requireMin('editor'),(req,res)=>{
  const{name,code,company_id,location,start_date,end_date,budget,status,note}=req.body;
  if(!name) return res.status(400).json({error:'Нэр оруулна уу'});
  try{
    const r=db.prepare('INSERT INTO projects(name,code,company_id,location,start_date,end_date,budget,status,note) VALUES(?,?,?,?,?,?,?,?,?)').run(name,code||'',company_id||null,location||'',start_date||'',end_date||'',budget||0,status||'Идэвхтэй',note||'');
    res.json({id:r.lastInsertRowid});
  }catch{res.status(409).json({error:'Давхардсан нэр'});}
});
router.put('/projects/:id',requireMin('editor'),(req,res)=>{
  const{name,code,company_id,location,start_date,end_date,budget,status,note}=req.body;
  db.prepare('UPDATE projects SET name=?,code=?,company_id=?,location=?,start_date=?,end_date=?,budget=?,status=?,note=? WHERE id=?').run(name,code||'',company_id||null,location||'',start_date||'',end_date||'',budget||0,status||'Идэвхтэй',note||'',req.params.id);
  res.json({ok:true});
});
router.delete('/projects/:id',requireMin('manager'),(req,res)=>{
  db.prepare('UPDATE projects SET active=0 WHERE id=?').run(req.params.id);
  res.json({ok:true});
});

// ── CATEGORIES ──────────────────────────────────────────────────────
router.get('/categories',(req,res)=>res.json(db.prepare('SELECT * FROM categories ORDER BY id').all()));
router.post('/categories',requireMin('editor'),(req,res)=>{
  const{name,color}=req.body;if(!name) return res.status(400).json({error:'Нэр оруулна уу'});
  try{const r=db.prepare('INSERT INTO categories(name,color)VALUES(?,?)').run(name,color||'#378ADD');res.json({id:r.lastInsertRowid,name,color});}
  catch{res.status(409).json({error:'Давхардсан нэр'});}
});
router.put('/categories/:id',requireMin('editor'),(req,res)=>{
  db.prepare('UPDATE categories SET name=?,color=? WHERE id=?').run(req.body.name,req.body.color,req.params.id);res.json({ok:true});
});
router.delete('/categories/:id',requireMin('manager'),(req,res)=>{
  const used=db.prepare('SELECT COUNT(*) c FROM transaction_items WHERE cat_id=?').get(req.params.id).c;
  if(used>0) return res.status(409).json({error:`Энэ ангилал ${used} гүйлгээнд ашиглагдаж байна, устгах боломжгүй`});
  db.prepare('DELETE FROM categories WHERE id=?').run(req.params.id);res.json({ok:true});
});

// ── SUPPLIERS ───────────────────────────────────────────────────────
router.get('/suppliers',(req,res)=>{
  res.json(db.prepare('SELECT s.*,c.name cat_name,c.color cat_color FROM suppliers s LEFT JOIN categories c ON s.cat_id=c.id WHERE s.active=1 ORDER BY s.name').all());
});
router.post('/suppliers',requireMin('editor'),(req,res)=>{
  const{name,contact,cat_id,note}=req.body;if(!name) return res.status(400).json({error:'Нэр оруулна уу'});
  try{const r=db.prepare('INSERT INTO suppliers(name,contact,cat_id,note)VALUES(?,?,?,?)').run(name,contact||'',cat_id||null,note||'');res.json({id:r.lastInsertRowid,name});}
  catch{res.status(409).json({error:'Давхардсан нэр'});}
});
router.put('/suppliers/:id',requireMin('editor'),(req,res)=>{
  const{name,contact,cat_id,note}=req.body;
  db.prepare('UPDATE suppliers SET name=?,contact=?,cat_id=?,note=? WHERE id=?').run(name,contact,cat_id||null,note,req.params.id);res.json({ok:true});
});
router.delete('/suppliers/:id',requireMin('manager'),(req,res)=>{
  db.prepare('UPDATE suppliers SET active=0 WHERE id=?').run(req.params.id);res.json({ok:true});
});

// ── PAYMENT CONDITIONS ──────────────────────────────────────────────
router.get('/payments',(req,res)=>res.json(db.prepare('SELECT * FROM payment_conditions ORDER BY id').all()));
router.post('/payments',requireMin('editor'),(req,res)=>{
  const{name,days,advance,color,note}=req.body;if(!name) return res.status(400).json({error:'Нэр оруулна уу'});
  try{const r=db.prepare('INSERT INTO payment_conditions(name,days,advance,color,note)VALUES(?,?,?,?,?)').run(name,days||0,advance||0,color||'#378ADD',note||'');res.json({id:r.lastInsertRowid});}
  catch{res.status(409).json({error:'Давхардсан нэр'});}
});
router.put('/payments/:id',requireMin('editor'),(req,res)=>{
  const{name,days,advance,color,note}=req.body;
  db.prepare('UPDATE payment_conditions SET name=?,days=?,advance=?,color=?,note=? WHERE id=?').run(name,days,advance,color,note,req.params.id);res.json({ok:true});
});
router.delete('/payments/:id',requireMin('manager'),(req,res)=>{
  db.prepare('DELETE FROM payment_conditions WHERE id=?').run(req.params.id);res.json({ok:true});
});

// ── TRANSACTIONS ────────────────────────────────────────────────────
router.get('/transactions',(req,res)=>{
  const{from,to,supplier_id,payment_id,company_id,project_id,status}=req.query;
  if(!from||!to) return res.status(400).json({error:'from/to шаардлагатай'});
  let q=`SELECT t.*,
    s.name supplier_name,
    p.name payment_name, p.color payment_color,
    co.name company_name,
    pr.name project_name, pr.code project_code,
    u.fullname created_by_name
    FROM transactions t
    LEFT JOIN suppliers s ON t.supplier_id=s.id
    LEFT JOIN payment_conditions p ON t.payment_id=p.id
    LEFT JOIN companies co ON t.company_id=co.id
    LEFT JOIN projects pr ON t.project_id=pr.id
    LEFT JOIN users u ON t.created_by=u.id
    WHERE t.date>=? AND t.date<=?`;
  const params=[from,to];
  if(supplier_id&&supplier_id!=='all'){q+=' AND t.supplier_id=?';params.push(supplier_id);}
  if(payment_id&&payment_id!=='all'){q+=' AND t.payment_id=?';params.push(payment_id);}
  if(company_id&&company_id!=='all'){q+=' AND t.company_id=?';params.push(company_id);}
  if(project_id&&project_id!=='all'){q+=' AND t.project_id=?';params.push(project_id);}
  if(status&&status!=='all'){q+=' AND t.status=?';params.push(status);}
  q+=' ORDER BY t.date DESC,t.id DESC';
  const txns=db.prepare(q).all(...params);
  txns.forEach(t=>{
    t.items=db.prepare('SELECT ti.*,c.name cat_name,c.color cat_color FROM transaction_items ti LEFT JOIN categories c ON ti.cat_id=c.id WHERE ti.txn_id=?').all(t.id);
  });
  res.json(txns);
});

router.post('/transactions',requireMin('editor'),(req,res)=>{
  const{date,doc,supplier_id,payment_id,company_id,project_id,status,items}=req.body;
  if(!date||!supplier_id||!items?.length) return res.status(400).json({error:'Заавал талбарууд дутуу'});
  const tid=db.prepare('INSERT INTO transactions(date,doc,supplier_id,payment_id,company_id,project_id,status,created_by) VALUES(?,?,?,?,?,?,?,?)').run(date,doc,supplier_id,payment_id||null,company_id||null,project_id||null,status||'Хүлээн авсан',req.session.user.id).lastInsertRowid;
  const ins=db.prepare('INSERT INTO transaction_items(txn_id,name,cat_id,qty,price) VALUES(?,?,?,?,?)');
  items.forEach(i=>ins.run(tid,i.name,i.cat_id||null,i.qty,i.price));
  res.json({id:tid});
});
router.put('/transactions/:id',requireMin('editor'),(req,res)=>{
  const t=db.prepare('SELECT * FROM transactions WHERE id=?').get(req.params.id);
  if(!t) return res.status(404).json({error:'Олдсонгүй'});
  if(req.session.user.role==='editor'&&t.created_by!==req.session.user.id) return res.status(403).json({error:'Зөвхөн өөрийнхөө бүртгэлийг засах боломжтой'});
  const{date,doc,supplier_id,payment_id,company_id,project_id,status,items}=req.body;
  db.prepare('UPDATE transactions SET date=?,doc=?,supplier_id=?,payment_id=?,company_id=?,project_id=?,status=?,updated_at=datetime("now") WHERE id=?').run(date,doc,supplier_id,payment_id||null,company_id||null,project_id||null,status,req.params.id);
  if(items){
    db.prepare('DELETE FROM transaction_items WHERE txn_id=?').run(req.params.id);
    const ins=db.prepare('INSERT INTO transaction_items(txn_id,name,cat_id,qty,price) VALUES(?,?,?,?,?)');
    items.forEach(i=>ins.run(req.params.id,i.name,i.cat_id||null,i.qty,i.price));
  }
  res.json({ok:true});
});
router.delete('/transactions/:id',requireMin('manager'),(req,res)=>{
  db.prepare('DELETE FROM transactions WHERE id=?').run(req.params.id);res.json({ok:true});
});

// ── ORDERS ──────────────────────────────────────────────────────────
router.get('/orders',(req,res)=>{
  const{status}=req.query;
  let q='SELECT o.*,co.name company_name,pr.name project_name,pr.code project_code,u.fullname created_by_name FROM orders o LEFT JOIN companies co ON o.company_id=co.id LEFT JOIN projects pr ON o.project_id=pr.id LEFT JOIN users u ON o.created_by=u.id WHERE 1=1';
  const p=[];
  if(status&&status!=='all'){q+=' AND o.status=?';p.push(status);}
  q+=' ORDER BY o.created_at DESC';
  const rows=db.prepare(q).all(...p);
  rows.forEach(o=>{o.images=db.prepare('SELECT filename FROM order_images WHERE order_id=?').all(o.id).map(r=>'/uploads/'+r.filename);});
  res.json(rows);
});
router.post('/orders',requireMin('editor'),upload.array('images',6),(req,res)=>{
  const{num,date,company_id,project_id,total,status,items,note}=req.body;
  if(!num||!date) return res.status(400).json({error:'Дугаар болон огноо заавал'});
  const oid=db.prepare('INSERT INTO orders(num,date,company_id,project_id,total,status,items,note,created_by) VALUES(?,?,?,?,?,?,?,?,?)').run(num,date,company_id||null,project_id||null,total||0,status||'Хүлээгдэж байна',items||'',note||'',req.session.user.id).lastInsertRowid;
  if(req.files?.length){const ins=db.prepare('INSERT INTO order_images(order_id,filename) VALUES(?,?)');req.files.forEach(f=>ins.run(oid,f.filename));}
  res.json({id:oid});
});
router.put('/orders/:id',requireMin('editor'),upload.array('images',6),(req,res)=>{
  const{num,date,company_id,project_id,total,status,items,note}=req.body;
  db.prepare('UPDATE orders SET num=?,date=?,company_id=?,project_id=?,total=?,status=?,items=?,note=? WHERE id=?').run(num,date,company_id||null,project_id||null,total||0,status,items||'',note||'',req.params.id);
  if(req.files?.length){
    const cnt=db.prepare('SELECT COUNT(*) c FROM order_images WHERE order_id=?').get(req.params.id).c;
    if(cnt+req.files.length<=6){const ins=db.prepare('INSERT INTO order_images(order_id,filename) VALUES(?,?)');req.files.forEach(f=>ins.run(req.params.id,f.filename));}
  }
  res.json({ok:true});
});
router.patch('/orders/:id/status',requireMin('editor'),(req,res)=>{
  db.prepare('UPDATE orders SET status=? WHERE id=?').run(req.body.status,req.params.id);res.json({ok:true});
});
router.delete('/orders/:id',requireMin('manager'),(req,res)=>{
  const imgs=db.prepare('SELECT filename FROM order_images WHERE order_id=?').all(req.params.id);
  imgs.forEach(i=>{const fp=path.join(__dirname,'../public/uploads',i.filename);if(fs.existsSync(fp))fs.unlinkSync(fp);});
  db.prepare('DELETE FROM orders WHERE id=?').run(req.params.id);res.json({ok:true});
});

// ── USERS ────────────────────────────────────────────────────────────
router.get('/users',requireRole('admin'),(req,res)=>{
  res.json(db.prepare('SELECT id,username,fullname,role,active,created_at FROM users ORDER BY id').all());
});
router.post('/users',requireRole('admin'),(req,res)=>{
  const{username,password,fullname,role}=req.body;
  if(!username||!password||!fullname) return res.status(400).json({error:'Бүх талбар заавал'});
  try{const r=db.prepare('INSERT INTO users(username,password,fullname,role) VALUES(?,?,?,?)').run(username,bcrypt.hashSync(password,10),fullname,role||'viewer');res.json({id:r.lastInsertRowid});}
  catch{res.status(409).json({error:'Нэвтрэх нэр давхардсан'});}
});
router.put('/users/:id',requireRole('admin'),(req,res)=>{
  const{fullname,role,active,password}=req.body;
  const u=db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id);
  if(!u) return res.status(404).json({error:'Олдсонгүй'});
  if(u.id===req.session.user.id&&role&&role!=='admin') return res.status(400).json({error:'Өөрийн эрхийг бууруулах боломжгүй'});
  if(password&&password.length>=6) db.prepare('UPDATE users SET password=? WHERE id=?').run(bcrypt.hashSync(password,10),req.params.id);
  if(fullname!=null) db.prepare('UPDATE users SET fullname=? WHERE id=?').run(fullname,req.params.id);
  if(role!=null) db.prepare('UPDATE users SET role=? WHERE id=?').run(role,req.params.id);
  if(active!=null) db.prepare('UPDATE users SET active=? WHERE id=?').run(active?1:0,req.params.id);
  res.json({ok:true});
});
router.delete('/users/:id',requireRole('admin'),(req,res)=>{
  if(parseInt(req.params.id)===req.session.user.id) return res.status(400).json({error:'Өөрийгөө устгах боломжгүй'});
  db.prepare('UPDATE users SET active=0 WHERE id=?').run(req.params.id);res.json({ok:true});
});

// ── COMPARE: current period vs previous same-length period ──────────
router.get('/transactions/compare',(req,res)=>{
  const{from,to}=req.query;
  if(!from||!to) return res.status(400).json({error:'from/to шаардлагатай'});
  const days=Math.round((new Date(to)-new Date(from))/(86400000))+1;
  const pFrom=new Date(from);pFrom.setDate(pFrom.getDate()-days);
  const pTo=new Date(from);pTo.setDate(pTo.getDate()-1);
  const pFromStr=pFrom.toISOString().split('T')[0];
  const pToStr=pTo.toISOString().split('T')[0];
  function getTotal(f,t){
    const rows=db.prepare(`SELECT ti.qty,ti.price FROM transaction_items ti JOIN transactions tx ON ti.txn_id=tx.id WHERE tx.date>=? AND tx.date<=?`).all(f,t);
    return rows.reduce((s,r)=>s+r.qty*r.price,0);
  }
  function getDailyTotals(f,t,numDays){
    const result=[];
    for(let i=0;i<numDays;i++){
      const d=new Date(f);d.setDate(d.getDate()+i);
      const ds=d.toISOString().split('T')[0];
      const rows=db.prepare(`SELECT ti.qty,ti.price FROM transaction_items ti JOIN transactions tx ON ti.txn_id=tx.id WHERE tx.date=?`).all(ds);
      result.push({date:ds,total:rows.reduce((s,r)=>s+r.qty*r.price,0)});
    }
    return result;
  }
  const currTotal=getTotal(from,to);
  const prevTotal=getTotal(pFromStr,pToStr);
  const diff=prevTotal>0?Math.round((currTotal-prevTotal)/prevTotal*100):null;
  res.json({
    curr:{total:currTotal,from,to},
    prev:{total:prevTotal,from:pFromStr,to:pToStr},
    diff,
    curr_daily:getDailyTotals(from,to,days),
    prev_daily:getDailyTotals(pFromStr,pToStr,days)
  });
});

module.exports = router;
