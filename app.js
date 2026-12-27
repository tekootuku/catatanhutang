const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s == null ? '' : s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const rp = (n) => 'Rp\u00a0' + Math.round(Number(n) || 0).toLocaleString('id-ID');
const today = () => {
  const d = new Date();
  return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
};
const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const fmtD = (s) => {
  if (!s) return '-';
  const [y, m, d] = String(s).slice(0, 10).split('-');
  return `${+d} ${BLN[m - 1]} ${y}`;
};
const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);

const API_URL =
  'https://script.google.com/macros/s/AKfycbycpvvuhGbh41wZ8OsRZdk60uWRulvB9FOg_T3N8xmt3R3sotC83hiX6Tis14UG9g/exec';
let S = JSON.parse(localStorage.getItem('ch_set') || '{}');
S.url = API_URL;
delete S.key;
let debts = [],
  pays = [],
  fTipe = 'semua',
  fStat = 'aktif',
  fPer = 'semua',
  qs = '',
  curId = null;

/* ---------- backend ---------- */
const isDemo = () => !S.url;
async function call(action, data = {}) {
  if (isDemo()) return local(action, data);
  let r;
  try {
    r = await fetch(S.url, {
      method: 'POST',
      body: JSON.stringify(Object.assign({ user: S.user || '', key: S.key || '', action }, data)),
    });
  } catch (e) {
    throw new Error(
      'Tidak bisa terhubung ke Apps Script. Cek URL dan pastikan akses deployment = "Siapa saja".',
    );
  }
  let j;
  try {
    j = await r.json();
  } catch (e) {
    throw new Error(
      'Respons server tidak valid. Pastikan URL berakhiran /exec dan deployment sudah diperbarui.',
    );
  }
  if (!j.ok) throw new Error(j.error || 'Gagal');
  return j;
}
function local(action, d) {
  const db = JSON.parse(localStorage.getItem('ch_demo') || '{"debts":[],"pays":[]}');
  const save = () => {
    try {
      localStorage.setItem('ch_demo', JSON.stringify(db));
    } catch (e) {
      throw new Error(
        'Penyimpanan browser penuh. Hubungkan ke Spreadsheet atau hapus beberapa foto.',
      );
    }
  };
  if (action === 'saveDebt') {
    const i = db.debts.findIndex((x) => x.id === d.debt.id),
      old = i >= 0 ? db.debts[i] : {};
    let foto = old.foto_id || '';
    if (d.hapusFoto) foto = '';
    if (d.foto) foto = d.foto;
    const rec = Object.assign({}, d.debt, {
      foto_id: foto,
      dibuat: old.dibuat || new Date().toISOString(),
    });
    if (i >= 0) db.debts[i] = rec;
    else db.debts.push(rec);
    save();
  } else if (action === 'deleteDebt') {
    db.debts = db.debts.filter((x) => x.id !== d.id);
    db.pays = db.pays.filter((p) => p.hutang_id !== d.id);
    save();
  } else if (action === 'addPayment') {
    db.pays.push(
      Object.assign({}, d.pay, { foto_id: d.foto || '', dibuat: new Date().toISOString() }),
    );
    save();
  } else if (action === 'updatePayment') {
    const i = db.pays.findIndex((p) => p.id === d.pay.id);
    if (i >= 0) {
      const old = db.pays[i];
      db.pays[i] = Object.assign({}, old, d.pay, { foto_id: d.foto || old.foto_id });
      save();
    }
  } else if (action === 'deletePayment') {
    db.pays = db.pays.filter((p) => p.id !== d.id);
    save();
  }
  return Promise.resolve({ ok: true, debts: db.debts, pays: db.pays });
}
function apply(j) {
  debts = j.debts || [];
  pays = j.pays || [];
  render();
  if (!$('#mCust').hidden) openCust(curCust, true);
  if (curId && !$('#mDet').hidden) openDetail(curId, true);
}
async function run(fn) {
  $('#busy').hidden = false;
  try {
    await fn();
  } catch (e) {
    toast(e.message || String(e), true);
  } finally {
    $('#busy').hidden = true;
  }
}
const load = () =>
  run(async () => {
    try {
      apply(await call('list'));
    } catch (e) {
      if (/password salah|Password salah/i.test(e.message)) lockApp(e.message);
      throw e;
    }
  });
let tt;
function toast(m, err) {
  const t = $('#toast');
  t.textContent = m;
  t.className = err ? 'err' : '';
  t.hidden = false;
  clearTimeout(tt);
  tt = setTimeout(() => (t.hidden = true), err ? 5000 : 2200);
}

