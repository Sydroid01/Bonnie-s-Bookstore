// Bonnie's Bookstore - shared frontend logic
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => '$' + Number(n).toFixed(2);

// ----- session -----
const store = {
  get clientId() { let id = localStorage.getItem('clientId'); if (!id) { id = crypto.randomUUID(); localStorage.setItem('clientId', id); } return id; },
  get user() { try { return JSON.parse(localStorage.getItem('user')); } catch { return null; } },
  set user(u) { u ? localStorage.setItem('user', JSON.stringify(u)) : localStorage.removeItem('user'); }
};
async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', 'X-Client-Id': store.clientId };
  if (store.user) headers.Authorization = 'Bearer ' + store.user.token;
  const res = await fetch('/api' + path, { ...opts, headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}
function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.append(t); setTimeout(() => t.remove(), 2400);
}

// ----- shared UI -----
const cover = (b, cls = '') => `<div class="cover ${cls}" style="--c:${b.color};--i:${b.ink}"><div><b>${esc(b.title)}</b><small>${esc(b.author)}</small></div></div>`;

function renderHeader() {
  const page = document.body.dataset.page, host = $('#site-header');
  const link = (href, label, key) => `<a href="${href}" ${page === key ? 'aria-current="page"' : ''}>${label}</a>`;
  const user = store.user;
  host.className = 'site-header' + (host.dataset.overlay ? ' overlay' : '');
  host.innerHTML = `<div class="wrap">
    <a class="brand" href="/">Bonnie’s Bookstore</a>
    <nav class="nav" aria-label="Main">
      ${link('/', 'Home', 'home')}${link('/bookshop.html', 'Bookshop', 'bookshop')}${link('/books.html', 'Books', 'books')}${link('/about.html', 'About', 'about')}${user?.role === 'admin' ? link('/admin.html', 'Admin', 'admin') : ''}
      <button class="link" id="open-cart">Cart<span class="badge" id="cart-n"></span></button>
      <button class="link" id="open-wish">Wishlist<span class="badge" id="wish-n"></span></button>
      ${user ? `<button class="link" id="open-acct">Account</button><button class="btn sm ${host.dataset.overlay ? 'outline' : ''}" id="logout">Log out</button>`
             : `<button class="btn sm ${host.dataset.overlay ? 'outline' : ''}" id="open-auth">Login/Register</button>`}
    </nav></div>`;
  $('#open-cart').onclick = openCart;
  $('#open-wish').onclick = () => openCart('wish');
  $('#open-auth')?.addEventListener('click', openAuth);
  $('#open-acct')?.addEventListener('click', openAccount);
  $('#logout')?.addEventListener('click', async () => { try { await api('/logout', { method: 'POST' }); } catch {} store.user = null; location.reload(); });
  refreshCounts();
}
async function refreshCounts() {
  try {
    const c = await api('/counts');
    $('#cart-n').textContent = c.cart || ''; $('#wish-n').textContent = c.wishlist || '';
  } catch {}
}

function dialog(html) {
  let d = $('#dlg'); if (!d) { d = document.createElement('dialog'); d.id = 'dlg'; document.body.append(d); }
  d.innerHTML = `<div class="dlg"><button class="close" aria-label="Close" onclick="this.closest('dialog').close()">×</button>${html}</div>`;
  d.onclick = e => { if (e.target === d) d.close(); };
  if (!d.open) d.showModal();
  return d;
}

