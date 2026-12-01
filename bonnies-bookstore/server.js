// Bonnie's Bookstore backend (Node + MongoDB).
//   npm install && npm start   ->  http://localhost:3000
// Env: MONGODB_URI (default mongodb://127.0.0.1:27017), DB_NAME (default bonnies_bookstore), PORT,
//      ADMIN_EMAIL / ADMIN_PASSWORD (default admin@bonnies.local / bonnie123 - change them!)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { connect, col, URI, DB_NAME, ABOUT_DEFAULT } = require('./db');

const PORT = process.env.PORT || 3000;
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'admin@bonnies.local').toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'bonnie123';
const PUBLIC = path.join(__dirname, 'public');
const MIME = { '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'text/javascript', '.json':'application/json',
  '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.svg':'image/svg+xml', '.ico':'image/x-icon' };
const CATS = ['fiction', 'non-fiction', 'other'];
const STATUSES = ['placed', 'shipped', 'delivered', 'cancelled'];
const NOID = { projection: { _id: 0, createdAt: 0 } };   // never leak Mongo's _id through the API

// ---------- helpers ----------
const send = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
const readBody = req => new Promise((resolve, reject) => {
  let raw = '';
  req.on('data', c => { raw += c; if (raw.length > 1e5) { reject(new Error('too large')); req.destroy(); } });
  req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(new Error('bad json')); } });
});
const hash = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const passwordFields = pw => { const salt = crypto.randomBytes(16).toString('hex'); return { salt, hash: hash(pw, salt) }; };
const validEmail = e => typeof e === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const restock = order => Promise.all(order.items.map(i => col('books').updateOne({ id: i.id }, { $inc: { stock: i.qty } })));
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'book';
const rid = () => crypto.randomBytes(4).toString('hex');
const publicUser = (u, email) => ({ name: u.name, email: email || u.email, role: u.role || 'customer' });

async function newSession(email) {
  const token = crypto.randomBytes(24).toString('hex');
  await col('sessions').insertOne({ token, email, createdAt: new Date() });
  return token;
}
async function seedAdmin() {
  if (!await col('users').findOne({ email: ADMIN_EMAIL })) {
    await col('users').insertOne({ email: ADMIN_EMAIL, name: 'Bonnie', role: 'admin', ...passwordFields(ADMIN_PASSWORD), createdAt: new Date() });
    console.log(`Created admin account ${ADMIN_EMAIL} (password: ${ADMIN_PASSWORD}) - change it with ADMIN_PASSWORD.`);
  }
}

// Who is calling? A logged-in user, or an anonymous guest identified by X-Client-Id.
async function session(req) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return null;
  const s = await col('sessions').findOne({ token });
  const user = s && await col('users').findOne({ email: s.email });
  return user ? { email: s.email, user, token } : null;
}
const ownerOf = (req, sess) => sess ? 'user:' + sess.email
  : 'guest:' + String(req.headers['x-client-id'] || 'anon').replace(/[^\w-]/g, '').slice(0, 64);

const getItems = async (coll, owner) => (await col(coll).findOne({ owner }))?.items || [];
const setItems = (coll, owner, items) => col(coll).updateOne({ owner }, { $set: { items } }, { upsert: true });
const allBooks = () => col('books').find({}, NOID).sort({ _id: 1 }).toArray();
async function expand(ids) {
  const found = await col('books').find({ id: { $in: ids } }, NOID).toArray();
  return ids.map(id => found.find(b => b.id === id)).filter(Boolean);
}

