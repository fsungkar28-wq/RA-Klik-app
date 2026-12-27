/* Rach-Klik: sinkron status, rekap laporan, foto Logic, pengembalian ONT ke warehouse.
   Dimuat setelah script utama di index.html. */
const RET_KEY = 'zaklik_returns', BAST_KEY = 'zaklik_bast', LOG_KEY = 'zaklik_logic';
const arr = k => { const v = loadJSON(k, []); return Array.isArray(v) ? v : []; };
let retData = arr(RET_KEY), bastData = arr(BAST_KEY), logData = arr(LOG_KEY);
const LG_SLOTS = { snlama: 'SN Lama', snbaru: 'SN Baru', ontlama: 'ONT Lama', ontbaru: 'ONT Baru' };
const zaSync = () => ZA_SYNC.schedule();
function saveRet() { localStorage.setItem(RET_KEY, JSON.stringify(retData)); renderGudang(); zaSync(); }
function saveBast() { localStorage.setItem(BAST_KEY, JSON.stringify(bastData)); renderGudang(); zaSync(); }
function saveLog() { localStorage.setItem(LOG_KEY, JSON.stringify(logData)); zaSync(); }
const zaNama = inet => { const r = custData.find(c => c.noLayanan === inet && c.nama !== 'Pelanggan') || disData.find(d => d.noLayanan === inet && d.nama !== 'Pelanggan'); return r ? r.nama : ''; };
const snNorm = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const snWajar = v => /^[A-Z]{4}[0-9A-F]{8}$/.test(v) || /^[0-9A-F]{16}$/.test(v);

// ---------- Sinkron status ----------
const isDone = (ket, kat) => kat !== 'Kendala' && !/belum|tidak|gagal|batal/i.test(ket) && /close wo|berhasil|sudah (di ?)?ganti/i.test(ket);
const rowDone = p => p.done !== undefined ? !!p.done : isDone(p.ket, p.kat);

function ontUpsert(inet, sumber, sn, nama) {
  const id = 'ont_' + sumber + '_' + inet;
  let o = retData.find(x => x.id === id);
  if (!o) { o = { id, inet, sumber, sn: '', nama: '', tglAmbil: dayKey(Date.now()), bast: '' }; retData.unshift(o); }
  if (o.bast) return o; // sudah diserahkan: jangan diubah otomatis
  if (sn) o.sn = snNorm(sn);
  o.nama = nama || o.nama || zaNama(inet); o.ts = Date.now();
  saveRet(); return o;
}
function ontBatal(inet, sumber) { // hanya item otomatis yang masih kosong
  const o = retData.find(x => x.id === 'ont_' + sumber + '_' + inet);
  if (o && !o.bast && !o.sn) { tombAdd('returns', o.id); retData = retData.filter(x => x !== o); saveRet(); }
}
// Terapkan hasil "berhasil" ke data pelanggan / dismantle dan daftar ONT gudang
function zaTerapkan(inet, kat, done) {
  const sumber = kat === 'Dismantle' ? 'Dismantle' : 'Replace';
  if (!done) { ontBatal(inet, sumber); return; }
  const list = sumber === 'Dismantle' ? disData : custData, r = list.find(x => x.noLayanan === inet);
  if (r && r.status !== 'Selesai') {
    r.status = 'Selesai'; r.updatedAt = today(); r.ts = Date.now();
    if (sumber === 'Dismantle') { saveDis(); tgScheduleDis(r); } else { saveCust(); tgSchedule(r); }
  }
  ontUpsert(inet, sumber);
}
// Dipanggil saat status di kartu Pelanggan / Dismantle diubah
function zaDariStatus(inet, kat, status) {
  const t = dayKey(Date.now()), ex = progData.find(p => p.tgl === t && p.inet === inet && p.kat === kat);
  if (status === 'Selesai') {
    const ket = kat === 'Dismantle' ? 'ONT berhasil ditarik' : 'close WO (berhasil replace)';
    if (ex) Object.assign(ex, { ket, done: true, ts: Date.now() });
    else progData.unshift({ id: newCustId(), tgl: t, inet, ket, kat, done: true, ts: Date.now() });
    saveProg(); ontUpsert(inet, kat);
  } else if (ex && rowDone(ex)) {
    tombAdd('progress', ex.id); progData = progData.filter(p => p !== ex); saveProg(); ontBatal(inet, kat);
  }
}