async function openCart(tab) {
  const d = dialog(`<h2>Your basket</h2><div class="tabs" role="tablist">
    <button role="tab" id="t-cart" aria-selected="true">Cart</button><button role="tab" id="t-wish" aria-selected="false">Wishlist</button></div><div id="panel"></div>`);
  const show = async which => {
    $('#t-cart', d).setAttribute('aria-selected', which === 'cart'); $('#t-wish', d).setAttribute('aria-selected', which === 'wish');
    const panel = $('#panel', d);
    if (which === 'cart') {
      const { items, total } = await api('/cart');
      panel.innerHTML = !items.length ? '<p class="empty">Your cart is empty. Browse the books and add one.</p>' :
        items.map(i => `<div class="line"><div>${esc(i.title)}<small>${esc(i.author)} · ${money(i.price)} each</small></div><div class="qty"><button data-q="${i.id}" data-d="-1" aria-label="Decrease quantity">−</button><span>${i.qty}</span><button data-q="${i.id}" data-d="1" aria-label="Increase quantity">+</button></div><button data-rm="${i.id}">Remove</button></div>`).join('') +
        `<div class="total"><span>Total</span><span>${money(total)}</span></div><button class="btn block" id="checkout">Place order</button><p class="status" id="co-status"></p>`;
      panel.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { await api('/cart/' + b.dataset.rm, { method: 'DELETE' }); show('cart'); refreshCounts(); });
      panel.querySelectorAll('[data-q]').forEach(b => b.onclick = async () => {
        const it = items.find(x => x.id === b.dataset.q);
        try { await api('/cart/' + it.id, { method: 'PATCH', body: { qty: it.qty + Number(b.dataset.d) } }); } catch (e) { toast(e.message); }
        show('cart'); refreshCounts();
      });
      $('#checkout', d)?.addEventListener('click', async () => {
        try { const r = await api('/checkout', { method: 'POST' }); panel.innerHTML = `<p>Order <b>#${esc(r.orderId)}</b> placed. Thank you!</p>`; refreshCounts(); }
        catch (e) { $('#co-status', d).textContent = e.message; }
      });
    } else {
      const { items } = await api('/wishlist');
      panel.innerHTML = !items.length ? '<p class="empty">Nothing saved yet. Tap “Add to wishlist” on any book.</p>' :
        items.map(i => `<div class="line"><div><a href="/books.html?id=${i.id}">${esc(i.title)}</a><small>${esc(i.author)} · ${money(i.price)}</small></div><button data-rm="${i.id}">Remove</button></div>`).join('');
      panel.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { await api('/wishlist', { method: 'POST', body: { id: b.dataset.rm } }); show('wish'); refreshCounts(); });
    }
  };
  $('#t-cart', d).onclick = () => show('cart'); $('#t-wish', d).onclick = () => show('wish');
  show(tab === 'wish' ? 'wish' : 'cart');
}

function openAuth() {
  let mode = 'login';
  const d = dialog('');
  const draw = () => {
    d.querySelector('.dlg').innerHTML = `<button class="close" aria-label="Close" onclick="this.closest('dialog').close()">×</button>
      <h2>${mode === 'login' ? 'Log in' : 'Create your account'}</h2>
      <form id="auth-form" novalidate>
        ${mode === 'register' ? '<div class="field"><label for="a-name">Name</label><input id="a-name" autocomplete="name"></div>' : ''}
        <div class="field"><label for="a-email">Email</label><input id="a-email" type="email" autocomplete="email" required></div>
        <div class="field"><label for="a-pw">Password</label><input id="a-pw" type="password" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required></div>
        <button class="btn block" type="submit">${mode === 'login' ? 'Log in' : 'Create account'}</button>
        <p class="status err" id="a-status" role="alert"></p>
      </form>
      <p style="font-size:14px">${mode === 'login' ? 'New here?' : 'Already have an account?'}
        <button class="link" id="swap" style="background:none;border:0;text-decoration:underline;cursor:pointer;font:inherit">${mode === 'login' ? 'Create an account' : 'Log in'}</button></p>`;
    $('#swap', d).onclick = () => { mode = mode === 'login' ? 'register' : 'login'; draw(); };
    $('#auth-form', d).onsubmit = async e => {
      e.preventDefault();
      try {
        const body = { email: $('#a-email', d).value.trim(), password: $('#a-pw', d).value };
        if (mode === 'register') body.name = $('#a-name', d).value.trim();
        store.user = await api('/' + mode, { method: 'POST', body });
        location.reload();
      } catch (err) { $('#a-status', d).textContent = err.message; }
    };
  };
  draw();
}

async function addToCart(id) { await api('/cart', { method: 'POST', body: { id } }); toast('Added to cart'); refreshCounts(); }
async function toggleWish(id) { const r = await api('/wishlist', { method: 'POST', body: { id } }); toast(r.saved ? 'Saved to wishlist' : 'Removed from wishlist'); refreshCounts(); return r.saved; }

// Two-step delete button: first click arms it, second click confirms (no browser confirm() needed).
function armed(btn, fn, label = 'Click again to confirm') {
  const text = btn.textContent;
  btn.onclick = () => {
    if (btn.dataset.armed) return fn();
    btn.dataset.armed = 1; btn.textContent = label;
    setTimeout(() => { delete btn.dataset.armed; btn.textContent = text; }, 3000);
  };
}
const statusBadge = s => `<span class="pill ${esc(s)}">${esc(s)}</span>`;

