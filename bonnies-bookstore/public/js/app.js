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
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { status: res.status, retryAfter: data.retryAfter });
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
  const active = page === 'home' ? (window.__sec || 'home') : page;   // on the one-scroll page the section in view is the active tab
  const link = (href, label, key) => `<a href="${href}" data-key="${key}" ${active === key ? 'aria-current="page"' : ''}>${label}</a>`;
  const user = store.user;
  const admin = user?.role === 'admin', shopper = user && !admin;
  host.className = 'site-header';
  host.innerHTML = `<div class="wrap">
    <a class="brand" href="/#home">Bonnie’s Bookstore</a>
    <nav class="nav" aria-label="Main">
      <div class="nav-links" id="nav-links">${link('/#home', 'Home', 'home')}${link('/#bookshop', 'Bookshop', 'bookshop')}${link('/#books', 'Books', 'books')}${link('/about.html', 'About', 'about')}${admin ? link('/admin.html', 'Dashboard', 'admin') : ''}</div>
      ${admin ? '' : '<button class="link" id="open-cart">Cart<span class="badge" id="cart-n"></span></button>'}
      <div class="nav-account">${user ? `<div class="acct-menu"><button class="link" id="acct-btn" aria-haspopup="menu" aria-expanded="false">Account</button>
        <div class="menu" id="acct-list" role="menu" hidden>
          <button role="menuitem" id="m-prof">Profile</button>
          ${shopper ? '<button role="menuitem" id="m-orders">Orders<span class="badge" id="ord-n" title="Orders in progress"></span></button><button role="menuitem" id="m-wish">Wishlist<span class="badge" id="wish-n"></span></button>' : ''}
          <button role="menuitem" id="logout">Log out</button></div></div>`
        : '<button class="btn sm" id="open-auth">Account</button>'}</div>
      <button class="menu-toggle" id="nav-toggle" aria-label="Menu" aria-expanded="false" aria-controls="nav-links"><span></span></button>
    </nav></div>`;
  const tg = $('#nav-toggle');
  const closeNav = () => { host.classList.remove('nav-open'); tg?.setAttribute('aria-expanded', 'false'); };
  if (tg) {
    tg.onclick = () => { const open = host.classList.toggle('nav-open'); tg.setAttribute('aria-expanded', String(open)); };
    $('#nav-links').onclick = e => { if (e.target.closest('a')) closeNav(); };
    host.querySelectorAll('.nav-account button').forEach(b => b.addEventListener('click', () => { if (b.id !== 'acct-btn') closeNav(); }));
  }
  const oc = $('#open-cart');
  if (oc) oc.onclick = () => openCart();   // guests may look at the cart; it just shows as empty
  const btn = $('#acct-btn'), list = $('#acct-list');
  if (btn) {
    btn.onclick = () => { const open = list.hidden; list.hidden = !open; btn.setAttribute('aria-expanded', String(open)); };
    list.onclick = e => { if (e.target.closest('button')) { list.hidden = true; btn.setAttribute('aria-expanded', 'false'); } };
  }
  $('#m-prof')?.addEventListener('click', () => openAccount());
  $('#m-orders')?.addEventListener('click', () => openOrders());
  $('#m-wish')?.addEventListener('click', () => openWishlist());
  $('#open-auth')?.addEventListener('click', () => requireLogin('', 'Log in to your account, or register to create one.'));
  $('#logout')?.addEventListener('click', async () => { try { await api('/logout', { method: 'POST' }); } catch {} store.user = null; location.reload(); });
  refreshCounts();
}
async function refreshCounts() {
  try {
    if (!$('#cart-n')) return;   // admins have no cart
    const c = await api('/counts');
    const setN = (id, n) => { const el = $(id); if (el) el.textContent = n || ''; };
    setN('#cart-n', c.cart); setN('#wish-n', c.wishlist);
    if ($('#ord-n')) { const orders = await api('/orders'); setN('#ord-n', orders.filter(o => o.status === 'placed' || o.status === 'shipped').length); }
  } catch {}
}

// Popup shown to visitors who aren't logged in when they try to use the cart or wishlist.
function requireLogin(action, lead) {
  if (store.user?.role === 'admin') {
    const d = dialog(`<h2>Admin account</h2><p>Admin accounts manage the shop, so they can’t ${action}. Log in with a customer account to shop.</p><button class="btn block" id="ra-ok">OK</button>`);
    $('#ra-ok', d).onclick = () => d.close(); $('#ra-ok', d).focus();
    return false;
  }
  if (store.user) return true;
  const d = dialog(`<h2>${lead ? 'Log in or register' : 'Account required'}</h2><p>${lead || `You need an account to ${action}. Log in or create a free account to continue.`}</p>
    <div class="two"><button class="btn secondary block" id="rl-cancel">Not now</button><button class="btn block" id="rl-go">Login / Register</button></div>`);
  $('#rl-cancel', d).onclick = () => d.close();
  $('#rl-go', d).onclick = openAuth;
  $('#rl-go', d).focus();
  return false;
}
// If the server says our login has expired, forget it and show the same popup.
function sessionExpired(action) { store.user = null; renderHeader(); requireLogin(action); }