// Validate a full book record. Returns { book } or { error }.
function cleanBook(b) {
  const title = String(b.title || '').trim(), author = String(b.author || '').trim();
  const price = Number(b.price), hex = /^#[0-9a-f]{6}$/i;
  if (!title || title.length > 120) return { error: 'Title is required (max 120 characters).' };
  if (!author || author.length > 120) return { error: 'Author is required (max 120 characters).' };
  if (!Number.isFinite(price) || price <= 0 || price > 10000) return { error: 'Price must be a positive number.' };
  if (!CATS.includes(b.category)) return { error: 'Category must be fiction, non-fiction or other.' };
  const stock = b.stock === undefined || b.stock === '' ? 0 : Number(b.stock);
  if (!Number.isInteger(stock) || stock < 0 || stock > 100000) return { error: 'Stock must be a whole number of 0 or more.' };
  return { book: { title, author, price: +price.toFixed(2), category: b.category, stock,
    color: hex.test(b.color) ? b.color : '#444444', ink: hex.test(b.ink) ? b.ink : '#ffffff',
    description: String(b.description || '').trim().slice(0, 1000) } };
}

// ---------- API ----------
async function api(req, res, url) {
  const route = req.method + ' ' + url.pathname;
  const sess = await session(req), who = ownerOf(req, sess), isAdmin = sess?.user.role === 'admin';
  const adminOnly = () => { if (!isAdmin) { send(res, sess ? 403 : 401, { error: 'Admin access required.' }); return true; } };
  const needLogin = () => {   // cart, wishlist and checkout are for logged-in customers only
    if (!sess) { send(res, 401, { error: 'Please log in or create an account to use the cart and wishlist.' }); return true; }
    if (isAdmin) { send(res, 403, { error: 'Admin accounts manage the shop and cannot use the cart or wishlist.' }); return true; }
  };
  let m;

  // ----- books: Create / Read / Update / Delete -----
  if (route === 'GET /api/books') {
    let list = await allBooks();
    const cat = url.searchParams.get('category'), q = (url.searchParams.get('q') || '').toLowerCase();
    if (cat) list = list.filter(b => b.category === cat);
    if (q) list = list.filter(b => (b.title + ' ' + b.author).toLowerCase().includes(q));
    return send(res, 200, list);
  }
  if (route === 'POST /api/books') {
    if (adminOnly()) return;
    const { book, error } = cleanBook(await readBody(req));
    if (error) return send(res, 400, { error });
    let id = slug(book.title), n = 2;
    while (await col('books').findOne({ id })) id = slug(book.title) + '-' + n++;
    await col('books').insertOne({ id, ...book, createdAt: new Date() });
    return send(res, 201, { id, ...book });
  }
  m = url.pathname.match(/^\/api\/books\/([\w-]+)$/);
  if (m) {
    const current = await col('books').findOne({ id: m[1] }, NOID);
    if (req.method === 'GET') return current ? send(res, 200, current) : send(res, 404, { error: 'Book not found.' });
    if (req.method === 'PUT') {
      if (adminOnly()) return;
      if (!current) return send(res, 404, { error: 'Book not found.' });
      const { book, error } = cleanBook({ ...current, ...(await readBody(req)) });
      if (error) return send(res, 400, { error });
      await col('books').updateOne({ id: m[1] }, { $set: book });
      return send(res, 200, { id: m[1], ...book });
    }
    if (req.method === 'DELETE') {
      if (adminOnly()) return;
      if (!current) return send(res, 404, { error: 'Book not found.' });
      await col('books').deleteOne({ id: m[1] });
      return send(res, 200, { ok: true });
    }
  }

  // ----- About page content: Read (public), Update (admin) -----
  if (route === 'GET /api/about') {
    const d = (await col('pages').findOne({ key: 'about' })) || ABOUT_DEFAULT;
    return send(res, 200, { title: d.title, subtitle: d.subtitle, body: d.body, image: d.image });
  }
  if (route === 'PUT /api/about') {
    if (adminOnly()) return;
    const b = await readBody(req);
    const title = String(b.title || '').trim(), subtitle = String(b.subtitle || '').trim(), body = String(b.body || '').trim(), image = String(b.image || '').trim();
    if (!title || title.length > 120) return send(res, 400, { error: 'Heading is required (max 120 characters).' });
    if (subtitle.length > 200) return send(res, 400, { error: 'Subheading is too long (max 200 characters).' });
    if (body.length > 5000) return send(res, 400, { error: 'Text is too long (max 5000 characters).' });
    if ((image && !/^(\/images\/[\w.\/-]+|https?:\/\/[^\s"'()\\]+)$/.test(image)) || image.length > 300)
      return send(res, 400, { error: 'Photo must be a path like /images/bonnie.jpg or an https:// link.' });
    await col('pages').updateOne({ key: 'about' }, { $set: { title, subtitle, body, image, updatedAt: new Date() } }, { upsert: true });
    return send(res, 200, { title, subtitle, body, image });
  }

  // ----- contact messages: Create (public), Read / Update / Delete (admin) -----
  if (route === 'POST /api/contact') {
    const { firstName, lastName, email, message } = await readBody(req);
    if (!firstName || !validEmail(email) || !message || message.trim().length < 3)
      return send(res, 400, { error: 'Please add your first name, a valid email and a message.' });
    await col('messages').insertOne({ id: rid(), firstName: String(firstName).slice(0, 80), lastName: String(lastName || '').slice(0, 80),
      email, message: String(message).slice(0, 2000), read: false, at: new Date().toISOString() });
    return send(res, 201, { ok: true });
  }
  if (route === 'GET /api/messages') { if (adminOnly()) return; return send(res, 200, await col('messages').find({}, NOID).sort({ at: -1 }).toArray()); }
  m = url.pathname.match(/^\/api\/messages\/(\w+)$/);
  if (m && (req.method === 'PATCH' || req.method === 'DELETE')) {
    if (adminOnly()) return;
    const r = req.method === 'PATCH'
      ? await col('messages').updateOne({ id: m[1] }, { $set: { read: !!(await readBody(req)).read } })
      : await col('messages').deleteOne({ id: m[1] });
    return (r.matchedCount ?? r.deletedCount) ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Message not found.' });
  }

  // ----- accounts: Create (register), Read (login / me), Update (profile), Delete (account) -----
  if (route === 'POST /api/register') {
    const { name, email, password } = await readBody(req);
    if (!validEmail(email) || typeof password !== 'string' || password.length < 6)
      return send(res, 400, { error: 'Use a valid email and a password of at least 6 characters.' });
    const key = email.toLowerCase(), user = { email: key, name: String(name || '').slice(0, 80), role: 'customer', ...passwordFields(password), createdAt: new Date() };
    try { await col('users').insertOne(user); }
    catch (e) { if (e.code === 11000) return send(res, 409, { error: 'That email is already registered. Try logging in.' }); throw e; }
    return send(res, 201, { token: await newSession(key), ...publicUser(user) });
  }
  if (route === 'POST /api/login') {
    const { email, password } = await readBody(req);
    const key = String(email || '').toLowerCase(), u = await col('users').findOne({ email: key });
    if (!u || hash(String(password || ''), u.salt) !== u.hash) return send(res, 401, { error: 'Email or password is incorrect.' });
    return send(res, 200, { token: await newSession(key), ...publicUser(u) });
  }
  if (route === 'POST /api/logout') { await col('sessions').deleteOne({ token: (req.headers.authorization || '').replace('Bearer ', '') }); return send(res, 200, { ok: true }); }
  if (route === 'GET /api/me') return sess ? send(res, 200, publicUser(sess.user)) : send(res, 401, { error: 'Please log in.' });
  if (route === 'PUT /api/me') {
    if (!sess) return send(res, 401, { error: 'Please log in.' });
    const { name, currentPassword, newPassword } = await readBody(req);
    const set = {};
    if (typeof name === 'string') set.name = name.trim().slice(0, 80);
    if (newPassword) {
      if (newPassword.length < 6) return send(res, 400, { error: 'New password must be at least 6 characters.' });
      if (hash(String(currentPassword || ''), sess.user.salt) !== sess.user.hash) return send(res, 400, { error: 'Current password is incorrect.' });
      Object.assign(set, passwordFields(newPassword));
    }
    if (Object.keys(set).length) await col('users').updateOne({ email: sess.email }, { $set: set });
    return send(res, 200, publicUser({ ...sess.user, ...set }));
  }
  if (route === 'DELETE /api/me') {
    if (!sess) return send(res, 401, { error: 'Please log in.' });
    if (sess.user.role === 'admin') return send(res, 400, { error: 'The admin account cannot be deleted here.' });
    const { password } = await readBody(req);
    if (hash(String(password || ''), sess.user.salt) !== sess.user.hash) return send(res, 400, { error: 'Password is incorrect.' });
    await col('users').deleteOne({ email: sess.email });
    await col('carts').deleteOne({ owner: who }); await col('wishlists').deleteOne({ owner: who });
    await col('sessions').deleteMany({ email: sess.email });
    return send(res, 200, { ok: true });
  }

  // ----- cart: Create (add), Read, Update (quantity), Delete (remove) -----
  if (route === 'GET /api/cart') {
    if (!sess) return send(res, 200, { items: [], total: 0 });
    const lines = await getItems('carts', who), found = await expand(lines.map(l => l.id));
    const items = lines.map(l => ({ ...found.find(b => b.id === l.id), qty: l.qty })).filter(i => i.id);
    return send(res, 200, { items, total: +items.reduce((s, i) => s + i.price * i.qty, 0).toFixed(2) });
  }
  if (route === 'POST /api/cart') {
    if (needLogin()) return;
    const body = await readBody(req), id = body.id, add = body.qty === undefined ? 1 : Number(body.qty);
    if (!Number.isInteger(add) || add < 1 || add > 99) return send(res, 400, { error: 'Quantity must be a whole number between 1 and 99.' });
    const book = await col('books').findOne({ id }, NOID);
    if (!book) return send(res, 404, { error: 'Book not found.' });
    const list = await getItems('carts', who), line = list.find(i => i.id === id), have = line?.qty || 0;
    if (book.stock < 1) return send(res, 409, { error: `“${book.title}” is out of stock.` });
    if (have + add > book.stock)
      return send(res, 409, { error: have ? `Only ${book.stock} in stock, and you already have ${have} in your cart.` : `Only ${book.stock} in stock.` });
    line ? line.qty += add : list.push({ id, qty: add });
    await setItems('carts', who, list);
    return send(res, 200, { count: list.reduce((s, i) => s + i.qty, 0), added: add, inCart: have + add, stock: book.stock });
  }
  m = url.pathname.match(/^\/api\/cart\/([\w-]+)$/);
  if (m && needLogin()) return;
  if (m && req.method === 'PATCH') {
    const qty = Math.floor(Number((await readBody(req)).qty));
    if (!Number.isFinite(qty) || qty < 0 || qty > 99) return send(res, 400, { error: 'Quantity must be between 0 and 99.' });
    const book = await col('books').findOne({ id: m[1] }, NOID);
    if (qty > (book?.stock ?? 0)) return send(res, 409, { error: `Only ${book?.stock ?? 0} in stock.` });
    let list = await getItems('carts', who);
    if (!list.some(i => i.id === m[1])) return send(res, 404, { error: 'That book is not in your cart.' });
    list = qty === 0 ? list.filter(i => i.id !== m[1]) : list.map(i => i.id === m[1] ? { ...i, qty } : i);
    await setItems('carts', who, list);
    return send(res, 200, { ok: true });
  }
  if (m && req.method === 'DELETE') { await setItems('carts', who, (await getItems('carts', who)).filter(i => i.id !== m[1])); return send(res, 200, { ok: true }); }

  // ----- orders: Create (checkout), Read, Update status (admin), Delete / cancel -----
  if (route === 'POST /api/checkout') {
    if (needLogin()) return;
    const lines = await getItems('carts', who), found = await expand(lines.map(l => l.id));
    const items = lines.map(l => { const b = found.find(x => x.id === l.id); return b && { id: b.id, title: b.title, price: b.price, qty: l.qty }; }).filter(Boolean);
    if (!items.length) return send(res, 400, { error: 'Your cart is empty.' });
    const taken = [];   // take stock first; undo if any line can't be filled
    for (const it of items) {
      const r = await col('books').updateOne({ id: it.id, stock: { $gte: it.qty } }, { $inc: { stock: -it.qty } });
      if (!r.matchedCount) {
        for (const t of taken) await col('books').updateOne({ id: t.id }, { $inc: { stock: t.qty } });
        const left = (await col('books').findOne({ id: it.id }, NOID))?.stock ?? 0;
        return send(res, 409, { error: `Sorry, only ${left} of “${it.title}” left in stock. Please update your cart.` });
      }
      taken.push(it);
    }
    const order = { id: rid(), owner: who, email: sess?.email || null, items,
      total: +items.reduce((s, i) => s + i.price * i.qty, 0).toFixed(2), status: 'placed', at: new Date().toISOString() };
    await col('orders').insertOne(order);
    await setItems('carts', who, []);
    return send(res, 201, { orderId: order.id });
  }
  if (route === 'GET /api/orders') {
    const filter = isAdmin && url.searchParams.get('all') ? {} : { owner: who };
    return send(res, 200, await col('orders').find(filter, NOID).sort({ at: -1 }).toArray());
  }
  m = url.pathname.match(/^\/api\/orders\/(\w+)$/);
  if (m && (req.method === 'PATCH' || req.method === 'DELETE')) {
    const order = await col('orders').findOne({ id: m[1] });
    if (!order) return send(res, 404, { error: 'Order not found.' });
    if (req.method === 'PATCH') {
      if (adminOnly()) return;
      const { status } = await readBody(req);
      if (!STATUSES.includes(status)) return send(res, 400, { error: 'Unknown status.' });
      if (order.status === 'cancelled') return send(res, 400, { error: 'Cancelled orders cannot be reopened.' });
      await col('orders').updateOne({ id: m[1] }, { $set: { status } });
      if (status === 'cancelled') await restock(order);
    } else if (isAdmin) await col('orders').deleteOne({ id: m[1] });                     // admin: remove the record
    else if (order.owner !== who) return send(res, 403, { error: 'Not your order.' });
    else if (order.status !== 'placed') return send(res, 400, { error: 'Only orders that have not shipped can be cancelled.' });
    else { await col('orders').updateOne({ id: m[1] }, { $set: { status: 'cancelled' } }); await restock(order); } // customer: cancel, copies go back on the shelf
    return send(res, 200, { ok: true });
  }

  // ----- wishlist -----
  if (route === 'GET /api/wishlist') return send(res, 200, { items: sess ? await expand(await getItems('wishlists', who)) : [] });
  if (route === 'POST /api/wishlist') {  // toggles
    if (needLogin()) return;
    const { id } = await readBody(req);
    if (!await col('books').findOne({ id })) return send(res, 404, { error: 'Book not found.' });
    let list = await getItems('wishlists', who);
    const saved = !list.includes(id);
    list = saved ? [...list, id] : list.filter(x => x !== id);
    await setItems('wishlists', who, list);
    return send(res, 200, { saved });
  }
  if (route === 'GET /api/counts') {
    if (!sess) return send(res, 200, { cart: 0, wishlist: 0 });
    const [cart, wish] = [await getItems('carts', who), await getItems('wishlists', who)];
    return send(res, 200, { cart: cart.reduce((s, i) => s + i.qty, 0), wishlist: wish.length });
  }

  return send(res, 404, { error: 'Not found.' });
}

// ---------- static files ----------
function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Page not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(buf);
  });
}

(async () => {
  await connect();
  await seedAdmin();
  http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      // The Bookshop and Books pages now live on the one-scroll home page.
      if (url.pathname === '/bookshop.html') { res.writeHead(302, { Location: '/#bookshop' }); return res.end(); }
      if (url.pathname === '/books.html') { res.writeHead(302, { Location: '/' + url.search + '#books' }); return res.end(); }
      if (url.pathname.startsWith('/api/')) await api(req, res, url);
      else serveStatic(req, res, url);
    } catch (e) {
      console.error(e);
      if (!res.headersSent) send(res, 400, { error: 'Something went wrong with that request.' });
    }
  }).listen(PORT, () => console.log(`Bonnie's Bookstore running at http://localhost:${PORT}\nMongoDB: ${URI} / database "${DB_NAME}"`));
})();
