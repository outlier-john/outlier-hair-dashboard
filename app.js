import * as CFG from './config.js';
import * as demo from './demo-data.js';

{
const $ = s => document.querySelector(s);
const app = $('#app');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '$' + Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 });
const DAY = 864e5;
const CATS = ['Wigs', 'Makeup', 'Care kits', 'Hair care', 'Tools & accessories'];

const S = { vendors: [], products: [], orders: [], requests: [], kits: [], lastSync: null, live: false, sb: null, q: {}, open: {} };
const tables = () => ({ vendors: S.vendors, products: S.products, orders: S.orders, supply_requests: S.requests });

/* ---------------- data ---------------- */

async function boot() {
  if (CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY) {
    // Everyone signs in first, whether the dashboard shows sample or live data
    try {
      if (!S.sb) {
        const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
        S.sb = createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
      }
      const { data: { session } } = await S.sb.auth.getSession();
      if (!session) return renderLogin();
      const { data: { user }, error } = await S.sb.auth.getUser();
      // Only a refused login sends people back to sign in; a dropped connection shows the retry screen
      if (error && !error.status) throw error;
      if (!user) { await S.sb.auth.signOut({ scope: 'local' }); return renderLogin(); }
      S.user = user;
    } catch (e) {
      return renderOffline();
    }
    S.live = !CFG.SAMPLE_DATA;
  }
  if (S.live) {
    await loadLive();
    subscribe();
  } else {
    S.vendors = structuredClone(demo.vendors);
    S.products = structuredClone(demo.products);
    S.orders = demo.makeOrders();
    S.requests = demo.makeRequests();
    S.kits = structuredClone(demo.kitComponents);
    S.products.filter(p => p.is_kit).forEach(k => { k.stock = canBuild(k); });
  }
  const m = $('#mode');
  m.textContent = S.live ? 'Live' : 'Demo data';
  m.classList.toggle('live', S.live);
  S.ready = true;
  document.body.classList.remove('locked');
  $('#account').hidden = !S.user;
  route();
}

async function loadLive() {
  const since = new Date(Date.now() - 60 * DAY).toISOString();
  const [v, p, o, r, k, sr] = await Promise.all([
    S.sb.from('vendors').select('*').order('name'),
    S.sb.from('products').select('*').order('name'),
    S.sb.from('orders').select('*, order_items(*)').gte('created_at', since).order('created_at', { ascending: false }),
    S.sb.from('supply_requests').select('*').order('created_at', { ascending: false }).limit(100),
    S.sb.from('kit_components').select('*'),
    S.sb.from('sync_runs').select('*').order('created_at', { ascending: false }).limit(1),
  ]);
  const err = [v, p, o, r, k, sr].find(x => x.error);
  if (err) toast('Supabase: ' + err.error.message);
  S.vendors = v.data || [];
  S.products = p.data || [];
  S.orders = (o.data || []).map(x => ({ ...x, items: x.order_items || [] }));
  S.requests = r.data || [];
  S.kits = k.data || [];
  S.lastSync = sr.data?.[0] || null;
}

let reloadTimer;
function subscribe() {
  S.sb.channel('ops')
    .on('postgres_changes', { event: '*', schema: 'public' }, () => {
      clearTimeout(reloadTimer);
      reloadTimer = setTimeout(async () => { await loadLive(); route(); }, 600);
    })
    .subscribe();
}

const api = {
  async update(table, id, patch) {
    if (S.live) {
      const { error } = await S.sb.from(table).update(patch).eq('id', id);
      if (error) return toast(error.message), false;
    }
    Object.assign(tables()[table].find(x => x.id === id) || {}, patch);
    return true;
  },
  async insert(table, row) {
    if (S.live) {
      const { data, error } = await S.sb.from(table).insert(row).select('*').single();
      if (error) return toast(error.message), null;
      row = data;
    } else row = { id: 'x' + Date.now() + Math.random().toString(36).slice(2, 6), created_at: new Date().toISOString(), ...row };
    tables()[table].unshift(row);
    return row;
  },
  // Calls the "shopify" edge function; in demo mode runs the local fallback instead
  async shopify(body, fallback) {
    if (!S.live) { fallback?.(); return true; }
    const { data, error } = await S.sb.functions.invoke('shopify', { body });
    if (error || data?.error) return toast(data?.error || error.message), false;
    await loadLive();
    return data;
  },
  async adjust(p, delta) {
    return api.shopify({ action: 'adjust', product_id: p.id, delta }, () => { p.stock = Math.max(0, p.stock + delta); refreshKitStock(); });
  },
  async fulfill(o, t) {
    return api.shopify({ action: 'fulfill', order_id: o.id, ...t }, () => Object.assign(o, { status: 'shipped', tracking_company: t.company, tracking_number: t.number, tracking_url: t.url }));
  },
  async saveKit(kit, parts) {
    if (S.live) {
      const del = await S.sb.from('kit_components').delete().eq('kit_id', kit.id);
      if (del.error) return toast(del.error.message), false;
      if (parts.length) {
        const ins = await S.sb.from('kit_components').insert(parts.map(x => ({ kit_id: kit.id, ...x })));
        if (ins.error) return toast(ins.error.message), false;
      }
    }
    S.kits = S.kits.filter(x => x.kit_id !== kit.id).concat(parts.map(x => ({ kit_id: kit.id, ...x })));
    if (!S.live) refreshKitStock();
    return true;
  },
  async send(req) {
    if (S.live) {
      const { data, error } = await S.sb.functions.invoke('vendor-digest', { body: { request_id: req.id } });
      if (error || data?.error) return toast('Not sent: ' + (data?.error || error.message)), false;
      await loadLive();
      return true;
    }
    req.status = 'sent'; req.sent_at = new Date().toISOString();
    req.items.forEach(i => { const p = prod(i.product_id); if (p) p.on_order += i.qty; });
    return true;
  },
  async receive(req) {
    return api.shopify({ action: 'receive', request_id: req.id }, () => {
      req.items.forEach(i => { const p = prod(i.product_id); if (p) { p.stock += i.qty; p.on_order = Math.max(0, p.on_order - i.qty); } });
      req.status = 'received';
      refreshKitStock();
    });
  },
};