// ---------- Rekap laporan ----------
let rkMode = 'hari';
function geser(key, n) { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + n).getTime()); }
function rkRange() {
  const a = $('rk-dari').value || dayKey(Date.now());
  if (rkMode === 'hari') return [a, a];
  if (rkMode === 'minggu') { const [y, m, d] = a.split('-').map(Number), senin = geser(a, -((new Date(y, m - 1, d).getDay() + 6) % 7)); return [senin, geser(senin, 6)]; }
  const b = $('rk-sampai').value || a;
  return a <= b ? [a, b] : [b, a];
}
const RK_GRUP = [
  ['ok', 'Berhasil Replace', p => p.kat === 'Replace' && rowDone(p)],
  ['jadwal', 'Progres Replace', p => p.kat === 'Replace' && !rowDone(p)],
  ['kendala', 'Kendala', p => p.kat === 'Kendala'],
  ['dis', 'Dismantle', p => p.kat === 'Dismantle']
];
// Satu baris per pelanggan: catatan TERBARU dalam rentang (replace & dismantle dihitung terpisah)
function rkRows() {
  const [a, b] = rkRange(), m = new Map();
  progData.filter(p => p.tgl >= a && p.tgl <= b)
    .sort((x, y) => x.tgl.localeCompare(y.tgl) || (x.ts || 0) - (y.ts || 0))
    .forEach(p => m.set(p.inet + (p.kat === 'Dismantle' ? '|d' : '|r'), p));
  return [...m.values()];
}
function rkJudul() { const [a, b] = rkRange(); return a === b ? 'Laporan Progres ' + tglIndo(a) : `Laporan ${rkMode === 'minggu' ? 'Mingguan' : 'Progres'} ${tglIndo(a)} - ${tglIndo(b)}`; }
function rkText() {
  const rows = rkRows(); if (!rows.length) return '';
  const bagian = RK_GRUP.map(([, nama, f]) => { const r = rows.filter(f); return r.length ? `${nama} (${r.length}) :\n${r.map(p => `${p.inet} - ${p.ket}`).join('\n')}` : ''; }).filter(Boolean);
  return rkJudul() + '\n\n' + bagian.join('\n\n') + `\n\nTotal: ${rows.length} data`;
}
function rkSetMode(m) {
  rkMode = m;
  document.querySelectorAll('#rk-mode .seg').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  $('rk-sampai-box').style.display = m === 'rentang' ? '' : 'none';
  $('rk-dari-label').textContent = m === 'rentang' ? 'Dari tanggal' : m === 'minggu' ? 'Pilih hari di minggu itu' : 'Tanggal';
  progRender();
}
function progRender() {
  if (!$('rk-dari')) return;
  const rows = rkRows(), [a, b] = rkRange();
  $('rk-periode').textContent = a === b ? tglIndo(a) : tglIndo(a) + ' s/d ' + tglIndo(b);
  RK_GRUP.forEach(([k, , f]) => { $('rk-n-' + k).textContent = rows.filter(f).length; });
  $('prog-list').innerHTML = rows.length ? RK_GRUP.map(([, nama, f]) => {
    const r = rows.filter(f); if (!r.length) return '';
    return `<div class="prog-h">${nama} (${r.length})</div>` + r.map(p =>
      `<div class="prog-row"><span><b>${esc(p.inet)}</b> - ${esc(p.ket)}${a === b ? '' : ' <span class="opt">' + tglIndo(p.tgl).slice(0, 5) + '</span>'}</span>${a === b ? `<button type="button" class="btn btn-sm btn-danger-soft" onclick="progDel('${p.id}')">Hapus</button>` : ''}</div>`).join('');
  }).join('') : '<p class="hint" style="text-align:center;">Belum ada laporan pada periode ini.</p>';
}
async function kirimPanjang(text) { // batas Telegram 4096 karakter
  if (text.length <= 4000 || !tgReady()) return kirimTelegram(text);
  const parts = ['']; text.split('\n').forEach(l => { if ((parts[parts.length - 1] + l).length > 3900) parts.push(''); parts[parts.length - 1] += l + '\n'; });
  for (const p of parts) await kirimTelegram(p);
}
function progSalin() { const t = rkText(); if (!t) { alert('Belum ada laporan pada periode ini.'); return; } copyText(t, 'Laporan disalin'); }
function progKirim() { const t = rkText(); if (!t) { alert('Belum ada laporan pada periode ini.'); return; } kirimPanjang(t); }
function rkCSV() {
  const rows = rkRows(); if (!rows.length) { alert('Belum ada laporan pada periode ini.'); return; }
  const [a, b] = rkRange();
  const csv = 'Tanggal,ID_Pelanggan,Nama,Kelompok,Keterangan\n' + rows.map(p =>
    [tglIndo(p.tgl), p.inet, zaNama(p.inet), RK_GRUP.find(g => g[2](p))[1], p.ket].map(csvCell).join(',')).join('\n');
  simpanFile(new Blob(['\uFEFF' + csv], { type: 'text/csv' }), `Laporan_${a}_sd_${b}.csv`);
}

