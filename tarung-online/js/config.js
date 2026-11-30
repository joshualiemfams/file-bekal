// Alamat server online (Cloudflare Worker). Diisi saat deploy, mis. 'wss://tarung-online.namaanda.workers.dev'.
// Untuk uji coba bisa diganti lewat ?server=ws://localhost:8787 di alamat halaman (disimpan di perangkat ini).
const DEFAULT_SERVER = 'wss://tarung-online.tarungonline.workers.dev';

function pick() {
  try {
    const q = new URLSearchParams(location.search).get('server');
    if (q !== null) {
      if (q) localStorage.setItem('ufn_server', q); else localStorage.removeItem('ufn_server');
      return q;
    }
    return localStorage.getItem('ufn_server') || DEFAULT_SERVER;
  } catch { return DEFAULT_SERVER; }
}

export const SERVER_URL = pick().replace(/\/$/, '');
