// Sample data for demo mode (used when config.js has no Supabase keys).
// Same shape as the Supabase tables in supabase/schema.sql.
export const vendors = [
  { id: 'v1', name: 'Silk Strand Hair Co.', contact_name: 'Mei', email: 'orders@silkstrand.example', phone: '', lead_time_days: 7, notes: 'Raw & HD lace wigs. Min order 5 units.', active: true },
  { id: 'v2', name: 'Glow Lab Cosmetics', contact_name: 'Tasha', email: 'wholesale@glowlab.example', phone: '', lead_time_days: 4, notes: 'Lip, brow and edge products.', active: true },
  { id: 'v3', name: 'Pure Roots Care', contact_name: 'Andre', email: 'hello@pureroots.example', phone: '', lead_time_days: 5, notes: 'Shampoo, conditioner, wig care.', active: true },
  { id: 'v4', name: 'Pretty Pack Supply', contact_name: 'Lena', email: 'sales@prettypack.example', phone: '', lead_time_days: 3, notes: 'Boxes, satin bags, tools, kit inserts.', active: true },
];

export const products = [
  // Wigs: one row per variant (length / density), grouped by product_title
  { id: 'p1a', sku: 'WIG-BW-22-180', product_title: 'Body Wave HD Lace', variant_title: '22" / 180%', category: 'Wigs', vendor_id: 'v1', price: 289, unit_cost: 120, stock: 4, on_order: 0, reorder_point: 2, cover_days: 14 },
  { id: 'p1b', sku: 'WIG-BW-22-250', product_title: 'Body Wave HD Lace', variant_title: '22" / 250%', category: 'Wigs', vendor_id: 'v1', price: 329, unit_cost: 140, stock: 2, on_order: 0, reorder_point: 2, cover_days: 14 },
  { id: 'p1c', sku: 'WIG-BW-26-180', product_title: 'Body Wave HD Lace', variant_title: '26" / 180%', category: 'Wigs', vendor_id: 'v1', price: 349, unit_cost: 150, stock: 5, on_order: 0, reorder_point: 2, cover_days: 14 },
  { id: 'p2a', sku: 'WIG-ST-14', product_title: 'Silky Straight Bob', variant_title: '14"', category: 'Wigs', vendor_id: 'v1', price: 179, unit_cost: 70, stock: 8, on_order: 0, reorder_point: 2, cover_days: 14 },
  { id: 'p2b', sku: 'WIG-ST-18', product_title: 'Silky Straight Bob', variant_title: '18"', category: 'Wigs', vendor_id: 'v1', price: 199, unit_cost: 80, stock: 6, on_order: 4, reorder_point: 2, cover_days: 14 },
  { id: 'p3a', sku: 'WIG-DW-24', product_title: 'Deep Wave Glueless', variant_title: '24"', category: 'Wigs', vendor_id: 'v1', price: 309, unit_cost: 130, stock: 3, on_order: 0, reorder_point: 2, cover_days: 14 },
  { id: 'p3b', sku: 'WIG-DW-26', product_title: 'Deep Wave Glueless', variant_title: '26"', category: 'Wigs', vendor_id: 'v1', price: 329, unit_cost: 140, stock: 1, on_order: 0, reorder_point: 2, cover_days: 14 },
  { id: 'p4',  sku: 'WIG-KC-14', product_title: 'Kinky Curly Unit', variant_title: '14"', category: 'Wigs', vendor_id: 'v1', price: 219, unit_cost: 90, stock: 9, on_order: 0, reorder_point: 2, cover_days: 14 },
  { id: 'p5',  sku: 'MU-GLS-PNK', product_title: 'Pink Champagne Lip Gloss', category: 'Makeup', vendor_id: 'v2', price: 16, unit_cost: 4, stock: 26, on_order: 0, reorder_point: 15, cover_days: 7 },
  { id: 'p6',  sku: 'MU-BRW-DK',  product_title: 'Brow Sculpt Pomade', variant_title: 'Dark', category: 'Makeup', vendor_id: 'v2', price: 18, unit_cost: 5, stock: 40, on_order: 0, reorder_point: 10, cover_days: 7 },
  { id: 'p7',  sku: 'MU-LSH-01',  product_title: 'Fluffy Mink Lash Set', category: 'Makeup', vendor_id: 'v2', price: 14, unit_cost: 3, stock: 14, on_order: 0, reorder_point: 12, cover_days: 7 },
  { id: 'p8',  sku: 'HC-SHM-01',  product_title: 'Wig Revive Shampoo', category: 'Hair care', vendor_id: 'v3', price: 22, unit_cost: 6, stock: 18, on_order: 0, reorder_point: 8, cover_days: 7 },
  { id: 'p9',  sku: 'HC-MST-01',  product_title: 'Silk Shine Mist', category: 'Hair care', vendor_id: 'v3', price: 19, unit_cost: 5, stock: 7, on_order: 0, reorder_point: 8, cover_days: 7 },
  { id: 'p10', sku: 'HC-GEL-01',  product_title: 'Lace Melt Edge Gel', category: 'Hair care', vendor_id: 'v3', price: 15, unit_cost: 4, stock: 25, on_order: 0, reorder_point: 10, cover_days: 7 },
  { id: 'p13', sku: 'TL-BND-01',  product_title: 'Satin Edge Band', category: 'Tools & accessories', vendor_id: 'v4', price: 9, unit_cost: 2, stock: 30, on_order: 0, reorder_point: 10, cover_days: 7 },
  { id: 'p14', sku: 'TL-HED-01',  product_title: 'Canvas Mannequin Head', category: 'Tools & accessories', vendor_id: 'v4', price: 24, unit_cost: 8, stock: 4, on_order: 0, reorder_point: 4, cover_days: 7 },
  { id: 'p15', sku: 'PK-BOX-01',  product_title: 'Kit Gift Box', category: 'Tools & accessories', vendor_id: 'v4', price: 0, unit_cost: 2, stock: 20, on_order: 0, reorder_point: 10, cover_days: 7 },
  // Kits: built from components (see kitComponents), so no vendor and no reorder of their own
  { id: 'p11', sku: 'KIT-INSTALL', product_title: 'Install Day Care Kit', category: 'Care kits', vendor_id: null, price: 45, unit_cost: 14, stock: 0, on_order: 0, reorder_point: 0, cover_days: 7, is_kit: true },
  { id: 'p12', sku: 'KIT-GLAM',    product_title: 'Glam Night Beauty Kit', category: 'Care kits', vendor_id: null, price: 58, unit_cost: 19, stock: 0, on_order: 0, reorder_point: 0, cover_days: 7, is_kit: true },
].map(p => ({ active: true, is_kit: false, variant_title: null, ...p, name: p.variant_title ? `${p.product_title} / ${p.variant_title}` : p.product_title }));