async function openAccount() {
  const d = dialog(`<h2>Your account</h2><div class="tabs" role="tablist">
    <button role="tab" id="t-prof" aria-selected="true">Profile</button><button role="tab" id="t-ord" aria-selected="false">Orders</button></div><div id="panel"></div>`);
  const show = async which => {
    $('#t-prof', d).setAttribute('aria-selected', which === 'prof'); $('#t-ord', d).setAttribute('aria-selected', which === 'ord');
    const panel = $('#panel', d);
    if (which === 'prof') {
      let me; try { me = await api('/me'); } catch { store.user = null; return location.reload(); }
      panel.innerHTML = `<form id="prof" novalidate>
        <div class="field"><label>Email</label><input value="${esc(me.email)}" disabled></div>
        <div class="field"><label for="p-name">Name</label><input id="p-name" value="${esc(me.name)}"></div>
        <div class="two"><div class="field"><label for="p-cur">Current password</label><input id="p-cur" type="password" autocomplete="current-password"></div>
        <div class="field"><label for="p-new">New password</label><input id="p-new" type="password" autocomplete="new-password"></div></div>
        <button class="btn block" type="submit">Save changes</button><p class="status" id="p-status" role="status"></p></form>
        ${me.role === 'admin' ? '' : `<hr style="border:0;border-top:1px solid var(--line);margin:18px 0"><p class="empty">Delete account (enter your password above in “Current password”).</p><button class="btn secondary block" id="del-acct" type="button">Delete my account</button>`}`;
      $('#prof', d).onsubmit = async e => {
        e.preventDefault(); const st = $('#p-status', d); st.className = 'status';
        try {
          const body = { name: $('#p-name', d).value };
          if ($('#p-new', d).value) { body.newPassword = $('#p-new', d).value; body.currentPassword = $('#p-cur', d).value; }
          const u = await api('/me', { method: 'PUT', body });
          store.user = { ...store.user, name: u.name }; st.textContent = 'Saved.'; $('#p-cur', d).value = $('#p-new', d).value = '';
        } catch (err) { st.className = 'status err'; st.textContent = err.message; }
      };
      const del = $('#del-acct', d);
      if (del) armed(del, async () => {
        try { await api('/me', { method: 'DELETE', body: { password: $('#p-cur', d).value } }); store.user = null; location.reload(); }
        catch (err) { const st = $('#p-status', d); st.className = 'status err'; st.textContent = err.message; }
      }, 'Click again to permanently delete');
    } else {
      const orders = await api('/orders');
      panel.innerHTML = !orders.length ? '<p class="empty">No orders yet.</p>' : orders.map(o => `<div class="line" style="align-items:flex-start"><div>
        #${esc(o.id)} · ${new Date(o.at).toLocaleDateString()} ${statusBadge(o.status)}
        <small>${o.items.map(i => `${esc(i.title)} × ${i.qty}`).join(', ')} — ${money(o.total)}</small></div>
        ${o.status === 'placed' ? `<button data-cancel="${o.id}">Cancel</button>` : ''}</div>`).join('');
      panel.querySelectorAll('[data-cancel]').forEach(b => b.onclick = async () => {
        try { await api('/orders/' + b.dataset.cancel, { method: 'DELETE' }); } catch (e) { toast(e.message); }
        show('ord');
      });
    }
  };
  $('#t-prof', d).onclick = () => show('prof'); $('#t-ord', d).onclick = () => show('ord');
  show('prof');
}