// ---------- Simpan / bagikan file (web: unduh, APK: menu Bagikan) ----------
const blobToDataUrl = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
async function simpanFile(blob, name) {
  const C = window.Capacitor;
  if (C && C.isNativePlatform && C.isNativePlatform()) {
    try {
      const { Filesystem, Share } = C.Plugins;
      const r = await Filesystem.writeFile({ path: name, data: (await blobToDataUrl(blob)).split(',')[1], directory: 'CACHE' });
      await Share.share({ title: name, files: [r.uri] });
    } catch (e) { if (!/cancel/i.test(e.message || '')) alert('Tidak bisa menyimpan file: ' + (e.message || e)); }
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  showToast('File diunduh');
}
// Album Telegram hanya menampilkan keterangan jika HANYA foto pertama yang diberi caption
async function tgFoto(fotos, caption, balasKe) { // fotos: [{d, nama}], maks 10
  const fd = new FormData(); fd.append('chat_id', tgCfg.chat);
  if (balasKe) fd.append('reply_parameters', JSON.stringify({ message_id: balasKe, allow_sending_without_reply: true }));
  if (fotos.length === 1) { fd.append('caption', caption); fd.append('photo', dataToBlob(fotos[0].d), fotos[0].nama + '.jpg'); return tgCall('sendPhoto', fd, true); }
  fd.append('media', JSON.stringify(fotos.map((f, i) => ({ type: 'photo', media: 'attach://p' + i, caption: i ? undefined : caption }))));
  fotos.forEach((f, i) => fd.append('p' + i, dataToBlob(f.d), f.nama + '.jpg'));
  return tgCall('sendMediaGroup', fd, true);
}

// ---------- Laporan Logic + 4 foto ----------
let lgSlot = '', lgShown = null, lgLoaded = '';
const lgInet = () => $('lg-inet').value.trim();
const lgRec = inet => logData.find(x => x.id === 'lg_' + inet);
function lgSimpanRec(inet) {
  let r = lgRec(inet);
  if (!r) { r = { id: 'lg_' + inet, inet }; logData.unshift(r); }
  ['an', 'odplama', 'snlama', 'snbaru', 'trouble'].forEach(k => { r[k] = $('lg-' + k).value.trim(); });
  r.tgl = dayKey(Date.now()); r.ts = Date.now(); lgLoaded = inet; saveLog(); return r;
}
async function lgFotoRender(force) {
  const inet = lgInet();
  if (!force && inet === lgShown) return;
  lgShown = inet;
  for (const [k, label] of Object.entries(LG_SLOTS)) {
    const f = inet ? await fotoGet('lg_' + inet + '_' + k) : null;
    if (inet !== lgInet()) return;
    $('lg-ph-' + k).innerHTML = f ? `<img src="${f.d}" alt="${label}" /><span class="ph-tag">${label}</span>` : `${label}<br>(ketuk untuk foto)`;
  }
}
function lgSync() { // dipanggil setiap form Logic berubah
  const inet = lgInet();
  if (inet === lgShown) return;
  const r = lgRec(inet);
  // jangan biarkan SN pelanggan sebelumnya terbawa ke ID lain
  if (lgLoaded && lgLoaded !== inet) { ['an', 'odplama', 'snlama', 'snbaru'].forEach(k => { $('lg-' + k).value = ''; }); lgLoaded = ''; }
  if (r) { ['an', 'odplama', 'snlama', 'snbaru'].forEach(k => { if (!$('lg-' + k).value) $('lg-' + k).value = r[k] || ''; }); lgLoaded = inet; }
  lgFotoRender();
}
async function lgFoto(k) {
  const inet = lgInet();
  if (!/^\d{9,}$/.test(inet)) { alert('Isi NO INET dulu, supaya foto tersimpan ke pelanggan yang benar.'); return; }
  lgSlot = k;
  const cur = await fotoGet('lg_' + inet + '_' + k);
  if (cur && !confirm('Ganti foto ' + LG_SLOTS[k] + '?\n(Batal = lihat foto)')) { fvOpen(cur.d); return; }
  $('lg-file').click();
}
async function lgFotoPicked(ev) {
  const f = ev.target.files[0]; ev.target.value = ''; const inet = lgInet(); if (!f || !inet) return;
  try {
    const v = Date.now(); await fotoPut('lg_' + inet + '_' + lgSlot, { d: await compressImg(f), v, up: true });
    const r = lgSimpanRec(inet); r['f_' + lgSlot] = v; saveLog(); lgFotoRender(true); showToast('Foto ' + LG_SLOTS[lgSlot] + ' tersimpan');
  } catch (e) { alert('Foto tidak bisa dibaca.'); }
}
function lgCek(inet) {
  if (!/^\d{9,}$/.test(inet)) { alert('NO INET wajib diisi (angka).'); return false; }
  const aneh = ['snlama', 'snbaru'].map(k => [LG_SLOTS[k], snNorm($('lg-' + k).value)]).filter(([, v]) => v && !snWajar(v));
  const kurang = ['snlama', 'snbaru'].filter(k => !$('lg-' + k).value.trim()).map(k => LG_SLOTS[k] + ' (teks)');
  const foto = Object.keys(LG_SLOTS).filter(k => !(lgRec(inet) || {})['f_' + k]).map(k => 'Foto ' + LG_SLOTS[k]);
  const msg = [...aneh.map(([n, v]) => `${n} "${v}" (${v.length} karakter) tidak sesuai format, cek label ONT.`), ...(kurang.concat(foto).length ? ['Belum ada: ' + kurang.concat(foto).join(', ')] : [])];
  return !msg.length || confirm(msg.join('\n') + '\n\nTetap lanjutkan?');
}
function lgTutup(inet) { // catat ke pelanggan, progres, dan gudang
  if (!$('lg-done').checked) return;
  const nama = $('lg-an').value.trim();
  if (!findCust(inet)) custData.unshift({ id: newCustId(), noLayanan: inet, noWa: '', nama: nama || 'Pelanggan', alamat: '', catatan: '', status: 'Belum', updatedAt: today(), ts: Date.now() });
  const c = findCust(inet); c.catatan = 'close WO (berhasil replace)'; c.ts = Date.now(); c.updatedAt = today(); saveCust();
  progUpsert(inet, c.catatan, 'Replace');
  ontUpsert(inet, 'Replace', $('lg-snlama').value, nama);
}
function lgSimpan() {
  const inet = lgInet(); if (!lgCek(inet)) return;
  lgSimpanRec(inet); lgTutup(inet); showToast('Laporan Logic disimpan');
}
let lgSibuk = false;
async function logicKirim() {
  const inet = lgInet(); if (lgSibuk || !lgCek(inet)) return;
  lgSibuk = true;
  let teksTerkirim = false;
  try {
    const text = generateLogicPreview(); lgSimpanRec(inet);
    const fotos = [];
    for (const [k, label] of Object.entries(LG_SLOTS)) { const f = await fotoGet('lg_' + inet + '_' + k); if (f) fotos.push({ d: f.d, nama: label }); }
    if (!tgReady()) { await kirimTelegram(text); if (fotos.length) alert('Bot Telegram belum diatur, jadi foto tidak ikut terkirim. Foto tetap tersimpan di aplikasi.'); }
    else { // teks /logic dulu, lalu foto sebagai balasannya
      const pesan = await tgSend(text); teksTerkirim = true;
      if (fotos.length) { showToast('Mengirim foto...'); await tgFoto(fotos, inet, pesan.message_id); }
      showToast(fotos.length ? 'Laporan + foto terkirim' : 'Terkirim ke channel Telegram');
    }
    lgTutup(inet);
  } catch (e) { alert((teksTerkirim ? 'Teks /logic sudah terkirim, tetapi foto gagal: ' : 'Gagal kirim: ') + tgErr(e) + '. Data tetap tersimpan, silakan coba lagi.'); }
  finally { lgSibuk = false; }
}

// ---------- Gudang: pengembalian ONT lama ----------
let pilih = new Set(), bastFoto = [null, null], bastN = 0;
function ontTambah() {
  const inet = $('gd-inet').value.trim(), sn = snNorm($('gd-sn').value), sumber = $('gd-sumber').value;
  if (!/^\d{9,}$/.test(inet) || !sn) { alert('ID pelanggan dan SN ONT wajib diisi.'); return; }
  if (!snWajar(sn) && !confirm(`SN "${sn}" (${sn.length} karakter) tidak sesuai format. Tetap simpan?`)) return;
  if (retData.some(o => o.sn === sn && o.id !== 'ont_' + sumber + '_' + inet)) { alert('SN ini sudah terdaftar pada pelanggan lain.'); return; }
  const o = ontUpsert(inet, sumber, sn);
  if (o.bast) { alert('ONT pelanggan ini sudah diserahkan ke warehouse.'); return; }
  $('gd-inet').value = ''; $('gd-sn').value = ''; showToast('ONT masuk daftar');
}
function ontSetSn(id, v) { const o = retData.find(x => x.id === id); if (o) { o.sn = snNorm(v); o.ts = Date.now(); saveRet(); } }
function ontHapus(id) {
  if (!confirm('Hapus ONT ini dari daftar?')) return;
  tombAdd('returns', id); retData = retData.filter(x => x.id !== id); pilih.delete(id); saveRet();
}
function ontPilih(id, on) { on ? pilih.add(id) : pilih.delete(id); $('gd-n-pilih').textContent = pilih.size; }
function ontPilihSemua() { retData.filter(o => !o.bast && o.sn).forEach(o => pilih.add(o.id)); renderGudang(); }
function bastPick(n) { bastN = n; $('bast-file').click(); }
async function bastPicked(ev) {
  const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
  try { bastFoto[bastN] = await compressImg(f); $('bast-ph' + bastN).innerHTML = `<img src="${bastFoto[bastN]}" alt="Foto serah terima" />`; } catch (e) { alert('Foto tidak bisa dibaca.'); }
}
function bastReset() {
  bastFoto = [null, null];
  $('bast-ph0').innerHTML = 'Foto serah terima<br>(wajib)'; $('bast-ph1').innerHTML = 'Foto tambahan<br>(opsional)';
  $('bast-penerima').value = ''; $('bast-catatan').value = ''; $('bast-tgl').value = dayKey(Date.now());
}
async function bastSimpan() {
  const items = retData.filter(o => pilih.has(o.id) && !o.bast), penerima = $('bast-penerima').value.trim();
  if (!items.length) { alert('Centang ONT yang diserahkan.'); return; }
  if (items.some(o => !o.sn)) { alert('Ada ONT terpilih yang belum punya SN.'); return; }
  if (!penerima || !bastFoto[0]) { alert('Nama penerima dan foto serah terima wajib diisi.'); return; }
  const b = { id: 'bast_' + newCustId(), tgl: $('bast-tgl').value || dayKey(Date.now()), penerima, catatan: $('bast-catatan').value.trim(), petugas: tplSettings.petugas, items: items.map(o => ({ sn: o.sn, inet: o.inet, sumber: o.sumber })), ts: Date.now() };
  for (const n of [0, 1]) if (bastFoto[n]) { const v = Date.now(); await fotoPut(b.id + '_' + n, { d: bastFoto[n], v, up: true }); b['f_' + n] = v; }
  bastData.unshift(b); items.forEach(o => { o.bast = b.id; o.ts = Date.now(); });
  pilih.clear(); bastReset(); saveBast(); saveRet(); showToast(`Serah terima ${items.length} ONT disimpan`);
}
async function bastHapus(id) {
  if (!confirm('Batalkan serah terima ini? Foto dihapus dan ONT kembali ke daftar belum diserahkan.')) return;
  retData.filter(o => o.bast === id).forEach(o => { o.bast = ''; o.ts = Date.now(); });
  tombAdd('bast', id); bastData = bastData.filter(b => b.id !== id); fdelAdd([id + '_0', id + '_1']);
  await fotoDel(id + '_0'); await fotoDel(id + '_1'); saveRet(); saveBast();
}
const bastText = b => ['SERAH TERIMA ONT KE WAREHOUSE', 'Tanggal: ' + tglIndo(b.tgl), 'Penyerah: ' + b.petugas, 'Penerima: ' + b.penerima, b.catatan ? 'Catatan: ' + b.catatan : null, 'Jumlah: ' + b.items.length + ' unit', '', ...b.items.map((o, i) => `${i + 1}. ${o.sn} - ${o.inet} (${o.sumber})`)].filter(x => x !== null).join('\n');
const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
// Berita acara sebagai satu gambar: tabel SN, tanda tangan, dan foto
async function bastGambar(b) {
  const imgs = [];
  for (const n of [0, 1]) { const f = await fotoGet(b.id + '_' + n); if (f) imgs.push(await loadImg(f.d)); }
  const W = 1080, P = 60, RH = 46, fh = imgs.map(i => Math.round(Math.min(700, (W - 2 * P) * i.height / i.width)));
  const H = 420 + b.items.length * RH + 260 + fh.reduce((s, h) => s + h + 30, 0) + P;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  const tulis = (t, x, y, size = 26, bold, color = '#111827') => { g.fillStyle = color; g.font = `${bold ? 'bold ' : ''}${size}px sans-serif`; g.fillText(t, x, y); };
  g.fillStyle = '#070B2E'; g.fillRect(0, 0, W, 130);
  tulis('BERITA ACARA SERAH TERIMA ONT', P, 62, 40, true, '#fff'); tulis('Pengembalian ONT lama ke warehouse - STO TEG', P, 104, 24, false, '#CBD5E1');
  [['Tanggal', tglIndo(b.tgl)], ['Penyerah', b.petugas], ['Penerima', b.penerima], ['Jumlah', b.items.length + ' unit'], ['Catatan', b.catatan || '-']].forEach(([k, v], i) => { tulis(k, P, 180 + i * 38, 26, true); tulis(': ' + v, P + 160, 180 + i * 38); });
  let y = 390;
  g.fillStyle = '#E5E7EB'; g.fillRect(P, y - 32, W - 2 * P, RH);
  [['No', P + 12], ['SN ONT', P + 90], ['ID Pelanggan', P + 500], ['Asal', P + 780]].forEach(([t, x]) => tulis(t, x, y, 24, true));
  b.items.forEach((o, i) => { y += RH; tulis(String(i + 1), P + 12, y, 24); tulis(o.sn, P + 90, y, 24); tulis(o.inet, P + 500, y, 24); tulis(o.sumber, P + 780, y, 24); g.fillStyle = '#E5E7EB'; g.fillRect(P, y + 14, W - 2 * P, 2); });
  y += 70;
  [['Yang menyerahkan', b.petugas, P], ['Yang menerima', b.penerima, W / 2 + 40]].forEach(([t, n, x]) => { tulis(t, x, y, 24); tulis('( ' + n + ' )', x, y + 150, 24, true); });
  y += 190;
  imgs.forEach((im, i) => { const h = fh[i], w = Math.min(W - 2 * P, im.width * h / im.height); g.drawImage(im, (W - w) / 2, y, w, h); y += h + 30; });
  return new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
}
async function bastUnduh(id) { const b = bastData.find(x => x.id === id); if (b) simpanFile(await bastGambar(b), `BAST_ONT_${b.tgl}_${b.penerima.replace(/[^\w]+/g, '_')}.jpg`); }
async function bastKirim(id) {
  const b = bastData.find(x => x.id === id); if (!b) return;
  if (!tgReady()) { alert('Atur bot Telegram dulu (ikon kirim di kanan atas).'); return; }
  try {
    const fd = new FormData(); fd.append('chat_id', tgCfg.chat); fd.append('caption', `BAST ONT ${tglIndo(b.tgl)} - ${b.items.length} unit - ${b.penerima}`);
    fd.append('document', await bastGambar(b), `BAST_ONT_${b.tgl}.jpg`);
    showToast('Mengirim...'); await tgCall('sendDocument', fd, true);
    const fotos = []; for (const n of [0, 1]) { const f = await fotoGet(b.id + '_' + n); if (f) fotos.push({ d: f.d, nama: 'Foto serah terima ' + (n + 1) }); }
    if (fotos.length) await tgFoto(fotos, 'Foto serah terima ' + tglIndo(b.tgl));
    await kirimPanjang(bastText(b));
  } catch (e) { alert('Gagal kirim: ' + tgErr(e)); }
}
async function bastLihat(id, n) { const f = await fotoGet(id + '_' + n); if (f) fvOpen(f.d); else showToast('Foto belum tersedia, sinkronkan dulu'); }
function ontCSV() {
  if (!retData.length) { alert('Belum ada data ONT.'); return; }
  const csv = 'SN_ONT,ID_Pelanggan,Nama,Asal,Tanggal_Diambil,Status,Tanggal_Serah_Terima,Penerima\n' + retData.map(o => {
    const b = bastData.find(x => x.id === o.bast);
    return [o.sn, o.inet, o.nama, o.sumber, tglIndo(o.tglAmbil), o.bast ? 'Sudah diserahkan' : 'Belum diserahkan', b ? tglIndo(b.tgl) : '', b ? b.penerima : ''].map(csvCell).join(',');
  }).join('\n');
  simpanFile(new Blob(['\uFEFF' + csv], { type: 'text/csv' }), `ONT_Warehouse_${dayKey(Date.now())}.csv`);
}
function renderGudang() {
  if (!$('gd-list')) return;
  const sisa = retData.filter(o => !o.bast);
  [...pilih].forEach(id => { if (!sisa.some(o => o.id === id)) pilih.delete(id); });
  $('gd-s-sisa').textContent = $('nav-gd-count').textContent = sisa.length;
  $('gd-s-kembali').textContent = retData.length - sisa.length;
  $('gd-s-nosn').textContent = sisa.filter(o => !o.sn).length;
  $('gd-n-pilih').textContent = pilih.size;
  $('gd-list').innerHTML = sisa.length ? sisa.map(o => `<div class="gd-row">
      <input type="checkbox" ${pilih.has(o.id) ? 'checked' : ''} ${o.sn ? '' : 'disabled'} onchange="ontPilih('${esc(o.id)}', this.checked)" />
      <div style="flex:1; min-width:0;"><b>${o.sn ? esc(o.sn) : 'SN belum diisi'}</b><div class="cust-meta">${esc(o.inet)} ${esc(o.nama)} • ${esc(o.sumber)} • ${tglIndo(o.tglAmbil)}</div>
      ${o.sn ? '' : `<input type="text" placeholder="Ketik SN lalu Enter" onchange="ontSetSn('${esc(o.id)}', this.value)" />`}</div>
      <button type="button" class="btn btn-sm btn-danger-soft" onclick="ontHapus('${esc(o.id)}')">Hapus</button></div>`).join('')
    : '<p class="hint" style="text-align:center;">Tidak ada ONT yang menunggu diserahkan.</p>';
  const q = ($('gd-search').value || '').toLowerCase();
  const hist = bastData.filter(b => !q || [b.penerima, tglIndo(b.tgl), ...b.items.flatMap(o => [o.sn, o.inet])].join(' ').toLowerCase().includes(q)).sort((a, b) => b.tgl.localeCompare(a.tgl));
  $('gd-hist').innerHTML = hist.length ? hist.map(b => `<div class="card cust-item Selesai">
      <div class="cust-head"><span class="cust-no">${tglIndo(b.tgl)} • ${b.items.length} unit</span><span class="cust-badge Selesai">Diserahkan</span></div>
      <div class="cust-meta">Penerima: <b>${esc(b.penerima)}</b>${b.catatan ? '<br>' + esc(b.catatan) : ''}<br>${b.items.map(o => esc(o.sn) + ' (' + esc(o.inet) + ')').join('<br>')}</div>
      <div class="cust-actions">${[0, 1].filter(n => b['f_' + n]).map(n => `<button type="button" class="btn btn-outline btn-sm" onclick="bastLihat('${b.id}', ${n})">Foto ${n + 1}</button>`).join('')}
        <button type="button" class="btn btn-primary btn-sm" onclick="bastUnduh('${b.id}')">Simpan BAST</button>
        <button type="button" class="btn btn-outline btn-sm" onclick="bastKirim('${b.id}')">Telegram</button>
        <button type="button" class="btn btn-sm btn-danger-soft" onclick="bastHapus('${b.id}')">Batalkan</button></div></div>`).join('')
    : '<div class="card"><p class="hint" style="text-align:center;">Belum ada riwayat serah terima.</p></div>';
}

// ---------- Sinkron data & foto baru (dipanggil dari ZA_SYNC) ----------
async function zaSyncExtra(syncCollection, db, sk) {
  let ch = false;
  for (const [name, get, set, key] of [['returns', () => retData, a => { retData = a; }, RET_KEY], ['bast', () => bastData, a => { bastData = a; }, BAST_KEY], ['logic', () => logData, a => { logData = a; }, LOG_KEY]])
    ch = (await syncCollection(name, x => x.id, get, set, () => localStorage.setItem(key, JSON.stringify(get())))) || ch;
  const slots = [...logData.map(r => [r, Object.keys(LG_SLOTS)]), ...bastData.map(b => [b, [0, 1]])];
  for (const [rec, list] of slots) for (const n of list) {
    const key = rec.id + '_' + n, ver = rec['f_' + n] || 0, loc = await fotoGet(key);
    if (loc && loc.up) { await db('PUT', 'fotos/' + sk(key), { d: loc.d, v: loc.v }); await fotoPut(key, { d: loc.d, v: loc.v, up: false }); }
    else if (ver > (loc ? loc.v : 0)) { const r = await db('GET', 'fotos/' + sk(key)); if (r && r.d) { await fotoPut(key, { d: r.d, v: r.v, up: false }); ch = true; } }
  }
  if (ch) { renderGudang(); lgFotoRender(true); }
  return ch;
}

$('rk-dari').value = $('rk-sampai').value = dayKey(Date.now());
bastReset(); rkSetMode('hari'); renderGudang(); lgFotoRender(true);