/* ---------------- math ---------------- */

const prod = id => S.products.find(p => p.id === id);
const vend = id => S.vendors.find(v => v.id === id);
const partsOf = kitId => S.kits.filter(k => k.kit_id === kitId);
// Units used: sold on their own plus inside every kit sold (matches the product_velocity view)
const sold = (pid, days) => {
  const after = Date.now() - days * DAY;
  let n = 0;
  for (const o of S.orders) {
    if (o.status === 'cancelled' || new Date(o.created_at) < after) continue;
    for (const i of o.items) {
      if (i.product_id === pid) n += i.quantity;
      for (const k of partsOf(i.product_id)) if (k.component_id === pid) n += i.quantity * k.qty;
    }
  }
  return n;
};
const canBuild = kit => { const parts = partsOf(kit.id); return parts.length ? Math.min(...parts.map(k => Math.floor((prod(k.component_id)?.stock ?? 0) / k.qty))) : 0; };
const refreshKitStock = () => S.products.filter(p => p.is_kit).forEach(k => { k.stock = canBuild(k); });
const perDay = p => sold(p.id, 14) / 14;
const daysLeft = p => { const r = perDay(p); return r ? p.stock / r : Infinity; };
const isLow = p => !p.is_kit && (p.stock <= p.reorder_point || daysLeft(p) < (vend(p.vendor_id)?.lead_time_days ?? 5));

// Same math as suggest() in supabase/functions/vendor-digest, keep them in step.
function suggestFor(v) {
  return S.products
    .filter(p => p.vendor_id === v.id && p.active !== false && !p.is_kit)
    .map(p => ({ product_id: p.id, sku: p.sku, name: p.name,
      qty: Math.ceil(perDay(p) * (v.lead_time_days + p.cover_days) + p.reorder_point - p.stock - p.on_order) }))
    .filter(i => i.qty > 0);
}
const localDate = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
function draftEmail(v, items, neededBy) {
  return {
    subject: `${CFG.BRAND} restock request, needed by ${neededBy}`,
    body: `Hi ${v.contact_name || v.name},\n\nBased on this week's orders, we'd like to restock the following:\n\n${items.map(i => `  - ${i.qty} x ${i.name} (SKU ${i.sku})`).join('\n')}\n\nWe'd love to have these by ${neededBy}. Could you reply to confirm quantities and your ship date?\n\nThank you so much!\nThe ${CFG.BRAND} team`,
  };
}
async function draftFor(v) {
  const items = suggestFor(v);
  if (!items.length) return null;
  const neededBy = localDate(Date.now() + v.lead_time_days * DAY);
  const { subject, body } = draftEmail(v, items, neededBy);
  return api.insert('supply_requests', { vendor_id: v.id, status: 'draft', items, needed_by: neededBy, email_subject: subject, email_body: body });
}

const ago = d => {
  const m = (Date.now() - new Date(d)) / 6e4;
  if (m < 60) return Math.max(1, Math.round(m)) + 'm ago';
  if (m < 1440) return Math.round(m / 60) + 'h ago';
  return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};