/* ---------- foto ---------- */
function photoSrc(id, w = 1000) {
  if (!id) return '';
  id = String(id);
  return id.startsWith('data:')
    ? id
    : `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${w}`;
}
function photoLink(id) {
  id = String(id);
  return id.startsWith('data:')
    ? id
    : `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
}
function compress(file) {
  const max = isDemo() ? 800 : 1400,
    q = isDemo() ? 0.6 : 0.78;
  return new Promise((res, rej) => {
    const img = new Image(),
      u = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      const x = c.getContext('2d');
      x.fillStyle = '#fff';
      x.fillRect(0, 0, c.width, c.height);
      x.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u);
      res(c.toDataURL('image/jpeg', q));
    };
    img.onerror = () => rej(new Error('Gagal membaca foto'));
    img.src = u;
  });
}

/* ---------- hitung ---------- */
const TAG = /\s*\[cicilan:(\d+)\]\s*$/;
const tenorOf = (d) => {
  const m = String(d.keterangan || '').match(TAG);
  return m ? Math.max(1, Math.min(120, +m[1])) : 1;
};
const ketOf = (d) => String(d.keterangan || '').replace(TAG, '');
function addMonths(ds, k) {
  const [y, m, dd] = ds.slice(0, 10).split('-').map(Number),
    t = y * 12 + (m - 1) + k,
    ny = Math.floor(t / 12),
    nm = t % 12;
  const last = new Date(ny, nm + 1, 0).getDate();
  return `${ny}-${String(nm + 1).padStart(2, '0')}-${String(Math.min(dd, last)).padStart(2, '0')}`;
}
function sched(d, paid) {
  const n = tenorOf(d),
    tot = Number(d.jumlah),
    start = String(d.jatuh_tempo || d.tanggal).slice(0, 10);
  if (n === 1) {
    const p = Math.min(tot, Math.max(0, paid));
    return [
      {
        i: 0,
        n: 1,
        ym: start.slice(0, 7),
        due: d.jatuh_tempo ? String(d.jatuh_tempo).slice(0, 10) : '',
        amt: tot,
        paid: p,
        sisa: tot - p,
        lunas: tot - p <= 0,
      },
    ];
  }
  const base = Math.floor(tot / n);
  let left = paid;
  const out = [];
  for (let i = 0; i < n; i++) {
    const amt = i === n - 1 ? tot - base * (n - 1) : base,
      p = Math.min(amt, Math.max(0, left));
    left -= p;
    const due = addMonths(start, i);
    out.push({ i, n, ym: due.slice(0, 7), due, amt, paid: p, sisa: amt - p, lunas: amt - p <= 0 });
  }
  return out;
}
function calc(d) {
  const paid = pays
    .filter((p) => p.hutang_id === d.id)
    .reduce((a, p) => a + Number(p.jumlah || 0), 0);
  const sisa = Number(d.jumlah) - paid,
    sc = sched(d, paid),
    nxt = sc.find((x) => !x.lunas) || null;
  const due = nxt ? nxt.due : d.jatuh_tempo ? String(d.jatuh_tempo).slice(0, 10) : '';
  let st = 'aktif';
  if (sisa <= 0) st = 'lunas';
  else if (due && due < today()) st = 'telat';
  return { paid, sisa, st, sc, nxt, due };
}
function badge(d, c, row) {
  const st = row ? (row.lunas ? 'lunas' : row.due && row.due < today() ? 'telat' : 'aktif') : c.st,
    due = row ? row.due : c.due;
  if (st === 'lunas') return '<span class="badge lunas">Lunas</span>';
  if (st === 'telat')
    return `<span class="badge telat">Telat ${daysBetween(due, today())} hari</span>`;
  return due
    ? `<span class="badge">Tempo ${fmtD(due)}</span>`
    : '<span class="badge">Tanpa tempo</span>';
}
function nextInv(tgl) {
  const pre = 'INV-' + tgl.slice(0, 7).replace('-', '') + '-';
  const n = debts
    .filter((d) => String(d.no_invoice).startsWith(pre))
    .map((d) => +String(d.no_invoice).slice(pre.length) || 0);
  return pre + String((n.length ? Math.max(...n) : 0) + 1).padStart(3, '0');
}

/* ---------- render ---------- */
function render() {
  $('#modeTag').textContent = isDemo() ? 'Mode demo (lokal)' : 'Tersambung ke Google Spreadsheet';
  $('#banner').hidden = !isDemo();
  const all = debts.map((d) => ({ d, c: calc(d) }));
  const sum = (t) =>
    all.filter((x) => x.d.tipe === t && x.c.st !== 'lunas').reduce((a, x) => a + x.c.sisa, 0);
  const telat = all.filter((x) => x.c.st === 'telat').length;
  const net = sum('piutang') - sum('hutang');
  const piu = sum('piutang'),
    hut = sum('hutang'),
    pp = piu + hut ? Math.round((piu / (piu + hut)) * 100) : 0;
  const jam = new Date().getHours(),
    salam =
      jam < 11
        ? 'Selamat pagi'
        : jam < 15
          ? 'Selamat siang'
          : jam < 18
            ? 'Selamat sore'
            : 'Selamat malam';
  $('#greet').textContent = salam + (S.owner ? ', ' + S.owner : '');
  $('#hari').textContent = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const hide = document.body.classList.contains('hide');
  $('#sum').innerHTML = `
    <div class="hero"><div class="htop"><small>Saldo bersih</small><button type="button" class="peek" data-peek>${hide ? 'Tampilkan' : 'Sembunyikan'}</button></div>
      <b class="big">${net < 0 ? '-' : ''}${rp(Math.abs(net))}</b>
      <div class="ratio">${piu + hut ? `<i class="a" style="flex:${piu}"></i><i class="b" style="flex:${hut}"></i>` : '<i style="flex:1"></i>'}</div>
      <div class="legend"><span>Piutang ${pp}%</span><span>Hutang ${piu + hut ? 100 - pp : 0}%</span></div>
      <span class="chip ${telat ? 'alert' : ''}">${telat ? `⚠ ${telat} jatuh tempo terlewat` : '✓ Tidak ada yang terlambat'}</span></div>
    <button type="button" class="sc in ${fTipe === 'piutang' ? 'on' : ''}" data-tipe="piutang" aria-pressed="${fTipe === 'piutang'}"><span class="ico">↓</span><small>Piutang · ke saya</small><b>${rp(piu)}</b></button>
    <button type="button" class="sc out ${fTipe === 'hutang' ? 'on' : ''}" data-tipe="hutang" aria-pressed="${fTipe === 'hutang'}"><span class="ico">↑</span><small>Hutang · saya</small><b>${rp(hut)}</b></button>`;
  const hue = (s) => {
    let h = 0;
    for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 360;
    return h;
  };
  const q = qs.trim().toLowerCase();
  const pEnd =
      fPer === '12'
        ? addMonths(today(), 11).slice(0, 7)
        : fPer === 'custom'
          ? $('#perTo').value
          : '',
    pFrom = fPer === 'custom' ? $('#perFrom').value : '';
  let list = all
    .flatMap((x) => x.c.sc.map((r) => ({ d: x.d, c: x.c, r })))
    .filter(
      ({ d, r }) =>
        (!pEnd || r.ym <= pEnd) &&
        (!pFrom || r.ym >= pFrom) &&
        (fTipe === 'semua' || d.tipe === fTipe) &&
        (fStat === 'semua' || (fStat === 'lunas') === r.lunas) &&
        (!q || (d.nama + ' ' + d.no_invoice).toLowerCase().includes(q)),
    );
  list.sort((a, b) => {
    if (a.r.lunas !== b.r.lunas) return a.r.lunas ? 1 : -1;
    const ja = a.r.due || '9999',
      jb = b.r.due || '9999';
    return ja !== jb ? (ja < jb ? -1 : 1) : String(b.d.tanggal) < String(a.d.tanggal) ? -1 : 1;
  });
  const ps = $('#perSum'),
    po = list.filter((x) => !x.r.lunas);
  ps.hidden = fPer === 'semua';
  if (fPer !== 'semua')
    ps.textContent = `Periode ini: ${po.length} tagihan · ${rp(po.reduce((a, x) => a + x.r.sisa, 0))}`;
  lastList = list;
  const cg = {};
  list.forEach((x) => {
    const k = ckey(x.d);
    (cg[k] = cg[k] || []).push(x);
  });
  const custs = Object.keys(cg)
    .map((k) => {
      const g = cg[k],
        open = g
          .filter((x) => !x.r.lunas)
          .sort((a, b) => ((a.r.due || '9999') < (b.r.due || '9999') ? -1 : 1));
      const pos = open.filter((x) => x.d.tipe === 'piutang').reduce((a, x) => a + x.r.sisa, 0),
        neg = open.filter((x) => x.d.tipe === 'hutang').reduce((a, x) => a + x.r.sisa, 0);
      const totAmt = g.reduce((a, x) => a + x.r.amt, 0),
        totPaid = g.reduce((a, x) => a + x.r.paid, 0);
      return {
        k,
        g,
        open,
        pos,
        neg,
        first: open[0],
        name: g[0].d.nama.trim(),
        pct: totAmt ? Math.min(100, (totPaid / totAmt) * 100) : 0,
        totAmt,
      };
    })
    .sort((a, b) => {
      if (!!a.open.length !== !!b.open.length) return a.open.length ? -1 : 1;
      const ja = a.first ? a.first.r.due || '9999' : '',
        jb = b.first ? b.first.r.due || '9999' : '';
      return ja !== jb ? (ja < jb ? -1 : 1) : a.name.localeCompare(b.name);
    });
  $('#count').textContent = custs.length + ' orang';
  $('#list').innerHTML = custs.length
    ? custs
        .map((c) => {
          const mixed = c.pos > 0 && c.neg > 0,
            val = mixed ? c.pos - c.neg : c.pos || c.neg,
            cls = mixed ? (val >= 0 ? 'pos' : 'neg') : c.pos ? 'pos' : 'neg';
          const lbl = mixed ? 'Saldo' : c.pos ? 'Piutang' : c.neg ? 'Hutang' : '';
          return `<article class="card" data-cust="${esc(c.k)}">
      <div class="thumb av">${esc(c.name.charAt(0).toUpperCase())}</div>
      <div class="mid"><b>${esc(c.name)}</b><small>${c.open.length ? `${c.open.length} tagihan` : 'Semua lunas'} · ${new Set(c.g.map((x) => x.d.id)).size} catatan</small><div class="bar"><i style="width:${c.pct}%"></i></div></div>
      <div class="rt"><b class="amt ${c.open.length ? cls : 'pos'}">${rp(c.open.length ? Math.abs(val) : c.totAmt)}</b><small>${lbl}</small><br>${c.first ? badge(c.first.d, c.first.c, c.first.r) : '<span class="badge lunas">Lunas</span>'}</div>
      ${itemList(c.g)}
    </article>`;
        })
        .join('')
    : `<div class="empty">${fStat === 'aktif' && debts.length ? 'Semua tagihan sudah lunas' : 'Belum ada catatan.<br>Tekan <b>＋ Catat</b> untuk menambah.'}</div>`;
}
function itemList(rows) {
  const m = new Map();
  rows.forEach((x) => m.set(x.d.id, x));
  const all = [...m.values()].sort((a, b) => (a.c.st === 'lunas') - (b.c.st === 'lunas'));
  return `<ul class="items">${all
    .slice(0, 3)
    .map(
      ({ d, c }) =>
        `<li><span><em>${esc(ketOf(d) || 'Tanpa keterangan')}</em><small>Total ${rp(d.jumlah)}${tenorOf(d) > 1 ? ` · ${tenorOf(d)}× ${rp(c.sc[0].amt)}` : ''}</small></span><span class="val"><b class="${c.st === 'lunas' ? 'pos' : d.tipe === 'piutang' ? 'pos' : 'neg'}">${c.st === 'lunas' ? 'Lunas' : rp(c.sisa)}</b><small>${c.st === 'lunas' ? '' : 'sisa ' + (d.tipe === 'piutang' ? 'piutang' : 'hutang')}</small></span></li>`,
    )
    .join(
      '',
    )}${all.length > 3 ? `<li class="more">+${all.length - 3} barang lainnya</li>` : ''}</ul>`;
}
const ckey = (d) => String(d.nama).trim().toLowerCase();
let lastList = [],
  curCust = null;
function cardHtml({ d, c, r }) {
  const pct = r.amt ? Math.min(100, Math.max(0, (r.paid / r.amt) * 100)) : 0;
  return `<article class="card" data-id="${esc(d.id)}">
    <div class="thumb">${d.foto_id ? `<img loading="lazy" src="${esc(photoSrc(d.foto_id, 200))}" alt="">` : '—'}</div>
    <div class="mid"><b>${esc(d.no_invoice)}</b><small>${r.n > 1 ? `Cicilan ${r.i + 1}/${r.n}` : fmtD(d.tanggal)} · ${d.tipe === 'piutang' ? 'Piutang' : 'Hutang'}</small>${r.n > 1 ? `<small>Sisa hutang setelah ini: <b style="display:inline;font-size:12px">${rp(c.sc.slice(r.i + 1).reduce((a, x) => a + x.amt, 0))}</b></small>` : ''}<div class="bar"><i style="width:${pct}%"></i></div></div>
    <div class="rt"><b class="amt ${d.tipe === 'piutang' ? 'pos' : 'neg'}">${rp(r.lunas ? r.amt : r.sisa)}</b><br>${badge(d, c, r)}</div>
  </article>`;
}
function monthGroups(rows) {
  const groups = {};
  rows.forEach((x) => {
    (groups[x.r.ym] = groups[x.r.ym] || []).push(x);
  });
  return Object.keys(groups)
    .sort()
    .map((k) => {
      const g = groups[k],
        open = g.filter((x) => !x.r.lunas),
        tot = open.reduce((a, x) => a + x.r.sisa, 0);
      return (
        `<div class="mhead"><span>${open.length ? 'TAGIHAN' : 'LUNAS'} · <b>${fmtBln(k)}</b></span><span>${open.length ? rp(tot) : ''}</span></div>` +
        g.map(cardHtml).join('')
      );
    })
    .join('');
}
function debtCards(rows) {
  const m = new Map();
  rows.forEach((x) => {
    if (!m.has(x.d.id)) m.set(x.d.id, x);
  });
  return [...m.values()]
    .sort((a, b) => {
      const la = a.c.st === 'lunas',
        lb = b.c.st === 'lunas';
      if (la !== lb) return la ? 1 : -1;
      const ja = a.c.due || '9999',
        jb = b.c.due || '9999';
      return ja !== jb ? (ja < jb ? -1 : 1) : String(b.d.tanggal) < String(a.d.tanggal) ? -1 : 1;
    })
    .map(({ d, c }) => {
      const n = tenorOf(d),
        pct = Math.min(100, Math.max(0, (c.paid / Number(d.jumlah)) * 100)),
        lunas = c.st === 'lunas';
      return `<article class="card" data-id="${esc(d.id)}">
      <div class="thumb">${d.foto_id ? `<img loading="lazy" src="${esc(photoSrc(d.foto_id, 200))}" alt="">` : '—'}</div>
      <div class="mid"><b>${esc(ketOf(d) || 'Tanpa keterangan')}</b>
        <small>${esc(d.no_invoice)} · ${fmtD(d.tanggal)} · ${d.tipe === 'piutang' ? 'Piutang' : 'Hutang'}</small>
        <small>Total ${rp(d.jumlah)} · terbayar ${rp(c.paid)}</small>
        ${n > 1 ? `<small>${n}× ${rp(c.sc[0].amt)} per bulan${c.nxt ? ` · cicilan ${c.nxt.i + 1}/${n}` : ''}</small>` : ''}
        <div class="bar"><i style="width:${pct}%"></i></div></div>
      <div class="rt"><b class="amt ${d.tipe === 'piutang' ? 'pos' : 'neg'}">${rp(lunas ? d.jumlah : c.sisa)}</b><small>${lunas ? '' : 'sisa'}</small><br>${badge(d, c)}</div>
    </article>`;
    })
    .join('');
}
function openCust(k, keep) {
  curCust = k;
  const rows = lastList.filter((x) => ckey(x.d) === k);
  if (!rows.length) {
    closeM('#mCust');
    return;
  }
  const open = rows.filter((x) => !x.r.lunas),
    pos = open.filter((x) => x.d.tipe === 'piutang').reduce((a, x) => a + x.r.sisa, 0),
    neg = open.filter((x) => x.d.tipe === 'hutang').reduce((a, x) => a + x.r.sisa, 0);
  $('#custBody').innerHTML =
    `<div class="dhead"><h2>${esc(rows[0].d.nama.trim())}</h2><button type="button" class="tutup" data-close>✕ Tutup</button></div>
    ${pos ? `<div class="kv"><span>Piutang (ke saya)</span><span><b class="pos">${rp(pos)}</b></span></div>` : ''}
    ${neg ? `<div class="kv"><span>Hutang (saya)</span><span><b class="neg">${rp(neg)}</b></span></div>` : ''}
    ${!open.length ? '<div class="kv"><span>Status</span><span><b class="pos">Semua lunas</b></span></div>' : ''}
    <div class="sec">Catatan hutang</div>
    ${debtCards(rows)}
    <details style="margin-top:14px"><summary style="cursor:pointer;font-weight:700;font-size:14px;padding:6px 0">Tagihan per bulan</summary>${monthGroups(rows)}</details>`;
  openM('#mCust');
}

/* ---------- modal ---------- */
const openM = (id) => {
  $(id).hidden = false;
  document.body.style.overflow = 'hidden';
};
const closeM = (id) => {
  $(id).hidden = true;
  if (document.querySelectorAll('.modal-bg:not([hidden])').length === 0)
    document.body.style.overflow = '';
};
document.querySelectorAll('.modal-bg').forEach((m) => {
  m.addEventListener('mousedown', (e) => {
    if (e.target === m) closeM('#' + m.id);
  });
  m.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) closeM('#' + m.id);
  });
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape')
    document.querySelectorAll('.modal-bg:not([hidden])').forEach((m) => closeM('#' + m.id));
});
function bindSeg(sel, cb) {
  $(sel).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $(sel)
      .querySelectorAll('button')
      .forEach((x) => x.classList.toggle('on', x === b));
    cb(b.dataset.v);
  });
}
function setSeg(sel, v) {
  $(sel)
    .querySelectorAll('button')
    .forEach((x) => x.classList.toggle('on', x.dataset.v === v));
}
bindSeg('#segTipe', (v) => {
  fTipe = v;
  render();
});
bindSeg('#segStat', (v) => {
  fStat = v;
  render();
});
bindSeg('#segPer', (v) => {
  fPer = v;
  $('#perRange').hidden = v !== 'custom';
  if (v === 'custom' && !$('#perFrom').value) {
    $('#perFrom').value = today().slice(0, 7);
    $('#perTo').value = addMonths(today(), 11).slice(0, 7);
  }
  render();
});
$('#perFrom').addEventListener('input', render);
$('#perTo').addEventListener('input', render);
$('#q').addEventListener('input', (e) => {
  qs = e.target.value;
  render();
});
$('#list').addEventListener('click', (e) => {
  const c = e.target.closest('.card');
  if (c) openCust(c.dataset.cust);
});
$('#custBody').addEventListener('click', (e) => {
  const c = e.target.closest('.card');
  if (c) openDetail(c.dataset.id);
});
$('#btnSync').onclick = load;
const SVG = (p) =>
  `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px" aria-hidden="true">${p}</svg>`;
function setTheme(t, save) {
  document.documentElement.dataset.theme = t;
  const dark = t === 'dark',
    b = $('#btnTheme'),
    label = dark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap';
  b.innerHTML = SVG(
    dark
      ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'
      : '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  );
  b.title = label;
  b.setAttribute('aria-label', label);
  document.querySelector('meta[name="theme-color"]').content = dark ? '#0b0c09' : '#eef0ea';
  if (save)
    try {
      localStorage.setItem('ch_theme', t);
    } catch (e) {}
}
setTheme(document.documentElement.dataset.theme);
$('#btnTheme').onclick = () =>
  setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', true);
if (localStorage.getItem('ch_hide') === '1') document.body.classList.add('hide');
$('#sum').addEventListener('click', (e) => {
  if (e.target.closest('[data-peek]')) {
    localStorage.setItem('ch_hide', document.body.classList.toggle('hide') ? '1' : '0');
    render();
    return;
  }
  const b = e.target.closest('[data-tipe]');
  if (!b) return;
  fTipe = fTipe === b.dataset.tipe ? 'semua' : b.dataset.tipe;
  setSeg('#segTipe', fTipe);
  render();
});

/* ---------- form catat ---------- */
let editId = null,
  tipeVal = 'piutang',
  fp = { nw: null, old: '', rm: false };
bindSeg('#fTipe', (v) => (tipeVal = v));
const numFmt = (el) =>
  el.addEventListener('input', () => {
    const n = el.value.replace(/\D/g, '');
    el.value = n ? Number(n).toLocaleString('id-ID') : '';
  });
const num = (s) => Number(String(s).replace(/\D/g, '')) || 0;
numFmt($('#fJumlah'));
function cicPrev() {
  const j = num($('#fJumlah').value),
    n = num($('#fTenor').value),
    jt = $('#fJt').value || $('#fTgl').value;
  $('#fCicPrev').textContent =
    j && n > 1
      ? `${n} bulan × ± ${rp(Math.floor(j / n))} per bulan` +
        (jt ? ` · ${fmtBln(jt.slice(0, 7))} s/d ${fmtBln(addMonths(jt, n - 1).slice(0, 7))}` : '')
      : '';
}
function setTenorUI(n) {
  const preset = [1, 6, 12, 24].includes(n);
  setSeg('#fTenorSeg', preset ? String(n) : 'c');
  $('#fTenorBox').hidden = preset;
  $('#fTenor').value = n > 1 ? n : '';
  cicPrev();
}
$('#fTenorSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.v === 'c') {
    setSeg('#fTenorSeg', 'c');
    $('#fTenorBox').hidden = false;
    $('#fTenor').value = '';
    $('#fTenor').focus();
    cicPrev();
  } else setTenorUI(+b.dataset.v);
});
$('#fJt').addEventListener('input', cicPrev);
$('#fTgl').addEventListener('input', cicPrev);
$('#fJumlah').addEventListener('input', cicPrev);
$('#fTenor').addEventListener('input', cicPrev);
function fPrevRender() {
  const src = fp.nw || (!fp.rm && fp.old ? photoSrc(fp.old, 800) : '');
  $('#fPrev').innerHTML = src
    ? `<img src="${esc(src)}" alt="Foto invoice">`
    : '<small>Belum ada foto</small>';
  $('#fDel').hidden = !src;
}
function openForm(id) {
  editId = id || null;
  const d = id ? debts.find((x) => x.id === id) : null;
  $('#fTitle').textContent = d ? 'Ubah Catatan' : 'Catat Baru';
  tipeVal = d ? d.tipe : 'piutang';
  setSeg('#fTipe', tipeVal);
  $('#fNama').value = d ? d.nama : '';
  $('#fJumlah').value = d ? Number(d.jumlah).toLocaleString('id-ID') : '';
  $('#fTgl').value = d ? String(d.tanggal).slice(0, 10) : today();
  $('#fJt').value = d ? String(d.jatuh_tempo || '').slice(0, 10) : '';
  $('#fKet').value = d ? ketOf(d) : '';
  setTenorUI(d ? tenorOf(d) : 1);
  fp = { nw: null, old: d ? String(d.foto_id || '') : '', rm: false };
  fPrevRender();
  closeM('#mDet');
  openM('#mForm');
}
$('#fab').onclick = () => openForm();
$('#fCam').onclick = () => $('#fFile').click();
$('#fFile').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    fp.nw = await compress(f);
    fp.rm = false;
    fPrevRender();
  } catch (er) {
    toast(er.message, true);
  }
};
$('#fDel').onclick = () => {
  fp.nw = null;
  fp.rm = true;
  fPrevRender();
};
$('#fForm').onsubmit = (e) => {
  e.preventDefault();
  const jumlah = num($('#fJumlah').value);
  if (num($('#fTenor').value) > 1 && !$('#fJt').value) {
    toast('Isi jatuh tempo untuk cicilan pertama', true);
    return;
  }
  if (!jumlah) {
    toast('Jumlah harus lebih dari 0', true);
    return;
  }
  const old = editId ? debts.find((x) => x.id === editId) : null,
    tgl = $('#fTgl').value;
  const debt = {
    id: editId || uid('D'),
    no_invoice: old ? old.no_invoice : nextInv(tgl),
    tanggal: tgl,
    nama: $('#fNama').value.trim(),
    tipe: tipeVal,
    jumlah,
    jatuh_tempo: $('#fJt').value,
    keterangan: (
      $('#fKet').value.trim() +
      (num($('#fTenor').value) > 1 ? ` [cicilan:${Math.min(120, num($('#fTenor').value))}]` : '')
    ).trim(),
  };
  const id = debt.id;
  run(async () => {
    apply(await call('saveDebt', { debt, foto: fp.nw, hapusFoto: fp.rm && !fp.nw }));
    closeM('#mForm');
    toast('Tersimpan');
    openDetail(id);
  });
};