// ----- page logic -----
const pages = {
  async bookshop() {
    const all = await api('/books');
    const pick = id => all.find(b => b.id === id);
    const tile = (b, cls) => `<a class="book-link ${cls || ''}" href="/books.html?id=${b.id}">${cover(b, cls === 'big' ? 'big' : 'wide')}<div class="meta">${esc(b.title)}<div class="price">${money(b.price)}</div></div></a>`;
    $('#feat').innerHTML = [tile(pick('little-women'), 'big'), tile(pick('crime-and-punishment')), tile(pick('wuthering-heights'))].join('');
  },

  async books() {
    const all = await api('/books');
    const params = new URLSearchParams(location.search);
    const state = { id: params.get('id') || '1984', cat: 'all' };
    const draw = () => {
      const b = all.find(x => x.id === state.id) || all[0];
      document.title = `${b.title} – Bonnie’s Bookstore`;
      $('#product').innerHTML = `<div class="stage">${cover(b)}</div>
        <div><h1>${esc(b.title)}</h1><div class="by">by ${esc(b.author)}</div><div class="price">${money(b.price)}</div>
        <p class="desc">${esc(b.description)}</p>
        <div class="row"><button class="btn" id="add">Add to cart</button><button class="btn secondary" id="wish">Add to wishlist</button></div>
        <p class="fine">Standard paperback. Ships within 2 business days.</p></div>`;
      $('#add').onclick = () => addToCart(b.id).catch(e => toast(e.message));
      $('#wish').onclick = async () => { const s = await toggleWish(b.id); $('#wish').textContent = s ? 'Saved to wishlist' : 'Add to wishlist'; };
      const rel = all.filter(x => x.id !== b.id && (state.cat === 'all' || x.category === state.cat));
      $('#related').innerHTML = rel.length ? rel.map(x => `<a class="book-link" href="?id=${x.id}" data-id="${x.id}">${cover(x, 'wide')}
        <h3>${esc(x.title)}</h3><p>${esc(x.author)}</p><span class="price">${money(x.price)}</span></a>`).join('') : '<p class="empty">No other books in this category yet.</p>';
      $('#related').querySelectorAll('[data-id]').forEach(a => a.onclick = e => {
        e.preventDefault(); state.id = a.dataset.id; history.pushState({}, '', '?id=' + state.id); draw(); scrollTo({ top: 0 });
      });
    };
    document.querySelectorAll('.chip').forEach(c => c.onclick = () => {
      state.cat = c.dataset.cat; document.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', x === c)); draw();
    });
    addEventListener('popstate', () => { state.id = new URLSearchParams(location.search).get('id') || '1984'; draw(); });
    draw();
  },


  async admin() {
    const root = $('#admin-root');
    if (store.user?.role !== 'admin') {
      root.innerHTML = '<h1>Admin</h1><p class="sub">Please log in with an admin account to manage the shop.</p><button class="btn" id="admin-login">Login</button>';
      $('#admin-login').onclick = openAuth; return;
    }
    let tab = 'books';
    const tabs = () => `<div class="tabs" role="tablist">${['books', 'messages', 'orders'].map(t =>
      `<button role="tab" data-tab="${t}" aria-selected="${t === tab}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>`;
    const draw = async () => {
      root.innerHTML = '<h1>Admin</h1>' + tabs() + '<div id="adm"></div>';
      root.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; draw(); });
      await ({ books: adminBooks, messages: adminMessages, orders: adminOrders })[tab]($('#adm'));
    };
    draw();
  },

  about() {
    const form = $('#contact'), status = $('#c-status');
    form.onsubmit = async e => {
      e.preventDefault(); status.className = 'status'; status.textContent = 'Sending…';
      try {
        await api('/contact', { method: 'POST', body: { firstName: $('#fn').value.trim(), lastName: $('#ln').value.trim(), email: $('#em').value.trim(), message: $('#msg').value.trim() } });
        form.reset(); status.textContent = 'Thanks! Your message is on its way to Bonnie.';
      } catch (err) { status.className = 'status err'; status.textContent = err.message; }
    };
  }
};