const shortDate = d => d ? new Date(d.length === 10 ? d + 'T12:00' : d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';

/* ---------------- views ---------------- */

const views = { today, orders, inventory, vendors, requests, setup };

function route() {
  if (!S.ready) return;
  const name = location.hash.slice(1);
  const v = views[name] ? name : 'today';
  document.querySelectorAll('#nav a').forEach(a => a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  app.innerHTML = views[v]();
  labelCells();
}

// Phone layout: each table cell shows its column name beside the value
function labelCells() {
  for (const t of app.querySelectorAll('table.stack')) {
    const heads = [...t.tHead.rows[0].cells].map(c => c.textContent);
    for (const r of t.tBodies[0].rows) [...r.cells].forEach((c, i) => { if (c.colSpan === 1) c.dataset.l = heads[i] || ''; });
  }
}


function today() {
  const now = Date.now();
  const newOrders = S.orders.filter(o => o.status === 'new');
  const toPack = S.orders.filter(o => o.status === 'new' || o.status === 'packing');
  const week = S.orders.filter(o => o.status !== 'cancelled' && now - new Date(o.created_at) < 7 * DAY);
  const low = S.products.filter(p => p.active !== false && isLow(p)).sort((a, b) => daysLeft(a) - daysLeft(b));
  const onTheWay = S.requests.filter(r => r.status === 'sent' || r.status === 'confirmed');
  const ready = S.vendors.filter(v => v.active !== false).map(v => ({ v, items: suggestFor(v) })).filter(x => x.items.length);
  const h = new Date().getHours();
  const hello = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';

  // last 14 days of orders, by local day
  const days = [...Array(14)].map((_, i) => {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 13 + i);
    const next = +d + DAY;
    return { d, n: S.orders.filter(o => { const t = +new Date(o.created_at); return t >= +d && t < next && o.status !== 'cancelled'; }).length };
  });
  const maxDay = Math.max(1, ...days.map(x => x.n));

  const byCat = CATS.map(c => ({ c, n: week.flatMap(o => o.items).filter(i => prod(i.product_id)?.category === c).reduce((s, i) => s + i.quantity, 0) }));
  const maxCat = Math.max(1, ...byCat.map(x => x.n));

  return `
  <section class="hero"><div class="hero-in">
    <div>
      <p class="eyebrow">${hello}, ${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
      <h1>${newOrders.length ? `<em>${newOrders.length}</em> new order${newOrders.length > 1 ? 's' : ''} ready to pack` : 'All caught up'}</h1>
      <p class="sub">${low.length ? `${low.length} product${low.length > 1 ? 's are' : ' is'} running low and ${ready.length} vendor${ready.length === 1 ? '' : 's'} need a restock email.` : 'Stock looks healthy across every vendor.'}</p>
      <div class="kpis">
        <div class="kpi"><b>${newOrders.length}</b><span>New orders</span></div>
        <div class="kpi"><b>${money(week.reduce((s, o) => s + Number(o.total), 0))}</b><span>Sales, last 7 days</span></div>
        <div class="kpi ${low.length ? 'alert' : ''}"><b>${low.length}</b><span>Running low</span></div>
        <div class="kpi"><b>${onTheWay.length}</b><span>Restocks on the way</span></div>
      </div>
    </div>
  </div></section>

  <div class="grid">
    <div class="card c8 chart">
      <h2>Orders, last 14 days <span class="muted small">${week.length} this week</span></h2>
      <div class="days">${days.map((x, i) => `<div class="day ${i === 13 ? 'today' : ''}" title="${x.n} orders"><em>${x.n}</em><i style="height:${x.n / maxDay * 100}%"></i><small>${i === 13 ? 'Today' : x.d.toLocaleDateString(undefined, { weekday: 'narrow' })}</small></div>`).join('')}</div>
    </div>
    <div class="card c4">
      <h2>Running low <a class="small" href="#inventory">All stock</a></h2>
      ${low.length ? `<ul class="list">${low.slice(0, 6).map(p => `<li><span><span class="t">${esc(p.name)}</span><br><span class="muted small">${p.stock} left · ${isFinite(daysLeft(p)) ? `about ${Math.floor(daysLeft(p))} days` : 'no recent sales'}</span></span><span class="tag low">Low</span></li>`).join('')}</ul>` : '<p class="empty">Nothing low right now.</p>'}
    </div>
    <div class="card c4">
      <h2>Units sold this week</h2>
      <div class="rows">${byCat.map(x => `<div class="row"><span>${esc(x.c)}</span><span class="track"><i style="width:${x.n / maxCat * 100}%"></i></span><span>${x.n}</span></div>`).join('')}</div>
    </div>
    <div class="card c4">
      <h2>To pack <a class="small" href="#orders">All orders</a></h2>
      ${toPack.length ? `<ul class="list">${toPack.slice(0, 6).map(o => `<li><span><span class="t">${esc(o.order_number)} · ${esc(o.customer_name)}</span><br><span class="muted small">${(n => n + (n === 1 ? ' item' : ' items'))(o.items.reduce((s, i) => s + i.quantity, 0))} · ${ago(o.created_at)}</span></span>
        ${o.status === 'new' ? `<button class="soft" data-act="advance" data-id="${esc(o.id)}">Start packing</button>` : `<button data-act="ship" data-id="${esc(o.id)}">Ship</button>`}</li>`).join('')}</ul>` : '<p class="empty">Every order is out the door.</p>'}
    </div>
    <div class="card c4">
      <h2>Restock emails ready</h2>
      ${ready.length ? `<ul class="list">${ready.map(x => `<li><span><span class="t">${esc(x.v.name)}</span><br><span class="muted small">${x.items.length} product${x.items.length > 1 ? 's' : ''}, ${x.items.reduce((s, i) => s + i.qty, 0)} units</span></span></li>`).join('')}</ul>
        <p><button data-act="draft-all">Draft these emails</button></p>` : '<p class="empty">No vendor needs an email today.</p>'}
    </div>
  </div>`;
}

function orders() {
  const q = (S.q.orders || '').toLowerCase(), st = S.q.ostatus || '';
  const list = S.orders.filter(o => (!st || o.status === st) &&
    (!q || [o.order_number, o.customer_name, o.customer_email, ...o.items.map(i => i.title)].join(' ').toLowerCase().includes(q)));
  return `
  <div class="page-head"><div><h1>Orders</h1><p>New Shopify orders land here on their own. Shipping one here marks it fulfilled in Shopify and emails the customer their tracking.</p></div></div>
  <div class="card">
    <div class="tools">
      <input id="f-orders" type="search" placeholder="Search name, order # or product" value="${esc(S.q.orders || '')}" aria-label="Search orders">
      <select id="f-ostatus" aria-label="Status">${['', 'new', 'packing', 'shipped', 'cancelled'].map(s => `<option value="${s}" ${s === st ? 'selected' : ''}>${s ? s[0].toUpperCase() + s.slice(1) : 'All statuses'}</option>`).join('')}</select>
    </div>
    <div class="tablewrap"><table class="stack">
      <thead><tr><th>Order</th><th>Customer</th><th>Items</th><th class="num">Total</th><th>Placed</th><th>Status</th></tr></thead>
      <tbody>${list.slice(0, 200).map(o => `<tr>
        <td><b>${esc(o.order_number)}</b></td>
        <td>${esc(o.customer_name)}<br><span class="muted small">${esc(o.customer_email)}</span></td>
        <td class="small">${o.items.map(i => `${i.quantity} × ${esc(i.title)}`).join('<br>')}</td>
        <td class="num">${money(o.total)}</td>
        <td>${ago(o.created_at)}</td>
        <td>${o.status === 'shipped' || o.status === 'cancelled' ? `<span class="tag ${o.status}">${o.status}</span>${o.tracking_number ? `<div class="track-info">${esc(o.tracking_company || '')} ${o.tracking_url ? `<a href="${esc(o.tracking_url)}" target="_blank" rel="noopener">${esc(o.tracking_number)}</a>` : esc(o.tracking_number)}</div>` : ''}`
          : `<div class="tools"><select data-act="ostatus" data-id="${esc(o.id)}" aria-label="Status for ${esc(o.order_number)}">${['new', 'packing'].map(s => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}</select><button class="soft" data-act="ship" data-id="${esc(o.id)}">Ship</button></div>`}</td>
      </tr>`).join('') || '<tr><td colspan="6" class="empty">No orders match.</td></tr>'}</tbody>
    </table></div>
  </div><div style="height:40px"></div>`;
}

function inventory() {
  const q = (S.q.inv || '').toLowerCase(), cat = S.q.cat || '', lowOnly = S.q.lowOnly;
  const list = S.products.filter(p => (!cat || p.category === cat) && (!lowOnly || isLow(p)) &&
    (!q || (p.name + ' ' + p.sku).toLowerCase().includes(q)));
  // group variants under their product
  const groups = new Map();
  for (const p of list) { const t = p.product_title || p.name; if (!groups.has(t)) groups.set(t, []); groups.get(t).push(p); }
  const filtering = !!(q || lowOnly);

  const row = (p, child) => {
    const dl = daysLeft(p);
    return `<tr class="${isLow(p) ? 'lowrow' : ''} ${child ? 'child' : ''}">
      <td><b>${esc(child ? p.variant_title : p.name)}</b><br><span class="muted small">${esc(p.sku || 'No SKU')}${p.is_kit ? ' · kit' : ''}</span></td>
      <td>${esc(p.category)}</td>
      <td>${p.is_kit ? '<span class="muted">Built from parts</span>' : esc(vend(p.vendor_id)?.name || 'None')}</td>
      <td>${p.is_kit ? `<b>${p.stock}</b> <span class="muted small">can build</span>` : `<span class="step"><button data-act="stock" data-id="${esc(p.id)}" data-d="-1" aria-label="One less">−</button><input data-act="stockset" data-id="${esc(p.id)}" type="number" min="0" value="${p.stock}" aria-label="Stock for ${esc(p.name)}"><button data-act="stock" data-id="${esc(p.id)}" data-d="1" aria-label="One more">+</button></span>`}</td>
      <td class="num">${p.on_order || ''}</td>
      <td class="num">${sold(p.id, 7)}</td>
      <td class="num">${p.is_kit ? '' : isFinite(dl) ? Math.floor(dl) : '—'} ${isLow(p) ? '<span class="tag low">Low</span>' : ''}</td>
      <td><button class="ghost" data-act="edit-product" data-id="${esc(p.id)}">Edit</button></td>
    </tr>`;
  };

  const body = [...groups].map(([title, vs]) => {
    if (vs.length === 1) return row(vs[0], false);
    const open = filtering || S.open[title];
    const low = vs.filter(isLow).length;
    const total = vs.reduce((n, p) => n + p.stock, 0);
    return `<tr class="group">
      <td colspan="8"><button class="grp" data-act="toggle" data-id="${esc(title)}" aria-expanded="${!!open}">
        <span class="chev">${open ? '−' : '+'}</span><b>${esc(title)}</b>
        <span class="muted small">${vs.length} variants · ${total} in stock · ${vs.reduce((n, p) => n + sold(p.id, 7), 0)} sold this week</span>
        ${low ? `<span class="tag low">${low} low</span>` : ''}</button></td></tr>` + (open ? vs.map(p => row(p, true)).join('') : '');
  }).join('');

  return `
  <div class="page-head"><div><h1>Inventory</h1><p>Every length, density and shade is tracked on its own. Stock comes from Shopify, and changes here are sent back to it.</p></div>
    <button data-act="add-product">Add product</button></div>
  <div class="card">
    <div class="tools">
      <input id="f-inv" type="search" placeholder="Search product or SKU" value="${esc(S.q.inv || '')}" aria-label="Search products">
      <select id="f-cat" aria-label="Category"><option value="">All categories</option>${[...new Set([...CATS, ...S.products.map(p => p.category)])].map(c => `<option ${c === cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <label class="check"><input id="f-low" type="checkbox" ${lowOnly ? 'checked' : ''}> Running low only</label>
    </div>
    <div class="tablewrap"><table class="stack">
      <thead><tr><th>Product</th><th>Category</th><th>Vendor</th><th>In stock</th><th class="num">On order</th><th class="num">Used 7d</th><th class="num">Days left</th><th></th></tr></thead>
      <tbody>${body || '<tr><td colspan="8" class="empty">No products match.</td></tr>'}</tbody>
    </table></div>
  </div><div style="height:40px"></div>`;
}

function vendors() {
  return `
  <div class="page-head"><div><h1>Vendors</h1><p>Lead time is how many days a vendor needs from our email to stock on the shelf.</p></div>
    <button data-act="add-vendor">Add vendor</button></div>
  <div class="vgrid">${S.vendors.map(v => {
    const items = suggestFor(v);
    const count = S.products.filter(p => p.vendor_id === v.id).length;
    return `<div class="card vcard">
      <h3>${esc(v.name)}</h3>
      <div class="muted small">${esc(v.contact_name || '')}${v.contact_name ? ' · ' : ''}${esc(v.email)}</div>
      <div class="small" style="margin-top:8px">${count} products · ${v.lead_time_days} day lead time</div>
      ${v.notes ? `<div class="small muted" style="margin-top:4px">${esc(v.notes)}</div>` : ''}
      <div class="need ${items.length ? '' : 'none'}">${items.length ? `Needs ${items.reduce((s, i) => s + i.qty, 0)} units across ${items.length} product${items.length > 1 ? 's' : ''}` : 'Fully stocked'}</div>
      <div class="tools">${items.length ? `<button data-act="draft-one" data-id="${esc(v.id)}">Draft email</button>` : ''}<button class="soft" data-act="edit-vendor" data-id="${esc(v.id)}">Edit</button></div>
    </div>`; }).join('')}</div>`;
}

function requests() {
  return `
  <div class="page-head"><div><h1>Restock emails</h1><p>Drafts are worked out from recent sales, lead times and what's already on order. Open one to edit before it goes out.</p></div>
    <button data-act="draft-all">Draft this week's emails</button></div>
  <div class="card">
    <div class="tablewrap"><table class="stack">
      <thead><tr><th>Vendor</th><th>Items</th><th>Needed by</th><th>Status</th><th></th></tr></thead>
      <tbody>${S.requests.map(r => `<tr>
        <td><b>${esc(vend(r.vendor_id)?.name || 'Vendor removed')}</b><br><span class="muted small">${r.sent_at ? 'Sent ' + ago(r.sent_at) : 'Created ' + ago(r.created_at)}</span></td>
        <td class="small">${r.items.map(i => `${i.qty} × ${esc(i.name)}`).join('<br>')}</td>
        <td>${shortDate(r.needed_by)}</td>
        <td><span class="tag ${esc(r.status)}">${esc(r.status)}</span></td>
        <td><div class="tools" style="justify-content:end">
          ${r.status === 'draft' ? `<button data-act="open-req" data-id="${esc(r.id)}">Review & send</button>` : `<button class="ghost" data-act="open-req" data-id="${esc(r.id)}">View</button>`}
          ${r.status === 'sent' ? `<button class="soft" data-act="confirm-req" data-id="${esc(r.id)}">Vendor confirmed</button>` : ''}
          ${r.status === 'sent' || r.status === 'confirmed' ? `<button class="soft" data-act="receive-req" data-id="${esc(r.id)}">Received</button>` : ''}
        </div></td>
      </tr>`).join('') || '<tr><td colspan="5" class="empty">No restock emails yet.</td></tr>'}</tbody>
    </table></div>
  </div><div style="height:40px"></div>`;
}

function setup() {
  const synced = S.lastSync;
  const steps = [
    [S.live, 'Connect Supabase', `Create a free project at <a href="https://supabase.com/dashboard" target="_blank" rel="noopener">supabase.com</a>, run <code>supabase/schema.sql</code> in the SQL editor, then paste the project URL and anon key into <code>config.js</code>. Add each team login under Authentication › Users.`],
    [S.live && S.products.some(p => p.shopify_variant_id), 'Connect Shopify', `In the <a href="https://dev.shopify.com/dashboard" target="_blank" rel="noopener">Shopify Dev Dashboard</a>, create an app for the store with the scopes listed in <code>supabase/functions/shopify</code>, install it, and save its Client ID and secret as Supabase secrets. Deploy the <code>shopify</code> and <code>shopify-webhook</code> functions, then use the two buttons below.
      ${S.live ? `<span class="tools" style="margin-top:10px"><button data-act="sync">Sync with Shopify now</button><button class="soft" data-act="webhooks">Connect live updates</button></span>` : ''}
      ${synced ? `<span class="small ${synced.ok ? 'muted' : ''}" style="display:block;margin-top:8px">${synced.ok ? 'Last sync' : 'Last problem'} ${ago(synced.created_at)}: ${esc(synced.message)}</span>` : ''}`],
    [false, 'Turn on vendor emails', `Create a <a href="https://resend.com" target="_blank" rel="noopener">Resend</a> account, verify the sending domain, and set <code>RESEND_API_KEY</code>, <code>FROM_EMAIL</code> and <code>TEAM_EMAIL</code> as Supabase secrets. Deploy <code>supabase/functions/vendor-digest</code>.`],
    [false, 'Schedule the nightly sync and morning emails', `Paste the cron snippet from the README into the SQL editor. The nightly sync catches any order or stock change a webhook missed.`],
    [location.hostname.endsWith('github.io'), 'Host on GitHub Pages', `Push this folder to a GitHub repo, then Settings › Pages › Deploy from branch. Moving later is just copying the same files.`],
  ];
  return `
  <div class="page-head"><div><h1>Setup</h1><p>Five steps from demo data to a live back office that runs on its own.</p></div>
    ${S.user ? '<button class="soft" data-act="signout">Sign out</button>' : ''}</div>
  <ol class="steps">${steps.map(([done, t, d]) => `<li class="${done ? 'done' : ''}"><h3>${t}</h3><p>${d}</p></li>`).join('')}</ol>`;
}

function renderLogin() {
  app.innerHTML = `<div class="card login"><h1>Welcome back</h1><p class="muted">Sign in to the ${esc(CFG.BRAND)} back office.</p>
    <form id="login"><label>Email<input id="l-email" type="email" autocomplete="username" required></label>
    <label>Password<input id="l-pass" type="password" autocomplete="current-password" required></label>
    <p id="l-err" class="err" role="alert" hidden></p>
    <button type="submit">Sign in</button></form>
    <p class="muted small">Need a login or forgot your password? Ask your ${esc(CFG.BRAND)} admin.</p></div>`;
  $('#login').addEventListener('submit', async e => {
    e.preventDefault();
    const b = e.submitter || $('#login button'), err = $('#l-err');
    b.disabled = true; err.hidden = true;
    const { error } = await S.sb.auth.signInWithPassword({ email: $('#l-email').value.trim(), password: $('#l-pass').value });
    if (!error) return boot();
    err.textContent = /invalid/i.test(error.message) ? 'That email or password is not right.' : error.message;
    err.hidden = false; b.disabled = false;
  });
}

function renderOffline() {
  app.innerHTML = `<div class="card login"><h1>Can't reach sign-in</h1><p class="muted">Check your connection, then try again.</p><button id="retry">Try again</button></div>`;
  $('#retry').addEventListener('click', () => location.reload());
}

async function signOut() {
  await S.sb.auth.signOut({ scope: 'local' });
  location.reload();
}

function accountModal() {
  openModal('Your account', `<p class="muted small">Signed in as ${esc(S.user.email)}</p>
    <form id="aform" class="form">
      <label class="full">New password<input id="a-pass" type="password" autocomplete="new-password" minlength="10" required></label>
      <label class="full">Type it again<input id="a-pass2" type="password" autocomplete="new-password" minlength="10" required></label>
      <p id="a-err" class="err full" role="alert" hidden></p>
      <div class="full tools"><button type="submit">Change password</button><button type="button" class="soft" id="a-out">Sign out</button></div>
    </form>`);
  $('#a-out').addEventListener('click', signOut);
  $('#aform').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('#a-err'), pass = $('#a-pass').value;
    const fail = m => { err.textContent = m; err.hidden = false; };
    if (pass !== $('#a-pass2').value) return fail('The two passwords do not match.');
    const { error } = await S.sb.auth.updateUser({ password: pass });
    if (error) return fail(error.message);
    closeModal(); toast('Password changed');
  });
}

