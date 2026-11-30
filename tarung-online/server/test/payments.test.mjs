// Uji pembayaran HTM (Midtrans tiruan) + webhook + admin.
// Server harus jalan dengan: MIDTRANS_SERVER_KEY=uji-kunci-server, MIDTRANS_API_BASE=http://localhost:8790,
// TOURNAMENT_DEV=1, TOURNAMENT_DEV_FREE kosong, ADMIN_TOKEN=uji-token-admin-panjang
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
const HTTP = 'http://localhost:8787';
const TID = 'kecil-bayar-' + Date.now().toString(36);
const KEY = 'uji-kunci-server';
const post = (path, body, headers = {}) => fetch(`${HTTP}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
const info = async (entry) => (await fetch(`${HTTP}/tournament?id=${TID}${entry ? `&entry=${entry}` : ''}`)).json();
const sign = (n) => createHash('sha512').update(`${n.order_id}${n.status_code}${n.gross_amount}${KEY}`).digest('hex');
const notif = (orderId, status, amount = '15000.00') => { const n = { order_id: orderId, status_code: status === 'settlement' ? '200' : '202', gross_amount: amount, transaction_status: status, transaction_id: 'trx-x' }; n.signature_key = sign(n); return n; };

const reg = await (await post(`/tournament/register?id=${TID}`, { profile: { name: 'PEMBAYAR' }, adult: true })).json();
assert.ok(reg.entryId && reg.payment && reg.payment.qrUrl, 'QRIS dibuat: ' + JSON.stringify(reg));
assert.equal(reg.paid, false);
const charges = await (await fetch('http://localhost:8790/_charges')).json();
const charge = charges.at(-1);
assert.equal(charge.payment_type, 'qris'); assert.equal(charge.transaction_details.gross_amount, 15000);
const orderId = charge.transaction_details.order_id;
let i = await info(reg.entryId);
assert.equal(i.registered, 0); assert.equal(i.pending, 1); assert.ok(i.you.payment.qrUrl);
assert.ok((await (await post(`/tournament/checkin?id=${TID}`, { entryId: reg.entryId })).json()).error, 'belum bayar tidak bisa check-in');

// tanda tangan palsu ditolak
const fake = notif(orderId, 'settlement'); fake.signature_key = 'palsu';
assert.equal((await post('/payments/midtrans', fake)).status, 401);
// nominal tidak cocok tidak dianggap lunas
await post('/payments/midtrans', notif(orderId, 'settlement', '1000.00'));
assert.equal((await info(reg.entryId)).you.paid, false, 'nominal salah tidak lunas');
// pembayaran sah
assert.equal((await post('/payments/midtrans', notif(orderId, 'settlement'))).status, 200);
i = await info(reg.entryId);
assert.equal(i.you.paid, true); assert.equal(i.registered, 1); assert.equal(i.you.payment, null);
assert.ok((await (await post(`/tournament/checkin?id=${TID}`, { entryId: reg.entryId })).json()).ok, 'sudah bayar bisa check-in');

// pembayaran kedaluwarsa: slot dilepas
const reg2 = await (await post(`/tournament/register?id=${TID}`, { profile: { name: 'TELAT' }, adult: true })).json();
const order2 = (await (await fetch('http://localhost:8790/_charges')).json()).at(-1).transaction_details.order_id;
await post('/payments/midtrans', notif(order2, 'expire'));
assert.equal((await info(reg2.entryId)).you, null, 'pendaftaran kedaluwarsa dihapus');

// endpoint internal & admin terlindungi
assert.equal((await post(`/tournament/paid?id=${TID}`, notif(orderId, 'settlement'))).status, 403);
assert.equal((await fetch(`${HTTP}/admin/tournament?id=${TID}`)).status, 401);
assert.equal((await fetch(`${HTTP}/admin/tournament?id=${TID}`, { headers: { Authorization: 'Bearer salah-token-yang-panjang' } })).status, 401);
const adm = await (await fetch(`${HTTP}/admin/tournament?id=${TID}`, { headers: { Authorization: 'Bearer uji-token-admin-panjang' } })).json();
assert.equal(adm.entries.length, 1); assert.equal(adm.entries[0].orderId, orderId);
console.log('Pembayaran QRIS: dibuat, tanda tangan dicek, nominal dicek, lunas -> bisa check-in, kedaluwarsa -> slot dilepas, admin terkunci: OK');
console.log('OK');