function dialog(html) {
  let d = $('#dlg'); if (!d) { d = document.createElement('dialog'); d.id = 'dlg'; document.body.append(d); }
  d.innerHTML = `<div class="dlg"><button class="close" aria-label="Close" onclick="this.closest('dialog').close()">×</button>${html}</div>`;
  d.style.width = '';
  d.onclick = e => { if (e.target === d) d.close(); };
  if (!d.open) d.showModal();
  return d;
}

async function openCart() {
  const d = dialog('<h2>Your cart</h2><div id="panel"></div>');
  const panel = $('#panel', d);
  if (!store.user) {
    panel.innerHTML = '<p class="empty">Your cart is empty. Browse the books, then log in or register to add them to your cart.</p><button class="btn block" id="cart-login">Login/Register</button>';
    $('#cart-login', d).onclick = openAuth;
    return;
  }
  const show = async () => {
      const { items, total } = await api('/cart');
      panel.innerHTML = !items.length ? '<p class="empty">Your cart is empty. Browse the books and add one.</p>' :
        items.map(i => `<div class="line"><div>${esc(i.title)}<small>${esc(i.author)} · ${money(i.price)} each</small></div><div class="qty"><button data-q="${i.id}" data-d="-1" aria-label="Decrease quantity">−</button><input class="qty-input" type="number" inputmode="numeric" min="0" max="${i.stock}" value="${i.qty}" data-qi="${i.id}" aria-label="Quantity for ${esc(i.title)}"><button data-q="${i.id}" data-d="1" aria-label="Increase quantity">+</button></div><button data-rm="${i.id}">Remove</button></div>`).join('') +
        `<div class="total"><span>Total</span><span>${money(total)}</span></div><button class="btn block" id="checkout">Place order</button><p class="status" id="co-status"></p>`;
      panel.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { await api('/cart/' + b.dataset.rm, { method: 'DELETE' }); show('cart'); refreshCounts(); });
      panel.querySelectorAll('[data-q]').forEach(b => b.onclick = async () => {
        const it = items.find(x => x.id === b.dataset.q);
        try { await api('/cart/' + it.id, { method: 'PATCH', body: { qty: it.qty + Number(b.dataset.d) } }); } catch (e) { toast(e.message); }
        show('cart'); refreshCounts();
      });
      panel.querySelectorAll('[data-qi]').forEach(inp => inp.onchange = async () => {
        try { await api('/cart/' + inp.dataset.qi, { method: 'PATCH', body: { qty: Math.floor(Number(inp.value)) } }); } catch (e) { toast(e.message); }
        show('cart'); refreshCounts();
      });
      $('#checkout', d)?.addEventListener('click', async () => {
        try { const r = await api('/checkout', { method: 'POST' }); panel.innerHTML = `<p>Order <b>#${esc(r.orderId)}</b> placed. Thank you!</p><button class="btn block" id="go-orders">Track my order</button>`; $('#go-orders', d).onclick = () => openOrders(); refreshCounts(); }
        catch (e) { $('#co-status', d).textContent = e.message; }
      });
  };
  show();
}

async function openWishlist() {
  const d = dialog('<h2>Your wishlist</h2><div id="panel"></div>');
  const panel = $('#panel', d);
  const draw = async () => {
    const { items } = await api('/wishlist');
    panel.innerHTML = !items.length ? '<p class="empty">Nothing saved yet. Tap “Add to wishlist” on any book.</p>' :
      items.map(i => `<div class="line"><div><a href="/?id=${i.id}#books" data-book="${i.id}">${esc(i.title)}</a><small>${esc(i.author)} · ${money(i.price)}</small></div><button data-rm="${i.id}">Remove</button></div>`).join('');
    panel.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { await api('/wishlist', { method: 'POST', body: { id: b.dataset.rm } }); draw(); refreshCounts(); });
  };
  draw();
}

function goTo(path) { location.href = path; }