/* ---------------- modal, toast ---------------- */

const modal = $('#modal');
function openModal(title, html) {
  $('#m-title').textContent = title;
  $('#m-body').innerHTML = html;
  modal.hidden = false;
  modal.querySelector('input,textarea,select,button:not(.x)')?.focus();
}
const closeModal = () => { modal.hidden = true; };
$('#m-close').addEventListener('click', closeModal);
modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) closeModal(); });

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3200);
}

function productForm(p = {}) {
  openModal(p.id ? 'Edit product' : 'Add product', `<form id="pform" class="form">
    <label class="full">Name${p.shopify_variant_id ? ' (from Shopify)' : ''}<input name="name" required value="${esc(p.name)}"></label>
    <label>SKU (same as Shopify)<input name="sku" required value="${esc(p.sku)}"></label>
    <label>Category<select name="category">${CATS.map(c => `<option ${c === p.category ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    <label>Vendor<select name="vendor_id"><option value="">None</option>${S.vendors.map(v => `<option value="${esc(v.id)}" ${v.id === p.vendor_id ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>
    <label>Price<input name="price" type="number" step="0.01" min="0" value="${p.price ?? ''}"></label>
    <label>Unit cost<input name="unit_cost" type="number" step="0.01" min="0" value="${p.unit_cost ?? ''}"></label>
    <label>In stock${p.is_kit ? ' (set by its parts)' : ''}<input name="stock" type="number" min="0" value="${p.stock ?? 0}" ${p.is_kit ? 'readonly' : ''}></label>
    <label>Never go below<input name="reorder_point" type="number" min="0" value="${p.reorder_point ?? 5}"></label>
    <label>Each restock covers (days)<input name="cover_days" type="number" min="1" value="${p.cover_days ?? 7}"></label>
    <label class="check full"><input id="p-kit" name="is_kit" type="checkbox" ${p.is_kit ? 'checked' : ''}> This is a kit built from other products</label>
    <div class="full parts" id="p-parts" ${p.is_kit ? '' : 'hidden'}>
      <b class="small">What goes in each kit</b>
      <div id="p-rows"></div>
      <div><button type="button" class="soft" id="p-addpart">Add item</button></div>
    </div>
    <div class="full tools"><button type="submit">Save</button><button type="button" class="soft" data-close>Cancel</button></div>
  </form>`);
  const opts = sel => S.products.filter(x => !x.is_kit && x.id !== p.id).map(x => `<option value="${esc(x.id)}" ${x.id === sel ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  const addPart = (k = {}) => $('#p-rows').insertAdjacentHTML('beforeend', `<div class="part"><select aria-label="Item">${opts(k.component_id)}</select><input type="number" min="1" value="${k.qty || 1}" aria-label="Quantity"><button type="button" class="soft" data-rm aria-label="Remove">×</button></div>`);
  (p.id ? partsOf(p.id) : []).forEach(addPart);
  $('#p-addpart').addEventListener('click', () => addPart());
  $('#p-rows').addEventListener('click', e => e.target.closest('[data-rm]')?.parentElement.remove());
  $('#p-kit').addEventListener('change', e => { $('#p-parts').hidden = !e.target.checked; if (e.target.checked && !$('#p-rows').children.length) addPart(); });
  $('#pform').addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const isKit = $('#p-kit').checked;
    const row = { name: f.name, sku: f.sku, category: f.category, vendor_id: isKit ? null : f.vendor_id || null, price: +f.price || 0, unit_cost: +f.unit_cost || 0,
      reorder_point: +f.reorder_point, cover_days: +f.cover_days, is_kit: isKit };
    if (!p.shopify_variant_id) row.product_title = f.name;
    // Stock is changed through Shopify, so an edited count becomes an adjustment
    const saved = p.id ? (await api.update('products', p.id, row)) && p : await api.insert('products', { on_order: 0, active: true, stock: 0, ...row });
    if (!saved) return;
    if (!isKit && +f.stock !== saved.stock && !(await api.adjust(saved, +f.stock - saved.stock))) return;
    const parts = isKit ? [...$('#p-rows').children].map(r => ({ component_id: r.children[0].value, qty: Math.max(1, +r.children[1].value || 1) }))
      .filter((x, i, a) => x.component_id && a.findIndex(y => y.component_id === x.component_id) === i) : [];
    if ((isKit || partsOf(saved.id).length) && !(await api.saveKit(saved, parts))) return;
    closeModal(); route(); toast('Saved');
  });
}

function shipForm(o) {
  openModal(`Ship ${o.order_number}`, `<form id="sform" class="form">
    <p class="full muted small" style="margin:0">${esc(o.customer_name)} · ${o.items.map(i => `${i.quantity} × ${esc(i.title)}`).join(', ')}</p>
    <label>Carrier<select id="s-co" name="company">${['USPS', 'UPS', 'FedEx', 'DHL Express', 'Other'].map(c => `<option>${c}</option>`).join('')}</select></label>
    <label>Tracking number<input id="s-num" name="number" autocomplete="off"></label>
    <label class="full">Tracking link (only for carriers Shopify doesn't know)<input id="s-url" name="url" type="url"></label>
    <label class="check full"><input id="s-notify" name="notify" type="checkbox" checked> Email the customer their tracking</label>
    <div class="full tools"><button type="submit">Mark shipped</button><button type="button" class="soft" data-close>Cancel</button></div>
  </form>`);
  $('#sform').addEventListener('submit', async e => {
    e.preventDefault();
    const b = e.submitter; b.disabled = true;
    const t = { company: $('#s-co').value, number: $('#s-num').value.trim(), url: $('#s-url').value.trim(), notify: $('#s-notify').checked };
    if (await api.fulfill(o, t)) { closeModal(); route(); toast(S.live ? 'Shipped in Shopify' : 'Marked shipped (demo, nothing sent)'); }
    else b.disabled = false;
  });
}

function vendorForm(v = {}) {
  openModal(v.id ? 'Edit vendor' : 'Add vendor', `<form id="vform" class="form">
    <label class="full">Company<input name="name" required value="${esc(v.name)}"></label>
    <label>Contact name<input name="contact_name" value="${esc(v.contact_name)}"></label>
    <label>Order email<input name="email" type="email" required value="${esc(v.email)}"></label>
    <label>Phone<input name="phone" value="${esc(v.phone)}"></label>
    <label>Lead time (days)<input name="lead_time_days" type="number" min="1" value="${v.lead_time_days ?? 5}"></label>
    <label class="full">Notes<input name="notes" value="${esc(v.notes)}"></label>
    <div class="full tools"><button type="submit">Save</button><button type="button" class="soft" data-close>Cancel</button></div>
  </form>`);
  $('#vform').addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const row = { ...f, lead_time_days: +f.lead_time_days };
    const ok = v.id ? await api.update('vendors', v.id, row) : await api.insert('vendors', { active: true, ...row });
    if (ok) { closeModal(); route(); toast('Saved'); }
  });
}

function requestModal(r) {
  const v = vend(r.vendor_id) || {};
  const draft = r.status === 'draft';
  openModal(draft ? `Email to ${v.name}` : `${v.name}, ${r.status}`, `
    <p class="muted small">To ${esc(v.email)}${S.live ? '' : ' · demo mode, nothing is actually emailed'}</p>
    <div class="form">
      ${draft ? `<div class="full parts"><b class="small">Quantities (the message updates as you change these)</b>
        ${r.items.map((i, n) => `<div class="part"><span>${esc(i.name)}</span><input type="number" min="0" data-q="${n}" value="${i.qty}" aria-label="Quantity for ${esc(i.name)}"></div>`).join('')}</div>` : ''}
      <label class="full">Subject<input id="r-subj" value="${esc(r.email_subject)}" ${draft ? '' : 'readonly'}></label>
      <label class="full">Message<textarea id="r-body" ${draft ? '' : 'readonly'}>${esc(r.email_body)}</textarea></label>
      <div class="full tools">
        ${draft ? '<button id="r-send">Send to vendor</button><button class="soft" id="r-save">Save draft</button>' : ''}
        <button class="soft" id="r-copy">Copy text</button>
      </div>
    </div>`);
  // Quantities, message and what gets added to stock on delivery always match
  const items = r.items.map(i => ({ ...i }));
  const fields = () => ({ email_subject: $('#r-subj').value, email_body: $('#r-body').value, items: items.filter(i => i.qty > 0) });
  $('#r-copy').addEventListener('click', () => navigator.clipboard.writeText(`${$('#r-subj').value}\n\n${$('#r-body').value}`).then(() => toast('Copied'), () => toast('Copy was blocked, select the text instead')));
  if (!draft) return;
  const lineEnd = i => ` x ${i.name} (SKU ${i.sku})`;
  const qtyInputs = [...modal.querySelectorAll('[data-q]')];
  qtyInputs.forEach(el => el.addEventListener('input', () => {
    const i = items[+el.dataset.q], body = $('#r-body');
    i.qty = Math.max(0, Math.floor(+el.value || 0));
    body.value = body.value.split('\n').map(l => l.endsWith(lineEnd(i)) ? `  - ${i.qty}${lineEnd(i)}` : l).join('\n');
  }));
  $('#r-body').addEventListener('input', e => {
    const lines = e.target.value.split('\n');
    items.forEach((i, n) => {
      const m = lines.find(l => l.endsWith(lineEnd(i)))?.match(/^\s*-\s*(\d+) x /);
      if (m) { i.qty = +m[1]; qtyInputs[n].value = i.qty; }
    });
  });
  $('#r-save').addEventListener('click', async () => { if (await api.update('supply_requests', r.id, fields())) { closeModal(); route(); toast('Draft saved'); } });
  $('#r-send').addEventListener('click', async e => {
    if (!fields().items.length) return toast('Every quantity is 0, nothing to send');
    // Leave out lines set to 0
    $('#r-body').value = $('#r-body').value.split('\n').filter(l => !items.some(i => !i.qty && l.endsWith(lineEnd(i)))).join('\n');
    e.target.disabled = true;
    if (!(await api.update('supply_requests', r.id, fields()))) return (e.target.disabled = false);
    if (await api.send(r)) { closeModal(); route(); toast(S.live ? `Sent to ${v.name}` : 'Marked sent (demo, no email went out)'); }
    else e.target.disabled = false;
  });
}

/* ---------------- events ---------------- */

$('#account').addEventListener('click', accountModal);
$('#signout').addEventListener('click', signOut);

modal.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeModal(); });

app.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]');
  if (!b || b.tagName === 'SELECT' || b.tagName === 'INPUT') return;
  const id = b.dataset.id;
  switch (b.dataset.act) {
    case 'advance': if (await api.update('orders', id, { status: 'packing' })) route(); break;
    case 'ship': shipForm(S.orders.find(x => x.id === id)); break;
    case 'toggle': S.open[id] = !S.open[id]; route(); break;
    case 'sync': {
      b.disabled = true;
      const r = await api.shopify({ action: 'sync' });
      if (r) { route(); toast(`Synced ${r.variants} variants and ${r.orders} recent orders`); } else b.disabled = false;
      break;
    }
    case 'webhooks': {
      b.disabled = true;
      const r = await api.shopify({ action: 'register_webhooks' });
      if (r) toast(r.results.every(x => x.ok) ? 'Shopify will now send orders and stock changes here' : 'Some webhooks failed: ' + r.results.filter(x => !x.ok).map(x => x.error).join('; '));
      b.disabled = false;
      break;
    }
    case 'stock': {
      const p = prod(id);
      if (p.stock + +b.dataset.d >= 0 && await api.adjust(p, +b.dataset.d)) route();
      break;
    }
    case 'draft-all': {
      b.disabled = true;
      const have = new Set(S.requests.filter(r => r.status === 'draft').map(r => r.vendor_id));
      let n = 0;
      for (const v of S.vendors.filter(v => v.active !== false && !have.has(v.id))) if (await draftFor(v)) n++;
      toast(n ? `${n} draft${n > 1 ? 's' : ''} ready to review` : 'Drafts are already waiting for you');
      location.hash === '#requests' ? route() : (location.hash = 'requests');
      break;
    }
    case 'draft-one': {
      const r = S.requests.find(r => r.status === 'draft' && r.vendor_id === id) || await draftFor(vend(id));
      if (r) requestModal(r);
      break;
    }
    case 'open-req': requestModal(S.requests.find(r => r.id === id)); break;
    case 'confirm-req': if (await api.update('supply_requests', id, { status: 'confirmed' })) route(); break;
    case 'receive-req': if (await api.receive(S.requests.find(r => r.id === id))) { route(); toast('Stock updated'); } break;
    case 'add-product': productForm(); break;
    case 'edit-product': productForm(prod(id)); break;
    case 'add-vendor': vendorForm(); break;
    case 'edit-vendor': vendorForm(vend(id)); break;
    case 'signout': signOut(); break;
  }
});

app.addEventListener('change', async e => {
  const t = e.target, id = t.dataset.id;
  if (t.dataset.act === 'ostatus') { if (await api.update('orders', id, { status: t.value })) route(); }
  else if (t.dataset.act === 'stockset') { const p = prod(id); if (await api.adjust(p, Math.max(0, +t.value || 0) - p.stock)) route(); }
  else if (t.id === 'f-ostatus') { S.q.ostatus = t.value; route(); }
  else if (t.id === 'f-cat') { S.q.cat = t.value; route(); }
  else if (t.id === 'f-low') { S.q.lowOnly = t.checked; route(); }
});

app.addEventListener('input', e => {
  const t = e.target;
  const key = { 'f-orders': 'orders', 'f-inv': 'inv' }[t.id];
  if (!key) return;
  S.q[key] = t.value;
  const pos = t.selectionStart;
  route();
  const n = document.getElementById(t.id);
  n.focus(); n.setSelectionRange(pos, pos);
});

addEventListener('hashchange', () => { closeModal(); route(); scrollTo(0, 0); });
boot();
}