// ----- admin panels -----
async function adminBooks(el, editing = null) {
  const list = await api('/books'), b = editing || { title: '', author: '', price: '10.99', category: 'fiction', color: '#444444', ink: '#ffffff', description: '' };
  el.innerHTML = `<div class="admin-cols"><div class="table-wrap"><table><thead><tr><th>Title</th><th>Category</th><th>Price</th><th></th></tr></thead><tbody>
    ${list.map(x => `<tr><td><b>${esc(x.title)}</b><br><small>${esc(x.author)}</small></td><td>${esc(x.category)}</td><td>${money(x.price)}</td>
      <td class="acts"><button class="btn sm secondary" data-edit="${x.id}">Edit</button> <button class="btn sm secondary" data-del="${x.id}">Delete</button></td></tr>`).join('')}
    </tbody></table></div>
    <form id="book-form" class="panel" novalidate><h2>${editing ? 'Edit book' : 'Add a book'}</h2>
      <div class="field"><label for="b-title">Title</label><input id="b-title" value="${esc(b.title)}" required></div>
      <div class="field"><label for="b-author">Author</label><input id="b-author" value="${esc(b.author)}" required></div>
      <div class="two"><div class="field"><label for="b-price">Price ($)</label><input id="b-price" type="number" step="0.01" min="0.01" value="${esc(b.price)}"></div>
      <div class="field"><label for="b-cat">Category</label><select id="b-cat">${['fiction', 'non-fiction', 'other'].map(c => `<option ${c === b.category ? 'selected' : ''}>${c}</option>`).join('')}</select></div></div>
      <div class="two"><div class="field"><label for="b-color">Cover colour</label><input id="b-color" type="color" value="${esc(b.color)}"></div>
      <div class="field"><label for="b-ink">Text colour</label><input id="b-ink" type="color" value="${esc(b.ink)}"></div></div>
      <div class="field"><label for="b-desc">Description</label><textarea id="b-desc">${esc(b.description)}</textarea></div>
      <button class="btn block" type="submit">${editing ? 'Save changes' : 'Add book'}</button>
      ${editing ? '<button class="btn secondary block" type="button" id="cancel-edit" style="margin-top:8px">Cancel</button>' : ''}
      <p class="status" id="b-status" role="status"></p></form></div>`;
  el.querySelectorAll('[data-edit]').forEach(x => x.onclick = () => { adminBooks(el, list.find(y => y.id === x.dataset.edit)); scrollTo({ top: 0 }); });
  el.querySelectorAll('[data-del]').forEach(x => armed(x, async () => { await api('/books/' + x.dataset.del, { method: 'DELETE' }); toast('Book deleted'); adminBooks(el); }, 'Confirm?'));
  $('#cancel-edit', el)?.addEventListener('click', () => adminBooks(el));
  $('#book-form', el).onsubmit = async e => {
    e.preventDefault(); const st = $('#b-status', el);
    const body = { title: $('#b-title', el).value, author: $('#b-author', el).value, price: $('#b-price', el).value,
      category: $('#b-cat', el).value, color: $('#b-color', el).value, ink: $('#b-ink', el).value, description: $('#b-desc', el).value };
    try {
      await (editing ? api('/books/' + editing.id, { method: 'PUT', body }) : api('/books', { method: 'POST', body }));
      toast(editing ? 'Book updated' : 'Book added'); adminBooks(el);
    } catch (err) { st.className = 'status err'; st.textContent = err.message; }
  };
}
async function adminMessages(el) {
  const msgs = await api('/messages');
  el.innerHTML = !msgs.length ? '<p class="empty">No messages yet.</p>' : msgs.map(m => `<article class="panel msg ${m.read ? '' : 'unread'}">
    <div class="line" style="border:0;padding:0"><div><b>${esc(m.firstName)} ${esc(m.lastName)}</b> · <a href="mailto:${esc(m.email)}">${esc(m.email)}</a>
      <small>${new Date(m.at).toLocaleString()}</small></div><div class="acts">
      <button class="btn sm secondary" data-read="${m.id}" data-v="${!m.read}">Mark ${m.read ? 'unread' : 'read'}</button>
      <button class="btn sm secondary" data-del="${m.id}">Delete</button></div></div><p>${esc(m.message)}</p></article>`).join('');
  el.querySelectorAll('[data-read]').forEach(b => b.onclick = async () => { await api('/messages/' + b.dataset.read, { method: 'PATCH', body: { read: b.dataset.v === 'true' } }); adminMessages(el); });
  el.querySelectorAll('[data-del]').forEach(b => armed(b, async () => { await api('/messages/' + b.dataset.del, { method: 'DELETE' }); adminMessages(el); }, 'Confirm?'));
}
async function adminOrders(el) {
  const orders = await api('/orders?all=1');
  el.innerHTML = !orders.length ? '<p class="empty">No orders yet.</p>' : `<div class="table-wrap"><table><thead><tr><th>Order</th><th>Items</th><th>Total</th><th>Status</th><th></th></tr></thead><tbody>
    ${orders.map(o => `<tr><td>#${esc(o.id)}<br><small>${new Date(o.at).toLocaleDateString()}<br>${esc(o.email || 'guest')}</small></td>
      <td>${o.items.map(i => `${esc(i.title)} × ${i.qty}`).join('<br>')}</td><td>${money(o.total)}</td>
      <td><select data-st="${o.id}" aria-label="Order status">${['placed', 'shipped', 'delivered', 'cancelled'].map(s => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
      <td class="acts"><button class="btn sm secondary" data-del="${o.id}">Delete</button></td></tr>`).join('')}</tbody></table></div>`;
  el.querySelectorAll('[data-st]').forEach(s => s.onchange = async () => { await api('/orders/' + s.dataset.st, { method: 'PATCH', body: { status: s.value } }); toast('Status updated'); });
  el.querySelectorAll('[data-del]').forEach(b => armed(b, async () => { await api('/orders/' + b.dataset.del, { method: 'DELETE' }); adminOrders(el); }, 'Confirm?'));
}

renderHeader();
pages[document.body.dataset.page]?.();