// Success popup after logging in or registering. Closing it (any way) takes admins to the admin
// dashboard and customers to the home page.
function showWelcome(mode) {
  const u = store.user, name = u.name || u.email.split('@')[0], created = mode === 'register', admin = u.role === 'admin';
  const dest = admin ? '/admin.html' : '/';
  const d = dialog(`<h2>${created ? 'Account created' : 'Logged in'}</h2>
    <p>${created ? 'Welcome' : 'Welcome back'}, <b>${esc(name)}</b>! ${created ? 'Your account is ready and you are now logged in.' : 'You are now logged in.'}</p>
    <button class="btn block" id="wl-ok">${admin ? 'Go to dashboard' : 'Continue'}</button>`);
  d.addEventListener('close', () => goTo(dest), { once: true });
  $('#wl-ok', d).onclick = () => d.close();
  $('#wl-ok', d).focus();
}

// Shows a login/register error; when the account is temporarily locked it disables the button and counts down.
function showAuthError(d, err) {
  const st = $('#a-status', d), form = $('#auth-form', d), btn = $('button[type=submit]', form);
  if (!(err.status === 429 && err.retryAfter)) { st.textContent = err.message; return; }
  let left = Math.ceil(err.retryAfter);
  btn.disabled = true;
  const tick = () => {
    if (!form.isConnected) return;                       // dialog closed or the form was switched
    if (left <= 0) { btn.disabled = false; st.textContent = ''; return; }
    st.textContent = `Too many incorrect attempts. Try again in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}, or use "Forgot password?" to reset it.`;
    left--; setTimeout(tick, 1000);
  };
  tick();
}