export const kitComponents = [
  { kit_id: 'p11', component_id: 'p8', qty: 1 }, { kit_id: 'p11', component_id: 'p10', qty: 1 }, { kit_id: 'p11', component_id: 'p13', qty: 1 }, { kit_id: 'p11', component_id: 'p15', qty: 1 },
  { kit_id: 'p12', component_id: 'p5', qty: 1 }, { kit_id: 'p12', component_id: 'p7', qty: 1 }, { kit_id: 'p12', component_id: 'p6', qty: 1 }, { kit_id: 'p12', component_id: 'p15', qty: 1 },
];

const first = ['Aaliyah', 'Brianna', 'Keisha', 'Jasmine', 'Imani', 'Nia', 'Zoe', 'Tiana', 'Monique', 'Destiny', 'Kayla', 'Simone', 'Ebony', 'Danielle', 'Ari', 'Chantel'];
const last = ['Johnson', 'Williams', 'Brown', 'Davis', 'Moore', 'Jackson', 'Harris', 'Lewis', 'Walker', 'Carter', 'Brooks', 'Reed'];

// Deterministic so the demo looks the same on every load
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = a => a[Math.floor(rnd() * a.length)];

// weights: how often each product shows up in an order
const weight = { p1a: 2, p1b: 1, p1c: 1, p2a: 1, p2b: 1, p3a: 1, p3b: 1, p4: 1, p5: 5, p6: 2, p7: 5, p8: 3, p9: 4, p10: 2, p11: 4, p12: 2, p13: 3, p14: 1 };
const bag = Object.entries(weight).flatMap(([id, w]) => Array(w).fill(id));

export function makeOrders() {
  const out = [];
  const now = Date.now();
  let n = 1840;
  for (let d = 13; d >= 0; d--) {
    const count = 3 + Math.floor(rnd() * 5) + (d < 3 ? 2 : 0);
    for (let k = 0; k < count; k++) {
      const at = new Date(now - d * 864e5 - rnd() * 10 * 36e5);
      if (at > now) continue;
      const lines = 1 + Math.floor(rnd() * 3);
      const items = [];
      for (let l = 0; l < lines; l++) {
        const id = pick(bag), p = products.find(x => x.id === id);
        const ex = items.find(i => i.product_id === p.id);
        if (ex) ex.quantity++;
        else items.push({ product_id: p.id, sku: p.sku, title: p.name, quantity: 1, price: p.price });
      }
      const name = `${pick(first)} ${pick(last)}`;
      out.push({
        id: 'o' + n, order_number: '#' + n++, customer_name: name,
        customer_email: name.toLowerCase().replace(' ', '.') + '@mail.example',
        total: items.reduce((s, i) => s + i.price * i.quantity, 0),
        ...(d > 2 ? { tracking_company: 'USPS', tracking_number: '9400' + String(n).padStart(18, '1') } : {}),
        status: d > 2 ? 'shipped' : d > 0 ? (rnd() > .4 ? 'shipped' : 'packing') : 'new',
        created_at: at.toISOString(), items,
      });
    }
  }
  return out.reverse();
}

export function makeRequests() {
  const ago = n => new Date(Date.now() - n * 864e5).toISOString();
  return [
    { id: 'r1', vendor_id: 'v2', status: 'received', needed_by: ago(6).slice(0, 10), sent_at: ago(10), created_at: ago(10),
      items: [{ product_id: 'p5', sku: 'MU-GLS-PNK', name: 'Pink Champagne Lip Gloss', qty: 30 }, { product_id: 'p7', sku: 'MU-LSH-01', name: 'Fluffy Mink Lash Set', qty: 24 }],
      email_subject: 'Outlier Hair restock request', email_body: 'Hi! Based on this week\'s orders we\'d like to restock the items listed. Could you confirm quantities and your ship date? Thank you so much! The Outlier Hair team' },
    { id: 'r2', vendor_id: 'v1', status: 'confirmed', needed_by: ago(-2).slice(0, 10), sent_at: ago(5), created_at: ago(5),
      items: [{ product_id: 'p2b', sku: 'WIG-ST-18', name: 'Silky Straight Bob / 18"', qty: 4 }],
      email_subject: 'Outlier Hair restock request', email_body: 'Hi! Based on this week\'s orders we\'d like to restock the items listed. Could you confirm quantities and your ship date? Thank you so much! The Outlier Hair team' },
  ];
}