/* ---------- konfirmasi (pengganti confirm() bawaan browser) ---------- */
function askDel(title, msg) {
  return new Promise((res) => {
    $('#askT').textContent = title;
    $('#askM').textContent = msg;
    $('#mAsk').hidden = false;
    const done = (v) => {
      $('#mAsk').hidden = true;
      $('#askYes').onclick = $('#askNo').onclick = $('#mAsk').onclick = null;
      res(v);
    };
    $('#askYes').onclick = () => done(true);
    $('#askNo').onclick = () => done(false);
    $('#mAsk').onclick = (e) => {
      if (e.target.id === 'mAsk') done(false);
    };
  });
}
/* ---------- detail ---------- */
let payFoto = null,
  editPid = null,
  pre = null;
function openDetail(id, keep) {
  const d = debts.find((x) => x.id === id);
  if (!d) {
    closeM('#mDet');
    return;
  }
  curId = id;
  const c = calc(d);
  const ps = pays
    .filter((p) => p.hutang_id === id)
    .sort((a, b) => (String(a.tanggal) < String(b.tanggal) ? -1 : 1));
  if (!keep) editPid = null;
  const editing = editPid ? pays.find((p) => p.id === editPid) : null;
  const keepVals =
    pre ||
    (keep
      ? {
          j: $('#pJml') && $('#pJml').value,
          t: $('#pTgl') && $('#pTgl').value,
          n: $('#pCat') && $('#pCat').value,
        }
      : {});
  pre = null;
  if (!keep) payFoto = null;
  $('#dBody').innerHTML = `
    <div class="dhead"><h2>${esc(d.nama)} <small style="font-weight:400">· ${d.tipe === 'piutang' ? 'Piutang' : 'Hutang'}</small></h2><button type="button" class="tutup" data-close>✕ Tutup</button></div>
    <div class="dcols"><div>
    ${tenorOf(d) > 1 ? `<div class="plan"><small>Tagihan per bulan</small><b>${rp(c.sc[0].amt)}</b><small>× ${tenorOf(d)} bulan · ${c.nxt ? `Cicilan ${c.nxt.i + 1}/${tenorOf(d)}, sisa ${rp(c.nxt.sisa)}` : 'Semua cicilan lunas'}</small></div>` : ''}
    <div class="kv"><span>No. invoice</span><span>${esc(d.no_invoice)}</span></div>
    <div class="kv"><span>Tanggal</span><span>${fmtD(d.tanggal)}</span></div>
    <div class="kv"><span>${tenorOf(d) > 1 ? 'Cicilan berikutnya' : 'Jatuh tempo'}</span><span>${fmtD(c.due)} ${badge(d, c)}</span></div>
    <div class="kv"><span>Total</span><span><b>${rp(d.jumlah)}</b></span></div>
    <div class="kv"><span>Terbayar</span><span>${rp(c.paid)}</span></div>
    <div class="kv"><span>Sisa</span><span><b class="${c.st === 'lunas' ? 'pos' : d.tipe === 'piutang' ? 'pos' : 'neg'}">${rp(Math.max(0, c.sisa))}</b></span></div>
    ${ketOf(d) ? `<div class="kv"><span>Keterangan</span><span>${esc(ketOf(d))}</span></div>` : ''}
    ${d.foto_id ? `<div class="photo-big"><div class="sec">Foto invoice</div><a href="${esc(photoLink(d.foto_id))}" target="_blank" rel="noopener"><img src="${esc(photoSrc(d.foto_id, 1000))}" alt="Foto invoice"></a></div>` : ''}
    </div>${
      tenorOf(d) > 1
        ? `<div><div class="sec">Jadwal cicilan</div><table class="jdw"><thead><tr><th>Bulan</th><th>Cicilan</th><th>Dibayar</th><th>Sisa hutang</th><th>Tempo</th></tr></thead><tbody><tr class="awal"><td colspan="3">Total awal</td><td><b>${Math.round(d.jumlah).toLocaleString('id-ID')}</b></td><td></td></tr>${(() => {
            let left = Number(d.jumlah);
            const f = (n) => Math.round(n).toLocaleString('id-ID');
            return c.sc
              .map((r) => {
                left -= r.amt;
                return `<tr class="${r.lunas ? 'ok' : ''}"><td>${r.i + 1}. ${BLN[+r.ym.slice(5) - 1]} ${r.ym.slice(2, 4)}</td><td>${f(r.amt)}</td><td>${r.paid ? f(r.paid) : '–'}</td><td><b>${f(left)}</b></td><td>${r.lunas ? '<span class="badge lunas">Lunas</span>' : r.due < today() ? `<span class="badge telat">Telat ${daysBetween(r.due, today())} hr</span>` : `<span class="badge">${+r.due.slice(8)} ${BLN[+r.due.slice(5, 7) - 1]}</span>`}</td></tr>`;
              })
              .join('');
          })()}</tbody></table></div>`
        : ''
    }
    <div>
    <div class="sec">Riwayat pembayaran${ps.length ? ` <small>· ${ps.length}× · ${rp(c.paid)}</small>` : ''}</div>
    ${
      ps.length
        ? (() => {
            const row = (p) => `<div class="pay">
      ${p.foto_id ? `<a href="${esc(photoLink(p.foto_id))}" target="_blank" rel="noopener"><img src="${esc(photoSrc(p.foto_id, 200))}" alt="Bukti"></a>` : ''}
      <div class="pi"><b>${rp(p.jumlah)}</b><br><small>${fmtD(p.tanggal)}${p.catatan ? ' · ' + esc(p.catatan) : ''}</small></div>
      <button class="edit" data-act="editpay" data-pid="${esc(p.id)}" title="Ubah">✎</button>
      <button class="x" data-act="delpay" data-pid="${esc(p.id)}" title="Hapus">✕</button></div>`,
              nw = ps.slice().reverse();
            return (
              nw.slice(0, 2).map(row).join('') +
              (nw.length > 2
                ? `<details class="old"${editing ? ' open' : ''}><summary>Lihat ${nw.length - 2} pembayaran lainnya</summary><div>${nw.slice(2).map(row).join('')}</div></details>`
                : '')
            );
          })()
        : '<small>Belum ada pembayaran.</small>'
    }
    ${
      c.st !== 'lunas' || editing
        ? `<div class="payform"><div class="sec">${editing ? 'Ubah pembayaran' : 'Catat pembayaran'}</div>
    <div class="row2">
      <input id="pJml" aria-label="Jumlah" inputmode="numeric" value="${esc(keepVals.j || '')}" placeholder="Jumlah ${Math.round(c.nxt ? c.nxt.sisa : c.sisa).toLocaleString('id-ID')}">
      <input id="pTgl" aria-label="Tanggal" type="date" value="${esc(keepVals.t || today())}">
    </div>
    <input id="pCat" aria-label="Catatan" value="${esc(keepVals.n || '')}" placeholder="Catatan: transfer, tunai, dll.">
    <div class="pbtn">
      <button class="btn sm" data-act="payfoto">${payFoto || (editing && editing.foto_id) ? 'Ganti bukti' : 'Bukti'}</button>
      <button class="btn sm" data-act="lunasi">${tenorOf(d) > 1 ? 'Isi cicilan' : 'Isi penuh'}</button>
      <button class="btn sm pri" data-act="addpay">Simpan</button>
    </div>
    ${payFoto ? `<div class="prev"><img src="${esc(payFoto)}" alt="Bukti"></div>` : ''}
    <input type="file" id="pFile" accept="image/*" hidden>
    ${editing ? '<button class="btn sm" data-act="cancelpay">Batal ubah</button>' : ''}</div>`
        : ''
    }
    </div></div>
    <div class="act" style="flex-wrap:wrap">
      <button class="btn" data-act="inv">Invoice</button>
      <button class="btn" data-act="edit">Ubah</button>
      <button class="btn danger" data-act="del">Hapus</button>
    </div>`;
  const j = $('#pJml');
  if (j) numFmt(j);
  openM('#mDet');
}
$('#dBody').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act,
    d = debts.find((x) => x.id === curId);
  if (!d) return;
  if (act === 'edit') openForm(d.id);
  else if (act === 'inv') openInvoice(d.id);
  else if (act === 'lunasi') {
    const c = calc(d);
    $('#pJml').value = Math.max(0, Math.round(c.nxt ? c.nxt.sisa : c.sisa)).toLocaleString('id-ID');
  } else if (act === 'payfoto') $('#pFile').click();
  else if (act === 'editpay') {
    const p = pays.find((x) => x.id === b.dataset.pid);
    if (!p) return;
    editPid = p.id;
    payFoto = null;
    pre = {
      j: Number(p.jumlah).toLocaleString('id-ID'),
      t: String(p.tanggal).slice(0, 10),
      n: p.catatan || '',
    };
    openDetail(d.id, true);
    setTimeout(() => {
      const e = $('#pJml');
      if (e) e.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 50);
  } else if (act === 'cancelpay') {
    editPid = null;
    payFoto = null;
    openDetail(d.id);
  } else if (act === 'addpay' && editPid) {
    const jml = num($('#pJml').value);
    if (!jml) {
      toast('Isi jumlah pembayaran', true);
      return;
    }
    const old = pays.find((x) => x.id === editPid),
      pay = {
        id: editPid,
        hutang_id: d.id,
        tanggal: $('#pTgl').value || today(),
        jumlah: jml,
        catatan: $('#pCat').value.trim(),
      };
    run(async () => {
      let j,
        lost = false;
      try {
        j = await call('updatePayment', { pay, foto: payFoto });
      } catch (e) {
        if (isDemo()) throw e;
        await call('deletePayment', { id: editPid });
        j = await call('addPayment', { pay, foto: payFoto });
        lost = !!(old && old.foto_id && !payFoto);
      }
      editPid = null;
      payFoto = null;
      apply(j);
      toast(
        lost
          ? 'Pembayaran diubah (bukti lama terhapus, unggah ulang bila perlu)'
          : 'Pembayaran diubah',
      );
      openDetail(d.id);
    });
  } else if (act === 'addpay') {
    const jml = num($('#pJml').value);
    if (!jml) {
      toast('Isi jumlah pembayaran', true);
      return;
    }
    const pay = {
      id: uid('P'),
      hutang_id: d.id,
      tanggal: $('#pTgl').value || today(),
      jumlah: jml,
      catatan: $('#pCat').value.trim(),
    };
    run(async () => {
      apply(await call('addPayment', { pay, foto: payFoto }));
      payFoto = null;
      toast('Pembayaran dicatat');
      openDetail(d.id);
    });
  } else if (act === 'delpay') {
    const pid = b.dataset.pid;
    askDel(
      'Hapus pembayaran?',
      'Pembayaran ini akan dihapus dan sisa tagihan dihitung ulang.',
    ).then((ok) => {
      if (ok)
        run(async () => {
          apply(await call('deletePayment', { id: pid }));
          toast('Pembayaran dihapus');
        });
    });
  } else if (act === 'del') {
    const did = d.id;
    askDel(
      'Hapus catatan?',
      `"${d.nama}" beserta semua pembayaran dan fotonya akan dihapus permanen.`,
    ).then((ok) => {
      if (ok)
        run(async () => {
          apply(await call('deleteDebt', { id: did }));
          closeM('#mDet');
          curId = null;
          toast('Catatan dihapus');
        });
    });
  }
});
$('#dBody').addEventListener('change', async (e) => {
  if (e.target.id !== 'pFile') return;
  const f = e.target.files[0];
  if (!f) return;
  try {
    payFoto = await compress(f);
    openDetail(curId, true);
  } catch (er) {
    toast(er.message, true);
  }
});

