// Pembayaran HTM lewat Midtrans (QRIS, Core API).
// Kunci rahasia: npx wrangler secret put MIDTRANS_SERVER_KEY   (sandbox dulu, lalu produksi)
// Bila dashboard menyediakan Signature Secret Key: npx wrangler secret put MIDTRANS_SIGNATURE_KEY
// Webhook (Dashboard Midtrans -> Settings -> Payment -> Notification URL): https://<server>/payments/midtrans

export const PAY_MINUTES = 15;

export function midtransEnabled(env) { return !!env.MIDTRANS_SERVER_KEY; }

function apiBase(env) {
  if (env.MIDTRANS_API_BASE) return env.MIDTRANS_API_BASE; // untuk uji coba dengan Midtrans tiruan
  return env.MIDTRANS_PRODUCTION === '1' ? 'https://api.midtrans.com' : 'https://api.sandbox.midtrans.com';
}

function authHeader(env) {
  return `Basic ${btoa(`${env.MIDTRANS_SERVER_KEY}:`)}`;
}

// order_id: UFN.<id turnamen>.<8 huruf>  (karakter titik diizinkan Midtrans)
export const makeOrderId = (tournamentId, entryId) => `UFN.${tournamentId}.${entryId.slice(0, 8)}`;
export const tournamentOfOrder = (orderId) => {
  const parts = String(orderId).split('.');
  return parts.length === 3 && parts[0] === 'UFN' ? parts[1] : null;
};

export async function createQrisCharge(env, { orderId, amount, name, tournamentId }) {
  const r = await fetch(`${apiBase(env)}/v2/charge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: authHeader(env) },
    body: JSON.stringify({
      payment_type: 'qris',
      transaction_details: { order_id: orderId, gross_amount: amount },
      item_details: [{ id: 'htm', price: amount, quantity: 1, name: `HTM Fight Night ${tournamentId}` }],
      customer_details: { first_name: name },
      custom_expiry: { expiry_duration: PAY_MINUTES, unit: 'minute' },
    }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !['200', '201'].includes(String(data.status_code))) {
    throw new Error(`Pembayaran gagal dibuat (${data.status_message || r.status}). Coba lagi.`);
  }
  const qr = (data.actions || []).find((a) => a.name === 'generate-qr-code');
  return {
    orderId, amount,
    qrUrl: qr ? qr.url : null,
    qrString: data.qr_string || null,
    expiresAt: Date.now() + PAY_MINUTES * 60 * 1000,
  };
}

async function sha512hex(text) {
  const buf = await crypto.subtle.digest('SHA-512', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Notifikasi Midtrans diverifikasi lewat signature_key = SHA512(order_id + status_code + gross_amount + kunci).
// Kunci = Signature Secret Key bila diisi (dashboard Midtrans versi baru), selain itu Server Key (cara lama).
export async function verifyNotification(env, n) {
  if (!n || !n.order_id || !n.signature_key) return false;
  const key = env.MIDTRANS_SIGNATURE_KEY || env.MIDTRANS_SERVER_KEY;
  const expected = await sha512hex(`${n.order_id}${n.status_code}${n.gross_amount}${key}`);
  return expected === n.signature_key;
}

// Status akhir yang kita pakai: 'paid' | 'failed' | 'pending'
export function paymentOutcome(n) {
  const s = n.transaction_status;
  if (s === 'settlement' || (s === 'capture' && (n.fraud_status || 'accept') === 'accept')) return 'paid';
  if (['expire', 'cancel', 'deny', 'failure'].includes(s)) return 'failed';
  return 'pending';
}
