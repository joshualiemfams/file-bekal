// Midtrans tiruan untuk uji coba lokal: meniru POST /v2/charge (QRIS) dan gambar QR.
import { createServer } from 'node:http';
const port = Number(process.env.PORT || 8790);
const charges = [];
createServer(async (req, res) => {
  if (req.method === 'POST' && req.url === '/v2/charge') {
    let body = ''; for await (const c of req) body += c;
    const b = JSON.parse(body);
    const ok = req.headers.authorization === `Basic ${Buffer.from('uji-kunci-server:').toString('base64')}`;
    if (!ok) { res.writeHead(401, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ status_code: '401', status_message: 'Unauthorized' })); }
    charges.push(b);
    const id = 'trx-' + charges.length;
    res.writeHead(201, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      status_code: '201', status_message: 'QRIS transaction is created', transaction_id: id, order_id: b.transaction_details.order_id,
      gross_amount: `${b.transaction_details.gross_amount}.00`, payment_type: 'qris', transaction_status: 'pending',
      actions: [{ name: 'generate-qr-code', method: 'GET', url: `http://localhost:${port}/v2/qris/${id}/qr-code` }],
      qr_string: '00020101021226...TIRUAN',
    }));
  }
  if (req.url.startsWith('/v2/qris/')) {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
    let cells = '';
    for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) if (((x * 7 + y * 13) ^ (x * y)) % 3 === 0 || (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13)) cells += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
    return res.end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 23 23"><rect x="-1" y="-1" width="23" height="23" fill="#fff"/>${cells}</svg>`);
  }
  if (req.url === '/_charges') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(charges)); }
  res.writeHead(404); res.end();
}).listen(port, () => console.log(`Midtrans tiruan di http://localhost:${port}`));