/* ---------- invoice ---------- */
const BLN_FULL = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];
const fmtBln = (ym) => {
  const [y, m] = ym.split('-');
  return BLN_FULL[m - 1] + ' ' + y;
};
let invId = null;
function openInvoice(id, ym) {
  const d = debts.find((x) => x.id === id);
  if (!d) return;
  invId = id;
  const all = pays
    .filter((p) => p.hutang_id === id)
    .sort((a, b) => (String(a.tanggal) < String(b.tanggal) ? -1 : 1));
  // bulan default: bulan pembayaran terakhir, atau bulan ini bila belum ada pembayaran
  if (!ym) ym = all.length ? String(all[all.length - 1].tanggal).slice(0, 7) : today().slice(0, 7);
  $('#invBln').value = ym;
  const cI = calc(d),
    inst = cI.sc.find((x) => x.ym === ym);
  const bulanIni = all.filter((p) => String(p.tanggal).slice(0, 7) === ym);
  const dibayar = bulanIni.reduce((a, p) => a + Number(p.jumlah), 0);
  const bukti = bulanIni.filter((p) => p.foto_id);
  $('#invPaper').innerHTML = `
    <div class="inv-h"><div><h1>INVOICE</h1><div class="mu">${esc(d.no_invoice)}</div></div>
      <div class="inv-r">Periode: <b>${fmtBln(ym)}</b></div></div>
    <div class="inv-p"><div><small>ATAS NAMA</small><b>${esc(d.nama)}</b>${ketOf(d) ? `<div class="mu">${esc(ketOf(d))}</div>` : ''}${inst && inst.n > 1 ? `<div class="mu">Cicilan ke-${inst.i + 1} dari ${inst.n} · Tagihan ${rp(inst.amt)} · ${inst.lunas ? 'Terbayar' : 'Sisa ' + rp(inst.sisa)}</div>` : ''}</div></div>
    ${
      bulanIni.length
        ? `<table><thead><tr><th>Pembayaran</th><th>Jumlah</th></tr></thead><tbody>
      ${bulanIni.map((p) => `<tr><td>${fmtD(p.tanggal)}${p.catatan ? ' · ' + esc(p.catatan) : ''}</td><td>${rp(p.jumlah)}</td></tr>`).join('')}
      <tr class="tot"><td>Total dibayar</td><td>${rp(dibayar)}</td></tr>
    </tbody></table>`
        : '<p class="mu">Tidak ada pembayaran pada bulan ini.</p>'
    }
    ${bukti.length ? `<div class="lamp"><small>BUKTI PEMBAYARAN</small>${bukti.map((p) => `<img src="${esc(photoSrc(p.foto_id, 1000))}" alt="Bukti ${fmtD(p.tanggal)}">`).join('')}</div>` : ''}
    <div class="foot">Dicetak ${fmtD(today())} · Catatan Hutang</div>`;
  const wa = $('#invWA');
  if (bulanIni.length) {
    const msg =
      d.tipe === 'piutang'
        ? `Halo ${d.nama}, pembayaran ${d.no_invoice} bulan ${fmtBln(ym)} sebesar ${rp(dibayar)} sudah kami terima. Terima kasih 🙏`
        : `Halo ${d.nama}, pembayaran ${d.no_invoice} bulan ${fmtBln(ym)} sebesar ${rp(dibayar)} sudah saya bayarkan. Terima kasih 🙏`;
    wa.href = 'https://wa.me/?text=' + encodeURIComponent(msg);
    wa.hidden = false;
  } else wa.hidden = true;
  openM('#mInv');
}
$('#invBln').addEventListener('change', (e) => {
  if (e.target.value && invId) openInvoice(invId, e.target.value);
});
$('#invPng').onclick = async () => {
  const el = $('#invPaper'),
    d = debts.find((x) => x.id === invId);
  if (!window.html2canvas) {
    toast('Pustaka gambar belum termuat. Cek koneksi internet.', true);
    return;
  }
  $('#busy').hidden = false;
  try {
    await Promise.all(
      [...el.querySelectorAll('img')].map((i) =>
        i.complete
          ? 1
          : new Promise((r) => {
              i.onload = i.onerror = r;
            }),
      ),
    );
    let cv,
      noImg = false;
    const opt = {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
      scrollX: 0,
      scrollY: -window.scrollY,
    };
    try {
      cv = await html2canvas(el, opt);
    } catch (e) {
      noImg = true;
      cv = await html2canvas(
        el,
        Object.assign(opt, { ignoreElements: (n) => n.tagName === 'IMG' }),
      );
    }
    const blob = await new Promise((res, rej) => {
      try {
        cv.toBlob((b) => (b ? res(b) : rej(new Error('x'))), 'image/png');
      } catch (e) {
        rej(e);
      }
    });
    const name = `${d ? d.no_invoice : 'invoice'}_${$('#invBln').value}.png`;
    const url = URL.createObjectURL(blob),
      a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(noImg ? 'PNG tersimpan (foto bukti tidak ikut, diblokir browser)' : 'PNG tersimpan');
  } catch (e) {
    toast('Gagal membuat PNG', true);
  } finally {
    $('#busy').hidden = true;
  }
};

