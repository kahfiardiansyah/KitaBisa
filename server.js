// Kitabisa – Prototype Fitur Transparansi Dana (versi web)
// Server kecil: menyimpan laporan & foto, dan membaca struk (foto → teks) dengan Gemini API.
require('dotenv').config();
const express = require('express');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const MODEL = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
const BASE = (process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
const FALLBACK_MODELS = [MODEL, 'gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-2.5-flash']
  .filter((m, i, a) => m && a.indexOf(m) === i);

// ---------- penyimpanan ----------
// Lokal: file di folder data/. Online (Vercel): Upstash Redis (KV) bila tersedia, jika tidak folder sementara /tmp.
const IS_VERCEL = !!process.env.VERCEL;
const DATA_DIR = IS_VERCEL ? path.join(os.tmpdir(), 'kitabisa-data') : path.join(__dirname, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const REDIS_URL = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const USE_REDIS = !!(REDIS_URL && REDIS_TOKEN);
if (!USE_REDIS) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
async function redis(cmd) {
  const r = await fetch(REDIS_URL, { method: 'POST', headers: { Authorization: 'Bearer ' + REDIS_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
  const j = await r.json().catch(() => ({ error: 'HTTP ' + r.status }));
  if (j.error) throw new Error('Penyimpanan: ' + j.error);
  return j.result;
}
const store = {
  async getDb() {
    if (USE_REDIS) { const v = await redis(['GET', 'kb:db']); return v ? JSON.parse(v) : null; }
    try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch (e) { return null; }
  },
  async setDb(d) { const s = JSON.stringify(d); if (USE_REDIS) await redis(['SET', 'kb:db', s]); else fs.writeFileSync(DB_FILE, s); },
  async putImg(name, buf) { if (USE_REDIS) await redis(['SET', 'kb:img:' + name, buf.toString('base64')]); else fs.writeFileSync(path.join(UPLOAD_DIR, name), buf); },
  async getImg(name) {
    if (USE_REDIS) { const v = await redis(['GET', 'kb:img:' + name]); return v ? Buffer.from(v, 'base64') : null; }
    const f = path.join(UPLOAD_DIR, name); return fs.existsSync(f) ? fs.readFileSync(f) : null;
  },
  async delImgs(names) {
    if (USE_REDIS) { if (names.length) await redis(['DEL', ...names.map(n => 'kb:img:' + n)]); }
    else for (const f of fs.readdirSync(UPLOAD_DIR)) fs.unlinkSync(path.join(UPLOAD_DIR, f));
  }
};

// ---------- tanggal (WIB) ----------
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
const rp = n => 'Rp' + Math.round(n).toLocaleString('id-ID');

// ---------- data awal ----------
function seed() {
  const ok = 'Bukti valid, sesuai nominal, dan digunakan untuk tujuan kampanye.';
  return {
    reports: [
      { id: 'L1', campaign: 'c1', title: 'Pembelian logistik & kebutuhan darurat', cat: 'logistik', amount: 22e6, date: '2026-11-22', store: 'CV Sinar Logistik', desc: 'Terpal, selimut, lampu darurat, dan perlengkapan dapur umum untuk 3 posko pengungsian.', proofs: ['logistik', 'struk-l1', 'serah'], ocr: 22e6, ocrSource: 'contoh', ocrItems: [{ nama: 'Terpal 4x6 m', qty: 60, harga: 9000000 }, { nama: 'Selimut', qty: 300, harga: 7500000 }, { nama: 'Lampu darurat', qty: 50, harga: 3500000 }, { nama: 'Perlengkapan dapur umum', qty: 3, harga: 2000000 }], status: 'verified', submitted: '2026-11-23', processed: '2026-11-24', note: ok, privacy: true },
      { id: 'L2', campaign: 'c1', title: 'Distribusi bantuan ke 3 desa', cat: 'distribusi', amount: 30e6, date: '2026-11-26', store: 'PT Angkut Cepat', desc: 'Sewa 4 truk dan bahan bakar untuk menyalurkan bantuan ke Desa Sukamaju, Mekarsari, dan Cibening.', proofs: ['truk', 'struk-l2', 'serah'], ocr: 30e6, ocrSource: 'contoh', ocrItems: [{ nama: 'Sewa truk (4 unit x 5 hari)', qty: 20, harga: 24000000 }, { nama: 'Bahan bakar', qty: 1, harga: 6000000 }], status: 'verified', submitted: '2026-11-27', processed: '2026-11-28', note: ok, privacy: true },
      { id: 'L3', campaign: 'c1', title: 'Pembelian sembako (Tahap 1)', cat: 'pangan', amount: 20e6, date: '2026-12-01', store: 'Toko Sumber Makmur', desc: '200 paket sembako (beras, minyak, mi instan, gula) untuk 200 keluarga terdampak.', proofs: ['sembako', 'serah', 'struk'], ocr: 20e6, ocrSource: 'contoh', ocrItems: [{ nama: 'Beras 5 kg', qty: 200, harga: 13000000 }, { nama: 'Minyak goreng 2 L', qty: 200, harga: 4000000 }, { nama: 'Mi instan (1 dus)', qty: 200, harga: 2000000 }, { nama: 'Gula 1 kg', qty: 200, harga: 1000000 }], status: 'verified', submitted: '2026-12-01', processed: '2026-12-02', note: ok, privacy: true },
      { id: 'L5', campaign: 'c1', title: 'Sewa perahu evakuasi', cat: 'evakuasi', amount: 8e6, date: '2026-12-02', store: 'Koperasi Nelayan Bahari', desc: 'Sewa 2 perahu karet selama 4 hari untuk evakuasi warga lansia dan anak-anak.', proofs: ['struk-buram'], ocr: null, status: 'revision', submitted: '2026-12-03', processed: '2026-12-04', note: 'Foto struk buram sehingga nominal tidak terbaca. Mohon unggah ulang foto struk yang jelas dan tambahkan foto kegiatan evakuasi.', privacy: true },
      { id: 'S1', campaign: 'c2', title: 'Pembelian material atap & dinding', cat: 'material', amount: 18e6, date: '2026-11-29', store: 'TB Maju Bersama', desc: 'Seng, rangka baja ringan, semen, dan pasir untuk memperbaiki atap dan dinding 3 ruang kelas.', proofs: ['sekolah', 'struk-s1'], ocr: 18e6, ocrSource: 'contoh', ocrItems: [{ nama: 'Seng gelombang', qty: 120, harga: 7200000 }, { nama: 'Rangka baja ringan', qty: 80, harga: 6400000 }, { nama: 'Semen 50 kg', qty: 60, harga: 3600000 }, { nama: 'Pasir (truk)', qty: 2, harga: 800000 }], status: 'verified', submitted: '2026-11-30', processed: '2026-12-01', note: ok, privacy: true },
      { id: 'S2', campaign: 'c2', title: 'Perlengkapan belajar siswa', cat: 'pendidikan', amount: 4.5e6, date: '2026-12-03', store: 'Toko Buku Cerdas', desc: 'Buku tulis, alat tulis, dan tas sekolah untuk 180 siswa.', proofs: ['struk-s2'], ocr: 4.5e6, ocrSource: 'contoh', ocrItems: [{ nama: 'Paket buku tulis', qty: 180, harga: 1800000 }, { nama: 'Alat tulis', qty: 180, harga: 900000 }, { nama: 'Tas sekolah', qty: 60, harga: 1800000 }], status: 'pending', submitted: '2026-12-04', processed: null, note: '', privacy: true },
      { id: 'M1', campaign: 'c3', title: 'Pemeriksaan & persiapan operasi', cat: 'kesehatan', amount: 35e6, date: '2026-12-01', store: 'RS Jantung Harapan', desc: 'Biaya ekokardiografi, kateterisasi jantung, dan rawat inap pra-operasi Adik Z.', proofs: ['medis', 'struk-m1'], ocr: 35e6, ocrSource: 'contoh', ocrItems: [{ nama: 'Ekokardiografi', qty: 1, harga: 3500000 }, { nama: 'Kateterisasi jantung', qty: 1, harga: 24000000 }, { nama: 'Rawat inap (5 hari)', qty: 5, harga: 7500000 }], status: 'verified', submitted: '2026-12-02', processed: '2026-12-03', note: ok, privacy: true },
      { id: 'L4', campaign: 'c1', title: 'Pembelian sembako (Tahap 2)', cat: 'pangan', amount: 25e6, date: '2026-12-04', store: 'Toko Sumber Makmur', desc: '250 paket sembako (beras, minyak, mi instan, gula) untuk warga terdampak di Desa Mekarsari.', proofs: ['sembako', 'struk2', 'serah'], ocr: 25e6, ocrSource: 'contoh', ocrItems: [{ nama: 'Beras 5 kg', qty: 250, harga: 16250000 }, { nama: 'Minyak goreng 2 L', qty: 250, harga: 5000000 }, { nama: 'Mi instan (1 dus)', qty: 250, harga: 2500000 }, { nama: 'Gula 1 kg', qty: 250, harga: 1250000 }], status: 'pending', submitted: '2026-12-05', processed: null, note: '', privacy: true }
    ],
    notifs: [
      { id: 'n1', role: 'verifikator', text: 'Laporan baru masuk: Pembelian sembako (Tahap 2) – Rp25.000.000', time: '2026-12-05', read: false, go: ['v_review', { id: 'L4' }] },
      { id: 'n2', role: 'penggalang', text: 'Laporan "Sewa perahu evakuasi" perlu direvisi. Lihat catatan Tim Verifikasi.', time: '2026-12-04', read: false, go: ['p_report', { id: 'L5' }] },
      { id: 'n3', role: 'penggalang', text: 'Pengingat: dana yang dicairkan pada 30 Nov 2026 perlu dilaporkan sebelum 14 Des 2026.', time: '2026-12-03', read: true, go: ['p_home', {}] },
      { id: 'n4', role: 'donatur', text: 'Penggunaan dana baru terverifikasi: Pembelian sembako (Tahap 1) – Rp20.000.000', time: '2026-12-02', read: false, go: ['d_proof', { id: 'L3' }] },
      { id: 'n5', role: 'donatur', text: 'Dana Rp50.000.000 telah dicairkan ke penggalang dana (Pencairan Tahap 2).', time: '2026-11-30', read: true, go: ['d_trans', { tab: 'timeline', c: 'c1' }] },
      { id: 'n7', role: 'donatur', text: 'Penggunaan dana baru terverifikasi di "Bangun Kembali Sekolah Rusak di Desa Y": material atap & dinding – Rp18.000.000', time: '2026-12-01', read: true, go: ['d_proof', { id: 'S1' }] },
      { id: 'n8', role: 'verifikator', text: 'Laporan baru masuk: Perlengkapan belajar siswa – Rp4.500.000', time: '2026-12-04', read: true, go: ['v_review', { id: 'S2' }] },
      { id: 'n6', role: 'penggalang', text: 'Laporan "Pembelian sembako (Tahap 1)" telah diverifikasi.', time: '2026-12-02', read: true, go: ['p_report', { id: 'L3' }] }
    ],
    version: 1
  };
}

let db;
async function loadDb() { db = await store.getDb(); if (!db || !db.reports) { db = seed(); await store.setDb(db); } return db; }
async function saveDb() { db.version = (db.version || 0) + 1; await store.setDb(db); }
const notify = (role, text, go) => db.notifs.push({ id: 'n' + Date.now() + Math.random().toString(36).slice(2, 5), role, text, time: today(), read: false, go });

async function saveProof(p, id, i) {
  if (typeof p !== 'string' || !p.startsWith('data:image/')) return p; // ilustrasi contoh atau file yang sudah tersimpan
  const m = p.match(/^data:image\/(png|jpe?g|webp);base64,(.+)$/);
  if (!m) return null;
  const ext = m[1] === 'png' ? 'png' : m[1] === 'webp' ? 'webp' : 'jpg';
  const buf = Buffer.from(m[2], 'base64');
  const name = `${id}-${Date.now()}-${i}.${ext}`;
  await store.putImg(name, buf);
  db.images = db.images || []; db.images.push(name);
  db.imgHashes = db.imgHashes || {}; db.imgHashes[name] = crypto.createHash('sha1').update(buf).digest('hex');
  return '/uploads/' + name;
}
function proofHashes(proofs) {
  return proofs.filter(p => typeof p === 'string' && p.startsWith('/uploads/')).map(p => (db.imgHashes || {})[path.basename(p)]).filter(Boolean);
}
function findDuplicates(r) {
  const mine = new Set(r.hashes || []);
  return db.reports.filter(o => o.id !== r.id && (
    (o.hashes || []).some(h => mine.has(h)) ||
    (r.store && o.store && o.store.toLowerCase() === r.store.toLowerCase() && o.amount === r.amount && o.date === r.date)
  )).map(o => o.id);
}

// ---------- Gemini: foto struk → data ----------
const CATS = {
  pangan: 'makanan, sembako, air minum, dapur umum',
  distribusi: 'sewa kendaraan, ongkos kirim, bahan bakar, distribusi bantuan',
  logistik: 'terpal, tenda, selimut, perlengkapan posko, alat darurat',
  evakuasi: 'perahu, evakuasi, transportasi warga',
  kesehatan: 'obat, vitamin, alat kesehatan, layanan medis',
  material: 'bahan bangunan, semen, seng, kayu, perbaikan gedung',
  pendidikan: 'buku, alat tulis, seragam, perlengkapan sekolah',
  sanitasi: 'pipa, tandon, pompa air, toilet, air bersih'
};
const PROMPT = `Kamu adalah asisten pencatatan keuangan untuk laporan penggunaan dana kampanye donasi di Indonesia.
Gambar terlampir adalah bukti transaksi dari penggalang dana (bisa berupa struk, nota, kuitansi, invoice, atau foto kegiatan).
Cari gambar yang merupakan struk/nota/kuitansi, lalu baca isinya.
Aturan:
- "total": total akhir yang dibayar dalam rupiah sebagai angka bulat (contoh: "Rp 1.250.000" → 1250000). Jangan pakai subtotal jika ada total akhir.
- "tanggal": format YYYY-MM-DD. Jika tahun tidak tertulis, gunakan tahun ${today().slice(0, 4)}. null jika tidak terbaca.
- "toko": nama toko/vendor/penerbit nota.
- "items": maksimal 15 baris barang/jasa (nama, qty, harga = harga total baris dalam rupiah). Kosongkan jika tidak terbaca.
- "kategori": pilih satu: ${Object.entries(CATS).map(([k, v]) => `${k} (${v})`).join('; ')}.
- "ringkasan": 1 kalimat bahasa Indonesia maks 150 karakter, contoh "Pembelian 250 paket sembako untuk warga terdampak".
- "adalah_struk": false jika tidak ada struk/nota yang bisa dibaca (misalnya hanya foto kegiatan atau foto terlalu buram).
- "keyakinan": 0 sampai 1, seberapa yakin angka total benar.
- "catatan": masalah yang perlu diperiksa manusia (misal angka tertutup, struk terpotong). Kosongkan jika tidak ada.
Jangan mengarang angka yang tidak terlihat.`;
const SCHEMA = {
  type: 'OBJECT',
  properties: {
    adalah_struk: { type: 'BOOLEAN' },
    toko: { type: 'STRING', nullable: true },
    tanggal: { type: 'STRING', nullable: true },
    total: { type: 'NUMBER', nullable: true },
    kategori: { type: 'STRING', enum: Object.keys(CATS) },
    ringkasan: { type: 'STRING' },
    items: { type: 'ARRAY', items: { type: 'OBJECT', properties: { nama: { type: 'STRING' }, qty: { type: 'NUMBER', nullable: true }, harga: { type: 'NUMBER', nullable: true } }, required: ['nama'] } },
    keyakinan: { type: 'NUMBER' },
    catatan: { type: 'STRING' }
  },
  required: ['adalah_struk', 'kategori', 'ringkasan', 'items', 'keyakinan']
};

function thinkingFor(model, level) {
  if (level === false) return undefined;
  if (model.startsWith('gemini-2.')) return { thinkingBudget: 0 };     // tanpa "berpikir" → lebih cepat
  if (model.includes('lite')) return undefined;                         // default flash-lite sudah minimal
  return { thinkingLevel: 'low' };
}
async function callModel(model, parts, thinking) {
  const generationConfig = { temperature: 0, responseMimeType: 'application/json', responseSchema: SCHEMA };
  const tc = thinkingFor(model, thinking); if (tc) generationConfig.thinkingConfig = tc;
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const res = await fetch(`${BASE}/models/${model}:generateContent`, { method: 'POST', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': API_KEY },
      body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig }) });
    return { status: res.status, ok: res.ok, txt: await res.text() };
  } catch (e) { return { status: 0, ok: false, txt: e.name === 'AbortError' ? 'timeout 30 detik' : e.message }; }
  finally { clearTimeout(timer); }
}
async function readReceipt(images) {
  const parts = images.map(img => ({ inlineData: { mimeType: img.mime, data: img.data } }));
  parts.push({ text: PROMPT });
  let lastErr = '';
  for (const model of FALLBACK_MODELS) {
    let r = await callModel(model, parts, true);
    if (r.status === 400 && /thinking/i.test(r.txt)) r = await callModel(model, parts, false);
    if (r.ok) {
      const j = JSON.parse(r.txt);
      const out = (j.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
      const data = JSON.parse(out.replace(/^```json\s*|```$/g, ''));
      return { model, data };
    }
    lastErr = `${model}: HTTP ${r.status} ${r.txt.slice(0, 300)}`;
    console.warn('[Gemini]', lastErr);
    if (r.status === 400 && /API key/i.test(r.txt)) throw new Error('API key tidak valid. Periksa GEMINI_API_KEY di file .env.');
    if (r.status === 401 || r.status === 403) throw new Error('API key ditolak (HTTP ' + r.status + '). Periksa GEMINI_API_KEY di file .env.');
  }
  throw new Error('Semua model Gemini gagal. Terakhir: ' + lastErr);
}

async function imageFromProof(p) {
  if (typeof p !== 'string') return null;
  const m = p.match(/^data:(image\/(?:png|jpe?g|webp));base64,(.+)$/);
  if (m) return { mime: m[1], data: m[2] };
  if (p.startsWith('/uploads/')) {
    const name = path.basename(p); const buf = await store.getImg(name); if (!buf) return null;
    const ext = path.extname(name).slice(1).toLowerCase();
    return { mime: ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg', data: buf.toString('base64') };
  }
  return null;
}

// ---------- API ----------
const app = express();
app.use(express.json({ limit: '30mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/uploads/:name', async (req, res) => {
  try {
    const name = path.basename(req.params.name); const buf = await store.getImg(name);
    if (!buf) return res.status(404).end();
    res.type(path.extname(name)).set('Cache-Control', 'public, max-age=31536000, immutable').send(buf);
  } catch (e) { res.status(500).end(); }
});
// muat data terbaru di setiap permintaan API (aman untuk serverless)
app.use('/api', async (req, res, next) => { try { await loadDb(); next(); } catch (e) { console.error(e); res.status(500).json({ error: 'Penyimpanan tidak dapat diakses' }); } });

app.get('/api/config', (req, res) => res.json({ ocrEnabled: !!API_KEY, model: MODEL, today: today(), storage: USE_REDIS ? 'redis' : (IS_VERCEL ? 'sementara' : 'file') }));
app.get('/api/state', (req, res) => res.json({ reports: db.reports, notifs: db.notifs, version: db.version, today: today() }));

app.post('/api/ocr', async (req, res) => {
  if (!API_KEY) return res.status(400).json({ error: 'GEMINI_API_KEY belum diisi di file .env' });
  const imgs = (await Promise.all((req.body.images || []).slice(0, 4).map(imageFromProof))).filter(Boolean);
  if (!imgs.length) return res.status(400).json({ error: 'Tidak ada foto yang bisa dibaca. Unggah foto struk asli (bukan gambar contoh).' });
  try {
    const t0 = Date.now();
    const { model, data } = await readReceipt(imgs);
    console.log(`[Gemini] ${model} ${Date.now() - t0}ms → total=${data.total} toko=${data.toko}`);
    res.json({ model, ...data });
  } catch (e) { console.error('[Gemini]', e.message); res.status(502).json({ error: e.message }); }
});

app.post('/api/reports', async (req, res) => {
  const b = req.body;
  if (!b.cat || !(b.amount > 0) || !b.date || !b.desc || !(b.proofs || []).length) return res.status(400).json({ error: 'Data laporan belum lengkap' });
  let title = b.desc.split(/[.(,]/)[0].trim(); if (title.length > 50) title = title.slice(0, 50).replace(/\s+\S*$/, '') + '…';
  let r = b.editingId && db.reports.find(x => x.id === b.editingId);
  const id = r ? r.id : 'L' + Date.now().toString().slice(-6);
  const proofs = (await Promise.all(b.proofs.map((p, i) => saveProof(p, id, i)))).filter(Boolean);
  const fields = { cat: b.cat, amount: Number(b.amount), date: b.date, store: b.store || '', desc: b.desc, proofs, ocr: b.ocr ?? null, ocrItems: b.ocrItems || [], ocrSource: b.ocrSource || null, ocrConf: b.ocrConf ?? null, ocrNote: b.ocrNote || '', privacy: !!b.privacy, status: 'pending', submitted: today(), processed: null, note: '' };
  if (r) Object.assign(r, fields);
  else { r = { id, campaign: 'c1', title, ...fields }; db.reports.push(r); }
  r.hashes = proofHashes(r.proofs);
  r.dupOf = findDuplicates(r);
  notify('verifikator', `Laporan ${b.editingId ? 'revisi' : 'baru'} masuk: ${r.title} – ${rp(r.amount)}`, ['v_review', { id: r.id }]);
  await saveDb();
  res.json(r);
});

app.post('/api/reports/:id/verify', async (req, res) => {
  const r = db.reports.find(x => x.id === req.params.id); if (!r) return res.status(404).json({ error: 'Laporan tidak ditemukan' });
  Object.assign(r, { status: 'verified', processed: today(), note: 'Bukti valid, sesuai nominal, dan digunakan untuk tujuan kampanye.' });
  notify('donatur', `Penggunaan dana baru terverifikasi: ${r.title} – ${rp(r.amount)}`, ['d_proof', { id: r.id }]);
  notify('penggalang', `Laporan "${r.title}" telah diverifikasi.`, ['p_report', { id: r.id }]);
  await saveDb(); res.json(r);
});

app.post('/api/reports/:id/withdraw', async (req, res) => {
  const r = db.reports.find(x => x.id === req.params.id); if (!r) return res.status(404).json({ error: 'Laporan tidak ditemukan' });
  if (r.status !== 'pending') return res.status(409).json({ error: 'Laporan sudah diproses Tim Verifikasi' });
  db.reports = db.reports.filter(x => x !== r);
  notify('verifikator', `Laporan "${r.title}" ditarik oleh penggalang dana untuk diubah.`, ['v_list', {}]);
  await saveDb(); res.json({ ok: true, id: r.id });
});

app.post('/api/reports/:id/revise', async (req, res) => {
  const r = db.reports.find(x => x.id === req.params.id); if (!r) return res.status(404).json({ error: 'Laporan tidak ditemukan' });
  const note = String(req.body.note || '').trim(); if (note.length < 5) return res.status(400).json({ error: 'Catatan revisi terlalu pendek' });
  Object.assign(r, { status: 'revision', processed: today(), note });
  notify('penggalang', `Laporan "${r.title}" perlu direvisi. Lihat catatan Tim Verifikasi.`, ['p_report', { id: r.id }]);
  await saveDb(); res.json(r);
});

app.post('/api/notifs/read', async (req, res) => {
  const { id, role } = req.body;
  db.notifs.forEach(n => { if ((id && n.id === id) || (role && n.role === role)) n.read = true; });
  await saveDb(); res.json({ ok: true });
});

app.post('/api/reset', async (req, res) => {
  try { await store.delImgs(db.images || []); } catch (e) { console.warn('hapus foto:', e.message); }
  const v = db.version || 0; db = seed(); db.version = v; await saveDb();
  res.json({ ok: true });
});

module.exports = app;
if (require.main === module) app.listen(PORT, '0.0.0.0', () => {
  console.log('\n  Kitabisa – Prototype Transparansi Dana');
  console.log(`  Buka di laptop : http://localhost:${PORT}`);
  for (const nets of Object.values(os.networkInterfaces())) for (const n of nets || [])
    if (n.family === 'IPv4' && !n.internal) console.log(`  Buka di HP (WiFi sama): http://${n.address}:${PORT}`);
  console.log('  Penyimpanan    : ' + (USE_REDIS ? 'Upstash Redis' : 'file lokal (folder data/)'));
  console.log(API_KEY ? `  Baca struk otomatis: aktif (model ${MODEL})` : '  Baca struk: MODE SIMULASI (GEMINI_API_KEY belum diisi di .env)');
  console.log('');
});