// "Forgot password?" - asks for the email; the server emails a single-use link to /reset-password.html.
function openForgot(prefill) {
  const d = dialog('');
  const box = () => d.querySelector('.dlg');
  const draw = () => {
    box().innerHTML = `<button class="close" aria-label="Close" onclick="this.closest('dialog').close()">×</button>
      <h2>Forgot your password?</h2>
      <p>Enter the email for your account and we will send you a link to choose a new password.</p>
      <form id="fp-form" novalidate>
        <div class="field"><label for="fp-email">Email</label><input id="fp-email" type="email" autocomplete="email" value="${esc(prefill || '')}" required></div>
        <button class="btn block" type="submit">Send reset link</button>
        <p class="status err" id="fp-status" role="alert"></p>
      </form>
      <p style="font-size:14px"><button id="fp-back" style="background:none;border:0;text-decoration:underline;cursor:pointer;font:inherit;padding:0">Back to login</button></p>`;
    $('#fp-back', d).onclick = openAuth;
    $('#fp-email', d).focus();
    $('#fp-form', d).onsubmit = async e => {
      e.preventDefault();
      const email = $('#fp-email', d).value.trim(), st = $('#fp-status', d);
      try { const r = await api('/forgot-password', { method: 'POST', body: { email } }); sent(email, r); }
      catch (err) { st.textContent = err.message; }
    };
  };
  const sent = (email, r) => {
    box().innerHTML = `<h2>Check your email</h2>
      <p>If an account exists for <b>${esc(email)}</b>, we have sent a link to reset its password. The link works for 30 minutes.</p>
      ${r.demoToken ? '<p class="muted">Test mode: emails are turned off here, so use the button below to continue.</p><button class="btn block" id="fp-demo">Open the reset page</button>' : ''}
      <button class="btn secondary block" id="fp-close" style="margin-top:8px">Close</button>`;
    $('#fp-close', d).onclick = () => d.close();
    $('#fp-demo', d)?.addEventListener('click', () => goTo('/reset-password.html?token=' + r.demoToken));
  };
  draw();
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
        ${mode === 'login' ? '<p style="margin:-6px 0 14px;font-size:14px"><button type="button" id="forgot" style="background:none;border:0;text-decoration:underline;cursor:pointer;font:inherit;padding:0">Forgot password?</button></p>' : ''}
        <button class="btn block" type="submit">${mode === 'login' ? 'Log in' : 'Create account'}</button>
        <p class="status err" id="a-status" role="alert"></p>
      </form>
      <p style="font-size:14px">${mode === 'login' ? 'New here?' : 'Already have an account?'}
        <button class="link" id="swap" style="background:none;border:0;text-decoration:underline;cursor:pointer;font:inherit">${mode === 'login' ? 'Create an account' : 'Log in'}</button></p>`;
    $('#swap', d).onclick = () => { mode = mode === 'login' ? 'register' : 'login'; draw(); };
    $('#forgot', d)?.addEventListener('click', () => openForgot($('#a-email', d).value.trim()));
    $('#auth-form', d).onsubmit = async e => {
      e.preventDefault();
      try {
        const body = { email: $('#a-email', d).value.trim(), password: $('#a-pw', d).value };
        if (mode === 'register') body.name = $('#a-name', d).value.trim();
        store.user = await api('/' + mode, { method: 'POST', body });
        showWelcome(mode);
      } catch (err) { showAuthError(d, err); }
    };
  };
  draw();
}

function stockLine(b) {
  if (b.stock < 1) return '<p class="stock out">Out of stock</p>';
  if (b.stock <= 5) return `<p class="stock low">Only ${b.stock} left in stock</p>`;
  return `<p class="stock">In stock (${b.stock} available)</p>`;
}

// "Add to cart" popup: type (or +/-) how many copies, then confirm.
function openAddToCart(b) {
  const d = dialog('');
  const box = () => d.querySelector('.dlg');
  const draw = () => {
    box().innerHTML = `<button class="close" aria-label="Close" onclick="this.closest('dialog').close()">×</button>
      <h2>Add to cart</h2>
      <div class="add-row">${cover(b, 'mini')}<div><b>${esc(b.title)}</b><small class="muted">${esc(b.author)} · ${money(b.price)}</small>${stockLine(b)}</div></div>
      <form id="add-form" novalidate>
        <div class="field"><label for="add-qty">How many copies?</label>
          <div class="qty big"><button type="button" id="q-minus" aria-label="Fewer">−</button>
          <input id="add-qty" type="number" inputmode="numeric" min="1" max="${b.stock}" value="1">
          <button type="button" id="q-plus" aria-label="More">+</button></div></div>
        <p class="status err" id="add-status" role="alert"></p>
        <button class="btn block" type="submit">Add to cart</button>
      </form>`;
    const input = $('#add-qty', d);
    input.focus(); input.select();
    $('#q-minus', d).onclick = () => { input.value = Math.max(1, (Number(input.value) || 1) - 1); };
    $('#q-plus', d).onclick = () => { input.value = Math.min(b.stock, (Number(input.value) || 0) + 1); };
    $('#add-form', d).onsubmit = async e => {
      e.preventDefault();
      const qty = Number(input.value), st = $('#add-status', d);
      if (!Number.isInteger(qty) || qty < 1) { st.textContent = 'Please enter a whole number of 1 or more.'; return; }
      if (qty > b.stock) { st.textContent = `Only ${b.stock} in stock.`; return; }
      try { const r = await api('/cart', { method: 'POST', body: { id: b.id, qty } }); refreshCounts(); done(r, qty); }
      catch (err) { if (err.status === 401) { d.close(); sessionExpired('add books to your cart'); } else st.textContent = err.message; }
    };
  };
  const done = (r, qty) => {
    box().innerHTML = `<h2>Added to cart</h2>
      <p>${qty} × <b>${esc(b.title)}</b> ${qty === 1 ? 'was' : 'were'} added. You have ${r.inCart} in your cart.</p>
      <div class="two"><button class="btn secondary block" id="keep">Continue shopping</button><button class="btn block" id="go-cart">View cart</button></div>`;
    $('#keep', d).onclick = () => d.close();
    $('#go-cart', d).onclick = () => openCart();
    $('#go-cart', d).focus();
  };
  draw();
}
async function toggleWish(id) {
  try { const r = await api('/wishlist', { method: 'POST', body: { id } }); toast(r.saved ? 'Saved to wishlist' : 'Removed from wishlist'); refreshCounts(); return r.saved; }
  catch (e) { if (e.status === 401) sessionExpired('add books to your wishlist'); else toast(e.message); return null; }
}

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

const ORDER_STEPS = ['placed', 'shipped', 'delivered'];
const ORDER_TEXT = { placed: 'We have received your order and are getting it ready.', shipped: 'Your order is on its way.',
  delivered: 'Your order was delivered. Enjoy your books!', cancelled: 'This order was cancelled and the copies went back to stock.' };
const cap = s => s[0].toUpperCase() + s.slice(1);
function orderCard(o) {
  const at = ORDER_STEPS.indexOf(o.status);
  const track = o.status === 'cancelled' ? '' : `<ol class="track" aria-label="Order progress">${ORDER_STEPS.map((s, i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}"${i === at ? ' aria-current="step"' : ''}><span></span>${cap(s)}</li>`).join('')}</ol>`;
  return `<article class="order ${esc(o.status)}">
    <div class="order-head"><b>Order #${esc(o.id)}</b><span class="status-badge ${esc(o.status)}">${esc(cap(o.status))}</span></div>
    <p class="order-msg">${ORDER_TEXT[o.status] || ''}</p>${track}
    <small>${new Date(o.at).toLocaleDateString()} · ${money(o.total)}</small>
    <ul>${o.items.map(i => `<li>${esc(i.title)} × ${i.qty}</li>`).join('')}</ul>
    ${o.status === 'placed' ? `<button class="btn sm secondary" data-cancel="${o.id}">Cancel order</button>` : ''}</article>`;
}

async function openAccount() {   // profile only - orders live under the header "Orders" link
  const d = dialog('<h2>Your account</h2><div id="panel"></div>');
  const panel = $('#panel', d);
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
}

async function openOrders() {
  const d = dialog('<h2>Your orders</h2><div id="panel"><p class="empty">Loading…</p></div>');
  d.style.width = 'min(580px, 94vw)';
  const panel = $('#panel', d);
  const draw = async () => {
    const orders = await api('/orders');
    panel.innerHTML = !orders.length ? '<p class="empty">No orders yet. When you place an order, you can follow its status here.</p>' : orders.map(orderCard).join('');
    panel.querySelectorAll('[data-cancel]').forEach(b => b.onclick = async () => {
      try { await api('/orders/' + b.dataset.cancel, { method: 'DELETE' }); } catch (e) { toast(e.message); }
      draw(); refreshCounts();
    });
  };
  draw();
}

// ----- page logic -----
const pages = {
  async home() {
    await Promise.all([pages.bookshop(), pages.books()]);
    initSpy();
  },

  async bookshop() {
    const all = await api('/books');
    const pick = id => all.find(b => b.id === id);
    const tile = (b, cls) => `<a class="book-link ${cls || ''}" href="/?id=${b.id}#books" data-book="${b.id}">${cover(b, cls === 'big' ? 'big' : 'wide')}<div class="meta">${esc(b.title)}<div class="price">${money(b.price)}</div></div></a>`;
    $('#feat').innerHTML = [tile(pick('little-women'), 'big'), tile(pick('crime-and-punishment')), tile(pick('wuthering-heights'))].join('');
  },

  async books() {
    const all = await api('/books');
    const params = new URLSearchParams(location.search);
    const state = { id: params.get('id') || '1984', cat: 'all' };
    const draw = () => {
      const b = all.find(x => x.id === state.id) || all[0];
      $('#product').innerHTML = `<div class="stage">${cover(b)}</div>
        <div><h1>${esc(b.title)}</h1><div class="by">by ${esc(b.author)}</div><div class="price">${money(b.price)}</div>
        <p class="desc">${esc(b.description)}</p>
        ${stockLine(b)}
        <div class="row"><button class="btn" id="add" ${b.stock < 1 ? 'disabled' : ''}>${b.stock < 1 ? 'Out of stock' : 'Add to cart'}</button><button class="btn secondary" id="wish">Add to wishlist</button></div>
        <p class="fine">Standard paperback. Ships within 2 business days.</p></div>`;
      $('#add').onclick = () => requireLogin('add books to your cart') && openAddToCart(b);
      $('#wish').onclick = async () => { if (!requireLogin('add books to your wishlist')) return; const s = await toggleWish(b.id); if (s !== null) $('#wish').textContent = s ? 'Saved to wishlist' : 'Add to wishlist'; };
      const rel = all.filter(x => x.id !== b.id && (state.cat === 'all' || x.category === state.cat));
      $('#related').innerHTML = rel.length ? rel.map(x => `<a class="book-link" href="?id=${x.id}" data-id="${x.id}">${cover(x, 'wide')}
        <h3>${esc(x.title)}</h3><p>${esc(x.author)}</p><span class="price">${money(x.price)}${x.stock < 1 ? ' · Out of stock' : ''}</span></a>`).join('') : '<p class="empty">No other books in this category yet.</p>';
      $('#related').querySelectorAll('[data-id]').forEach(a => a.onclick = e => {
        e.preventDefault(); state.id = a.dataset.id; draw(); $('#books').scrollIntoView();
      });
    };
    document.querySelectorAll('.chip').forEach(c => c.onclick = () => {
      state.cat = c.dataset.cat; document.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', x === c)); draw();
    });
    window.showBook = id => { state.id = id; draw(); const m = $('#dlg'); if (m?.open) m.close(); $('#books').scrollIntoView(); };
    draw();
  },


  async admin() {
    const root = $('#admin-root');
    if (store.user?.role !== 'admin') {
      root.innerHTML = '<h1>Dashboard</h1><p class="sub">Please log in with an admin account to manage the shop.</p><button class="btn" id="admin-login">Login</button>';
      $('#admin-login').onclick = openAuth; return;
    }
    let tab = 'overview';
    const LABEL = { overview: 'Overview', books: 'Books', messages: 'Messages', orders: 'Orders', about: 'About page' };
    const tabs = () => `<div class="tabs" role="tablist">${Object.keys(LABEL).map(t =>
      `<button role="tab" data-tab="${t}" aria-selected="${t === tab}">${LABEL[t]}</button>`).join('')}</div>`;
    const draw = async opt => {
      root.innerHTML = '<h1>Dashboard</h1>' + tabs() + '<div id="adm"></div>';
      root.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; draw(); });
      const go = (t, o) => { tab = t; draw(o); };   // overview cards jump to the matching tab
      await ({ overview: el => adminOverview(el, go), books: el => adminBooks(el, opt?.edit || null, !!opt?.low), messages: adminMessages, orders: adminOrders, about: adminAbout })[tab]($('#adm'));
    };
    draw();
  },

  reset() {
    const token = new URLSearchParams(location.search).get('token') || window.__resetToken || '';
    try { if (location.search) history.replaceState(null, '', location.pathname); } catch {}   // keep the token out of the address bar / history
    const form = $('#reset-form'), st = $('#rs-status'), sub = $('#rs-sub'), login = $('#rs-login');
    login.hidden = true; form.hidden = false; st.textContent = ''; $('#rs-pw').value = $('#rs-pw2').value = '';
    sub.textContent = 'Choose a new password for your account.';
    login.onclick = openAuth;
    if (!token) {
      form.hidden = true;
      sub.innerHTML = 'This reset link is incomplete or has expired. <button id="rs-again" style="background:none;border:0;text-decoration:underline;cursor:pointer;font:inherit;padding:0">Request a new one</button>';
      $('#rs-again').onclick = () => openForgot(); return;
    }
    form.onsubmit = async e => {
      e.preventDefault(); st.className = 'status';
      const pw = $('#rs-pw').value;
      if (pw.length < 6) { st.className = 'status err'; st.textContent = 'Password must be at least 6 characters.'; return; }
      if (pw !== $('#rs-pw2').value) { st.className = 'status err'; st.textContent = 'The two passwords do not match.'; return; }
      try {
        await api('/reset-password', { method: 'POST', body: { token, password: pw } });
        form.hidden = true; login.hidden = false; window.__resetToken = '';
        sub.textContent = 'Your password has been updated. You can now log in with the new password.';
      } catch (err) { st.className = 'status err'; st.textContent = err.message; }
    };
  },

  async about() {
    api('/about').then(a => {
      $('#ab-title').textContent = a.title;
      $('#ab-sub').textContent = a.subtitle; $('#ab-sub').hidden = !a.subtitle;
      $('#ab-body').innerHTML = a.body.split(/\n\s*\n/).filter(Boolean).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
      if (a.image) $('#ab-photo').style.backgroundImage = `url("${a.image}")`;
    }).catch(() => {});   // if the request fails the page keeps its built-in text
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
async function adminOverview(el, go) {
  const [bk, orders, msgs] = await Promise.all([api('/books'), api('/orders?all=1'), api('/messages')]);
  const low = bk.filter(b => b.stock <= 5).sort((a, b) => a.stock - b.stock);
  const stats = [['Books', bk.length, 'books', {}], ['Low or out of stock', low.length, 'books', { low: true }],
    ['Unread messages', msgs.filter(m => !m.read).length, 'messages', {}],
    ['Orders to ship', orders.filter(o => o.status === 'placed').length, 'orders', {}], ['All orders', orders.length, 'orders', {}]];
  el.innerHTML = `<div class="stats">${stats.map(([k, v], i) => `<button class="stat" data-go="${i}"><b>${v}</b><span>${k}</span></button>`).join('')}</div>
    <div class="dash-cols"><section class="panel"><h2>Low stock</h2>${low.length ? low.map(b => `<button class="line rowbtn" data-edit="${esc(b.id)}"><div>${esc(b.title)}<small>${esc(b.author)}</small></div><span class="stock ${b.stock < 1 ? 'out' : 'low'}" style="margin:0">${b.stock < 1 ? 'Out of stock' : b.stock + ' left'}</span></button>`).join('') : '<p class="empty">All books are well stocked.</p>'}</section>
    <section class="panel"><h2>Latest orders</h2>${orders.length ? orders.slice(0, 5).map(o => `<button class="line rowbtn" data-go-orders><div>#${esc(o.id)} ${statusBadge(o.status)}<small>${esc(o.email || 'guest')} · ${new Date(o.at).toLocaleDateString()}</small></div><span>${money(o.total)}</span></button>`).join('') : '<p class="empty">No orders yet.</p>'}</section></div>`;
  el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { const s = stats[b.dataset.go]; go(s[2], s[3]); });
  el.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => go('books', { edit: b.dataset.edit }));
  el.querySelectorAll('[data-go-orders]').forEach(b => b.onclick = () => go('orders'));
}
async function adminBooks(el, editing = null, low = false) {
  const list = await api('/books');
  if (typeof editing === 'string') editing = list.find(x => x.id === editing) || null;
  const shown = low ? list.filter(x => x.stock <= 5) : list;
  const b = editing || { title: '', author: '', price: '10.99', stock: 10, category: 'fiction', color: '#444444', ink: '#ffffff', description: '' };
  el.innerHTML = `<div class="admin-cols"><div>${low ? '<p class="panel" style="padding:10px 14px">Showing low or out of stock books. <button class="link" id="show-all" style="background:none;border:0;text-decoration:underline;cursor:pointer;font:inherit">Show all</button></p>' : ''}<div class="table-wrap"><table><thead><tr><th>Title</th><th>Category</th><th>Price</th><th>Stock</th><th></th></tr></thead><tbody>
    ${shown.map(x => `<tr><td data-label="Title"><b>${esc(x.title)}</b><br><small>${esc(x.author)}</small></td><td data-label="Category">${esc(x.category)}</td><td data-label="Price">${money(x.price)}</td><td data-label="Stock" class="${x.stock < 1 ? 'stock out' : x.stock <= 5 ? 'stock low' : ''}">${x.stock}</td>
      <td class="acts"><button class="btn sm secondary" data-edit="${x.id}">Edit</button> <button class="btn sm secondary" data-del="${x.id}">Delete</button></td></tr>`).join('')}
    </tbody></table></div></div>
    <form id="book-form" class="panel" novalidate><h2>${editing ? 'Edit book' : 'Add a book'}</h2>
      <div class="field"><label for="b-title">Title</label><input id="b-title" value="${esc(b.title)}" required></div>
      <div class="field"><label for="b-author">Author</label><input id="b-author" value="${esc(b.author)}" required></div>
      <div class="two"><div class="field"><label for="b-price">Price ($)</label><input id="b-price" type="number" step="0.01" min="0.01" value="${esc(b.price)}"></div>
      <div class="field"><label for="b-cat">Category</label><select id="b-cat">${['fiction', 'non-fiction', 'other'].map(c => `<option ${c === b.category ? 'selected' : ''}>${c}</option>`).join('')}</select></div></div>
      <div class="field"><label for="b-stock">Stock (copies available)</label><input id="b-stock" type="number" min="0" step="1" value="${esc(b.stock ?? 10)}"></div>
      <div class="two"><div class="field"><label for="b-color">Cover colour</label><input id="b-color" type="color" value="${esc(b.color)}"></div>
      <div class="field"><label for="b-ink">Text colour</label><input id="b-ink" type="color" value="${esc(b.ink)}"></div></div>
      <div class="field"><label for="b-desc">Description</label><textarea id="b-desc">${esc(b.description)}</textarea></div>
      <button class="btn block" type="submit">${editing ? 'Save changes' : 'Add book'}</button>
      ${editing ? '<button class="btn secondary block" type="button" id="cancel-edit" style="margin-top:8px">Cancel</button>' : ''}
      <p class="status" id="b-status" role="status"></p></form></div>`;
  el.querySelectorAll('[data-edit]').forEach(x => x.onclick = () => { adminBooks(el, list.find(y => y.id === x.dataset.edit)); scrollTo({ top: 0 }); });
  el.querySelectorAll('[data-del]').forEach(x => armed(x, async () => { await api('/books/' + x.dataset.del, { method: 'DELETE' }); toast('Book deleted'); adminBooks(el); }, 'Confirm?'));
  $('#cancel-edit', el)?.addEventListener('click', () => adminBooks(el));
  $('#show-all', el)?.addEventListener('click', () => adminBooks(el));
  $('#book-form', el).onsubmit = async e => {
    e.preventDefault(); const st = $('#b-status', el);
    const body = { title: $('#b-title', el).value, author: $('#b-author', el).value, price: $('#b-price', el).value, stock: $('#b-stock', el).value,
      category: $('#b-cat', el).value, color: $('#b-color', el).value, ink: $('#b-ink', el).value, description: $('#b-desc', el).value };
    try {
      await (editing ? api('/books/' + editing.id, { method: 'PUT', body }) : api('/books', { method: 'POST', body }));
      toast(editing ? 'Book updated' : 'Book added'); adminBooks(el);
    } catch (err) { st.className = 'status err'; st.textContent = err.message; }
  };
}
async function adminMessages(el) {
  const msgs = await api('/messages');
  el.innerHTML = !msgs.length ? '<p class="empty">No messages yet. Messages sent from the About page contact form appear here.</p>' : msgs.map(m => `<article class="panel msg ${m.read ? '' : 'unread'}">
    <div class="line" style="border:0;padding:0"><div><b>${esc(m.firstName)} ${esc(m.lastName)}</b> · <a href="mailto:${esc(m.email)}">${esc(m.email)}</a>
      <small>${new Date(m.at).toLocaleString()}</small></div><div class="acts">
      <button class="btn sm secondary" data-read="${m.id}" data-v="${!m.read}">Mark ${m.read ? 'unread' : 'read'}</button>
      <button class="btn sm secondary" data-del="${m.id}">Delete</button></div></div><p>${esc(m.message)}</p></article>`).join('');
  el.querySelectorAll('[data-read]').forEach(b => b.onclick = async () => { await api('/messages/' + b.dataset.read, { method: 'PATCH', body: { read: b.dataset.v === 'true' } }); adminMessages(el); });
  el.querySelectorAll('[data-del]').forEach(b => armed(b, async () => { await api('/messages/' + b.dataset.del, { method: 'DELETE' }); adminMessages(el); }, 'Confirm?'));
}