/* ---------- pengaturan ---------- */
$('#btnSet').onclick = () => {
  $('#sOwner').value = S.owner || '';
  openM('#mSet');
};
$('#fSet').onsubmit = (e) => {
  e.preventDefault();
  S.owner = $('#sOwner').value.trim();
  localStorage.setItem('ch_set', JSON.stringify({ owner: S.owner }));
  closeM('#mSet');
  render();
  load();
};

/* ---------- login admin ---------- */
/* Username & password diperiksa oleh Apps Script, jadi satu akun berlaku di semua perangkat. */
const SESS_K = 'ch_sess2',
  DAY30 = 30 * 864e5;
['ch_auth', 'ch_sess'].forEach((k) => {
  try {
    localStorage.removeItem(k);
    sessionStorage.removeItem(k);
  } catch (e) {}
});
localStorage.setItem('ch_set', JSON.stringify({ owner: S.owner || '' }));
const getSess = () => {
  try {
    const x = JSON.parse(sessionStorage.getItem(SESS_K) || localStorage.getItem(SESS_K) || 'null');
    return x && x.exp > Date.now() ? x : null;
  } catch (e) {
    return null;
  }
};
const clearSess = () => {
  try {
    sessionStorage.removeItem(SESS_K);
    localStorage.removeItem(SESS_K);
  } catch (e) {}
};
function setSess(rem) {
  clearSess();
  try {
    (rem ? localStorage : sessionStorage).setItem(
      SESS_K,
      JSON.stringify({ user: S.user, key: S.key, exp: Date.now() + (rem ? DAY30 : 864e5) }),
    );
  } catch (e) {}
}
function lErr(m) {
  const e = $('#lErr');
  e.textContent = m || '';
  e.hidden = !m;
  return false;
}
function showLogin(msg) {
  $('#aU').value = '';
  $('#aP').value = '';
  $('#aP').type = 'password';
  lErr(msg);
  $('#login').hidden = false;
  setTimeout(() => $('#aU').focus(), 50);
}
function enterApp() {
  document.body.classList.remove('locked');
  $('#login').hidden = true;
  $('#aU').value = '';
  $('#aP').value = '';
  render();
  load();
}
function lockApp(msg) {
  clearSess();
  delete S.user;
  delete S.key;
  debts = [];
  pays = [];
  curId = null;
  curCust = null;
  document.querySelectorAll('.modal-bg').forEach((m) => (m.hidden = true));
  render();
  document.body.classList.add('locked');
  showLogin(typeof msg === 'string' ? msg : '');
}
$('#aEye').onclick = () => {
  $('#aP').type = $('#aP').type === 'password' ? 'text' : 'password';
};
$('#fLogin').onsubmit = async (e) => {
  e.preventDefault();
  lErr('');
  const u = $('#aU').value.trim().toLowerCase(),
    p = $('#aP').value,
    btn = $('#aGo');
  if (!u || !p) return lErr('Isi username dan password');
  btn.disabled = true;
  btn.textContent = 'Memeriksa…';
  try {
    S.user = u;
    S.key = p;
    await call('list');
    setSess($('#aRem').checked);
    enterApp();
  } catch (err) {
    delete S.user;
    delete S.key;
    lErr(err.message || String(err));
  } finally {
    btn.disabled = false;
    btn.textContent = 'Masuk';
  }
};
$('#btnOut').onclick = lockApp;

const sess = getSess();
if (sess) {
  S.user = sess.user;
  S.key = sess.key;
  enterApp();
} else showLogin();