async function adminAbout(el) {
  const a = await api('/about');
  el.innerHTML = `<form id="ae-form" class="panel" style="max-width:640px" novalidate><h2>About page</h2>
    <div class="field"><label for="ae-title">Heading</label><input id="ae-title" value="${esc(a.title)}" maxlength="120"></div>
    <div class="field"><label for="ae-sub">Subheading</label><input id="ae-sub" value="${esc(a.subtitle)}" maxlength="200"></div>
    <div class="field"><label for="ae-body">Text (leave a blank line between paragraphs)</label><textarea id="ae-body" style="min-height:220px">${esc(a.body)}</textarea></div>
    <div class="field"><label for="ae-img">Photo (a path like /images/bonnie.jpg, or a full https:// link)</label><input id="ae-img" value="${esc(a.image)}"></div>
    <button class="btn" type="submit">Save changes</button> <a class="btn secondary" href="/about.html">View About page</a>
    <p class="status" id="ae-status" role="status"></p></form>`;
  $('#ae-form', el).onsubmit = async e => {
    e.preventDefault(); const st = $('#ae-status', el); st.className = 'status';
    try {
      await api('/about', { method: 'PUT', body: { title: $('#ae-title', el).value, subtitle: $('#ae-sub', el).value, body: $('#ae-body', el).value, image: $('#ae-img', el).value } });
      st.textContent = 'Saved. The About page now shows your changes.';
    } catch (err) { st.className = 'status err'; st.textContent = err.message; }
  };
}
async function adminOrders(el) {
  const orders = await api('/orders?all=1');
  el.innerHTML = !orders.length ? '<p class="empty">No orders yet.</p>' : `<div class="table-wrap"><table><thead><tr><th>Order</th><th>Items</th><th>Total</th><th>Status</th><th></th></tr></thead><tbody>
    ${orders.map(o => `<tr><td data-label="Order">#${esc(o.id)}<br><small>${new Date(o.at).toLocaleDateString()}<br>${esc(o.email || 'guest')}</small></td>
      <td data-label="Items">${o.items.map(i => `${esc(i.title)} × ${i.qty}`).join('<br>')}</td><td data-label="Total">${money(o.total)}</td>
      <td data-label="Status"><select data-st="${o.id}" aria-label="Order status">${['placed', 'shipped', 'delivered', 'cancelled'].map(s => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
      <td class="acts"><button class="btn sm secondary" data-del="${o.id}">Delete</button></td></tr>`).join('')}</tbody></table></div>`;
  el.querySelectorAll('[data-st]').forEach(s => s.onchange = async () => { await api('/orders/' + s.dataset.st, { method: 'PATCH', body: { status: s.value } }); toast('Status updated'); });
  el.querySelectorAll('[data-del]').forEach(b => armed(b, async () => { await api('/orders/' + b.dataset.del, { method: 'DELETE' }); adminOrders(el); }, 'Confirm?'));
}

// Highlight the nav tab of the section currently in view (one-scroll page).
function initSpy() {
  if (!('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver(entries => entries.forEach(en => {
    if (!en.isIntersecting) return;
    window.__sec = en.target.id;
    document.querySelectorAll('.nav a[data-key]').forEach(a => a.dataset.key === window.__sec ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  }), { rootMargin: '-45% 0px -50% 0px' });
  ['home', 'bookshop', 'books'].forEach(id => { const el = document.getElementById(id); if (el) io.observe(el); });
}
// A book link on the one-scroll page selects the book in the Books section instead of reloading.
document.addEventListener('click', e => {
  const a = e.target.closest('a[data-book]');
  if (!a || !window.showBook) return;
  e.preventDefault(); window.showBook(a.dataset.book);
});

function closeAcctMenu() { const l = $('#acct-list'); if (l && !l.hidden) { l.hidden = true; $('#acct-btn')?.setAttribute('aria-expanded', 'false'); } }
document.addEventListener('click', e => { if (!e.target.closest('.acct-menu')) closeAcctMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeAcctMenu(); });

renderHeader();
(async () => {
  await pages[document.body.dataset.page]?.();
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();   // jump to #bookshop / #books once content is in place
})();
