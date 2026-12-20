const _be = document.getElementById("bootErr"); if (_be) _be.remove();
const SUPABASE_URL = "https://gxmwrbpxiggdnlfmoees.supabase.co/rest/v1";
const SUPABASE_KEY = "sb_publishable_eInwpZeqnoop62PwWI0zZw_YcwhIKy_";
const OLD_KEY = "catatan_hutang_v1"; // data lama di localStorage (untuk migrasi)
let debts = [];
let storeReady = true, myId = "";
function setBanner(t) { const b = document.getElementById("banner"); if (b) { b.textContent = t; b.hidden = !t; } }
let pending = 0;
function track(p) {
  pending++;
  document.body.classList.add("busy");
  return p.finally(() => { if (!--pending) document.body.classList.remove("busy"); });
}
const _fetch = window.fetch.bind(window);
window.fetch = (...a) => track(_fetch(...a));

const $ = (id) => document.getElementById(id);
const rupiah = (n) => "Rp " + Math.round(n).toLocaleString("id-ID");
const ymd = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
const today = () => ymd(new Date());
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const fmtDate = (d) => (d ? new Date(d + "T00:00:00").toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "-");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------- Supabase ---------- */
async function api(path = "", opts = {}, table = "debts") {
  const token = await getToken();
  const res = await fetch(`${SUPABASE_URL}/${table}${path}`, {
    ...opts,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
      ...opts.headers,
    },
  });
  if (res.status === 401) { storeSession(null); showLogin(); throw new Error("Sesi berakhir, silakan masuk lagi"); }
  if (!res.ok) throw new Error(await res.text());
  return opts.method && opts.method !== "GET" ? null : res.json();
}

/* ---------- Login (Supabase Auth) ---------- */
// Nama pengguna diubah menjadi alamat email internal. Pengguna cukup mengetik nama pengguna.
// Ganti domain ini jika dashboard Supabase menolaknya saat membuat akun.
const USER_DOMAIN = "hutang.app";
const hex = (str) => [...new TextEncoder().encode(str)].map((b) => b.toString(16).padStart(2, "0")).join("");
const normUser = (u) => u.trim().normalize("NFKC").toLowerCase();
function userEmails(input) {
  const v = normUser(input);
  if (!v) return [];
  if (v.includes("@")) return [v];
  const simple = /^[a-z0-9._-]+$/.test(v) ? v : "u-" + hex(v);
  const legacy = v.replace(/\s+/g, ".").replace(/[^a-z0-9._-]/g, "");
  return [...new Set([simple, legacy].filter((n) => n && n.length <= 64))].map((n) => `${n}@${USER_DOMAIN}`);
}
// Kata sandi diolah menjadi 64 karakter agar kata sandi sependek apa pun diterima Supabase
async function hashPw(user, pass) {
  if (!(window.crypto && crypto.subtle)) return pass;
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`cahaya-abadi:${normUser(user)}:${pass}`));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function loginWith(user, pass) {
  const emails = userEmails(user);
  if (!emails.length) throw new Error("Isi nama pengguna");
  const pws = [...new Set([await hashPw(user, pass), pass])]; // sandi lama (akun awal) tetap diterima
  let err;
  for (const email of emails) for (const password of pws) {
    try { return await authRequest("/token?grant_type=password", { email, password }); } catch (e) { err = e; }
  }
  throw err;
}
async function createAccount(user, pass) {
  const email = userEmails(user)[0];
  if (!email) throw new Error("Nama pengguna terlalu panjang atau kosong");
  return authRequest("/signup", { email, password: await hashPw(user, pass) });
}

const AUTH_URL = SUPABASE_URL.replace("/rest/v1", "/auth/v1");
const SESSION_KEY = "catatan_hutang_session";
let session = null;
try { session = JSON.parse(localStorage.getItem(SESSION_KEY)); } catch {}

function storeSession(data) {
  if (data) {
    session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: data.expires_at || Math.floor(Date.now() / 1000) + data.expires_in,
      email: (data.user && data.user.email) || (session && session.email) || "",
    };
  } else {
    session = null;
  }
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch {}
}

async function authRequest(path, body) {
  const res = await fetch(AUTH_URL + path, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error_description || data.msg || data.message || "Permintaan gagal");
  return data;
}

async function getToken() {
  if (!session) { showLogin(); throw new Error("Belum masuk"); }
  if (session.expires_at - 60 < Date.now() / 1000) {
    try {
      storeSession(await authRequest("/token?grant_type=refresh_token", { refresh_token: session.refresh_token }));
    } catch {
      storeSession(null); showLogin();
      throw new Error("Sesi berakhir, silakan masuk lagi");
    }
  }
  return session.access_token;
}

function showLogin() {
  document.body.classList.add("logged-out");
  debts = [];
  $("appView").hidden = true;
  $("navLinks").hidden = true;
  $("loginView").hidden = false;
}
function showApp() {
  document.body.classList.remove("logged-out");
  $("loginView").hidden = true;
  $("appView").hidden = false;
  $("navLinks").hidden = false;
  $("acctEmail").textContent = ((session && session.email) || "").replace("@" + USER_DOMAIN, "");
  route();
  resetIdle();
}
const normalize = (r) => ({ ...r, phone: r.phone || "", due: r.due || "", note: r.note || "", items: r.items || [], payments: r.payments || [] });
const toRow = (d) => ({ id: d.id, name: d.name, phone: d.phone, date: d.date, due: d.due || null, note: d.note, items: d.items, payments: d.payments });
const fetchDebts = () => api("?select=*&order=created_at.desc");
const upsertDebt = (d) => api("", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(toRow(d)) });
const removeDebt = (id) => api(`?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
const savePayments = (d) => api(`?id=eq.${encodeURIComponent(d.id)}`, { method: "PATCH", body: JSON.stringify({ payments: d.payments }) });
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove("show"), 2200);
}

const total = (d) => d.items.reduce((s, i) => s + i.qty * i.price, 0);
const paid = (d) => d.payments.reduce((s, p) => s + p.amount, 0);
const sisa = (d) => Math.max(0, total(d) - paid(d));
const isLunas = (d) => sisa(d) === 0;
const isTelat = (d) => !isLunas(d) && d.due && d.due < today();

/* ---------- Form bertahap ---------- */
let formItems = [], step = 1;
const STEPS = 4;
function goStep(n) {
  step = n;
  document.querySelectorAll(".step").forEach((el) => (el.hidden = +el.dataset.s !== n));
  $("sfill").style.width = (n / STEPS) * 100 + "%";
  document.querySelectorAll(".slabels span").forEach((el, i) => el.classList.toggle("on", i < n));
  $("wBack").hidden = n === 1;
  $("wNext").textContent = n === STEPS ? "Simpan Utang" : "Lanjut";
  if (n === STEPS) renderReview();
  const f = document.querySelector(`.step[data-s="${n}"] input`);
  if (f && matchMedia("(min-width: 861px)").matches) f.focus();
}
function renderItems() {
  $("itemList").innerHTML = formItems.map((i, k) =>
    `<div class="irow"><span><b>${esc(i.name)}</b><small>${i.qty} × ${rupiah(i.price)} = ${rupiah(i.qty * i.price)}</small></span><button type="button" aria-label="Hapus barang" onclick="formItems.splice(${k},1);renderItems()">&times;</button></div>`).join("");
}
function addFormItem() {
  const name = $("iName").value.trim(), qty = Number($("iQty").value) || 0, price = Number($("iPrice").value) || 0;
  if (!name) return false;
  if (qty < 1) { toast("Jumlah minimal 1"); return false; }
  formItems.push({ name, qty, price });
  $("iName").value = ""; $("iQty").value = 1; $("iPrice").value = "";
  renderItems(); $("iName").focus();
  return true;
}
const formTotal = () => formItems.reduce((s, i) => s + i.qty * i.price, 0);
function renderReview() {
  $("review").innerHTML = `<div><span>Pelanggan</span><b>${esc($("name").value.trim())}</b></div>
    ${$("phone").value ? `<div><span>No. HP</span><b>${esc($("phone").value)}</b></div>` : ""}
    <div><span>Tanggal</span><b>${fmtDate($("date").value)}</b></div><div><span>Jatuh tempo</span><b>${fmtDate($("due").value)}</b></div>
    ${formItems.map((i) => `<div><span>${esc(i.name)} ×${i.qty}</span><b>${rupiah(i.qty * i.price)}</b></div>`).join("")}
    <div class="tot"><span>Total utang</span><b>${rupiah(formTotal())}</b></div>`;
}
function validStep(n) {
  if (n === 1 && !$("name").value.trim()) { toast("Isi nama pelanggan dulu"); $("name").focus(); return false; }
  if (n === 2 && !$("date").value) { toast("Pilih tanggal transaksi"); return false; }
  if (n === 3) {
    if ($("iName").value.trim()) addFormItem();
    if (!formItems.length) { toast("Tambahkan minimal satu barang"); return false; }
  }
  return true;
}
function resetForm() {
  $("debtForm").reset();
  $("editId").value = "";
  formItems = [];
  $("date").value = today();
  $("iQty").value = 1;
  renderItems();
  $("formTitle").textContent = "Tambah hutang baru";
  $("cancelEdit").hidden = true;
  goStep(1);
}
$("addItem").onclick = addFormItem;
$("wBack").onclick = () => goStep(step - 1);
$("cancelEdit").onclick = () => { resetForm(); location.hash = "#daftar"; };
$("dueChips").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const x = new Date(($("date").value || today()) + "T00:00:00");
  x.setDate(x.getDate() + Number(b.dataset.d));
  $("due").value = ymd(x);
};
$("statusChips").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  $("filter").value = b.dataset.f;
  [...$("statusChips").children].forEach((x) => x.classList.toggle("on", x === b));
  renderList();
};

$("debtForm").onsubmit = async (e) => {
  e.preventDefault();
  if (!validStep(step)) return;
  if (step < STEPS) return goStep(step + 1);
  const id = $("editId").value;
  const data = { name: $("name").value.trim(), phone: $("phone").value.trim(), date: $("date").value, due: $("due").value, note: $("note").value.trim(), items: formItems.map((i) => ({ ...i })) };
  const existing = id && debts.find((d) => d.id === id);
  const debt = existing ? { ...existing, ...data } : { id: uid(), payments: [], ...data };
  try { await upsertDebt(debt); } catch (err) { console.error(err); return toast("Gagal menyimpan ke Supabase"); }
  if (existing) debts[debts.indexOf(existing)] = debt; else debts.unshift(debt);
  toast(existing ? "Hutang diperbarui" : "Hutang disimpan");
  resetForm();
  render();
  location.hash = "#daftar";
};

/* ---------- Tampilan ---------- */
const P = {
  home: "M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z", plus: "M12 5v14M5 12h14",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01", card: "M3 6h18v13H3zM3 10h18M7 15h3",
  gear: "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4",
  logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  check: "M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4L12 14l-3-3", clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2",
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  chart: "M3 3v18h18M7 15l4-4 3 3 5-6",
  bag: "M6 7h12l1 13H5zM9 7a3 3 0 0 1 6 0",
  cart: "M3 4h2l2.4 11h10.2l2-8H6.2M9 20h.01M17 20h.01", box: "M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8",
  user: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
};
function fillIcons() {
  document.querySelectorAll("i[data-i]:empty").forEach((el) => {
    el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[el.dataset.i]}"/></svg>`;
  });
}

const STATUS = { belum: ["Belum Dibayar", "warn"], sebagian: ["Dibayar Sebagian", "info"], lunas: ["Lunas", "ok"], telat: ["Terlambat", "bad"] };
const statusOf = (d) => (isLunas(d) ? "lunas" : isTelat(d) ? "telat" : paid(d) > 0 ? "sebagian" : "belum");
const badge = (d) => `<span class="badge ${STATUS[statusOf(d)][1]}">${STATUS[statusOf(d)][0]}</span>`;
const empty = (icon, t, sub = "") => `<div class="empty"><i data-i="${icon}"></i><b>${t}</b><span>${sub}</span></div>`;

function renderDashboard() {
  const sum = (f) => debts.reduce((s, d) => s + f(d), 0);
  $("statTotal").textContent = rupiah(sum(total));
  $("statPaid").textContent = rupiah(sum(paid));
  $("statSisa").textContent = rupiah(sum(sisa));
  $("statCount").textContent = debts.filter((d) => !isLunas(d)).length + " orang";

  const now = new Date();
  const months = [...Array(6)].map((_, i) => {
    const x = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    return { key: ymd(x).slice(0, 7), label: x.toLocaleDateString("id-ID", { month: "short" }), u: 0, p: 0 };
  });
  debts.forEach((d) => {
    const m = months.find((x) => x.key === d.date.slice(0, 7));
    if (m) m.u += total(d);
    d.payments.forEach((p) => { const q = months.find((x) => x.key === p.date.slice(0, 7)); if (q) q.p += p.amount; });
  });
  const max = Math.max(1, ...months.flatMap((m) => [m.u, m.p]));
  $("chart").innerHTML = debts.length
    ? months.map((m) => `<div class="mcol"><div class="bars"><span class="b u" style="height:${(m.u / max) * 100}%" title="Utang ${rupiah(m.u)}"></span><span class="b p" style="height:${(m.p / max) * 100}%" title="Bayar ${rupiah(m.p)}"></span></div>${m.label}</div>`).join("")
    : empty("chart", "Belum ada data", "Grafik muncul setelah Anda mencatat utang pertama.");

  const t = today(), in7 = ymd(new Date(Date.now() + 7 * 864e5));
  const open = debts.filter((d) => !isLunas(d) && d.due).sort((a, b) => a.due.localeCompare(b.due));
  const row = (d) => `<button class="mini" onclick="openDetail('${d.id}')"><span><b>${esc(d.name)}</b><small>Tempo ${fmtDate(d.due)}</small></span><strong>${rupiah(sisa(d))}</strong></button>`;
  const soon = open.filter((d) => d.due >= t && d.due <= in7), late = open.filter((d) => d.due < t);
  $("dueSoon").innerHTML = soon.length ? soon.map(row).join("") : empty("clock", "Tidak ada", "Tidak ada utang jatuh tempo 7 hari ke depan.");
  $("overdue").innerHTML = late.length ? late.map(row).join("") : empty("check", "Aman", "Tidak ada utang yang terlambat.");

  const ev = debts.flatMap((d) => [{ k: "u", date: d.date, txt: "Utang baru · " + d.name, amt: total(d) },
    ...d.payments.map((p) => ({ k: "p", date: p.date, txt: "Pembayaran · " + d.name, amt: p.amount }))])
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  $("activity").innerHTML = ev.length
    ? ev.map((e) => `<div class="act ${e.k}"><span><b>${esc(e.txt)}</b><small>${fmtDate(e.date)}</small></span><strong>${rupiah(e.amt)}</strong></div>`).join("")
    : empty("list", "Belum ada aktivitas", "Transaksi dan pembayaran terbaru tampil di sini.");
}

function renderList() {
  const q = $("search").value.trim().toLowerCase(), f = $("filter").value, a = $("dFrom").value, b = $("dTo").value;
  const sorters = { baru: (x, y) => y.date.localeCompare(x.date), lama: (x, y) => x.date.localeCompare(y.date), total: (x, y) => total(y) - total(x), sisa: (x, y) => sisa(y) - sisa(x) };
  const rows = debts.filter((d) => d.name.toLowerCase().includes(q) && (f === "semua" || statusOf(d) === f) && (!a || d.date >= a) && (!b || d.date <= b)).sort(sorters[$("sort").value]);
  $("list").innerHTML = rows.length ? rows.map(cardHTML).join("")
    : `<div>${empty("list", debts.length ? "Tidak ada yang cocok" : "Belum ada catatan utang", debts.length ? "Coba ubah pencarian atau filter." : "Mulai dari menu Tambah Utang.")}</div>`;
}

function renderPayments() {
  const rows = debts.flatMap((d) => d.payments.map((p) => ({ name: d.name, ...p }))).sort((x, y) => y.date.localeCompare(x.date));
  $("payList").innerHTML = rows.length
    ? rows.map((r) => `<div class="act p"><span><b>${esc(r.name)}</b><small>${fmtDate(r.date)}</small></span><strong>${rupiah(r.amount)}</strong></div>`).join("")
    : empty("card", "Belum ada pembayaran", "Riwayat pembayaran dari semua pelanggan tampil di sini.");
}

function render() { renderOrders(); renderReport(); renderDashboard(); renderList(); renderPayments(); renderStore(); renderProducts(); renderKasir(); fillIcons(); }

function cardHTML(d) {
  return `<button class="row" onclick="openDetail('${d.id}')">
    <span class="avatar">${esc(d.name.trim().charAt(0).toUpperCase())}</span>
    <span class="rmain"><b>${esc(d.name)}</b><small>${fmtDate(d.date)}${d.due ? " · Tempo " + fmtDate(d.due) : ""} · ${d.items.length} barang</small></span>
    <span class="rside"><b class="${isLunas(d) ? "ok" : "bad"}">${rupiah(sisa(d))}</b>${badge(d)}</span></button>`;
}

["search", "filter", "sort", "dFrom", "dTo"].forEach((id) => $(id).addEventListener("input", renderList));

/* ---------- Aksi ---------- */
function editDebt(id) {
  const d = debts.find((x) => x.id === id);
  resetForm();
  $("editId").value = id;
  ["name", "phone", "date", "due", "note"].forEach((k) => ($(k).value = d[k] || ""));
  formItems = d.items.map((i) => ({ ...i }));
  renderItems();
  $("formTitle").textContent = "Ubah data hutang";
  $("cancelEdit").hidden = false;
  $("detailDialog").close();
  location.hash = "#tambah";
}

async function deleteDebt(id) {
  const d = debts.find((x) => x.id === id);
  if (!confirm(`Hapus catatan hutang ${d.name}?`)) return;
  try { await removeDebt(id); } catch { return toast("Gagal menghapus"); }
  debts = debts.filter((x) => x.id !== id);
  render(); toast("Catatan dihapus");
}

function openDetail(id) {
  const d = debts.find((x) => x.id === id);
  const rows = d.items.map((i) =>
    `<tr><td>${esc(i.name)}</td><td class="r">${i.qty}</td><td class="r">${rupiah(i.price)}</td><td class="r">${rupiah(i.qty * i.price)}</td></tr>`).join("");
  const pays = d.payments.length
    ? d.payments.map((p, idx) =>
        `<tr><td>${fmtDate(p.date)}</td><td class="r">${rupiah(p.amount)}</td><td class="r"><button class="btn danger small" onclick="removePayment('${d.id}',${idx})">Batalkan</button></td></tr>`).join("")
    : `<tr><td colspan="3" class="meta">Belum ada pembayaran.</td></tr>`;

  $("detailBody").innerHTML = `
    <div class="dlg-head">
      <div><h2>${esc(d.name)}</h2><div class="meta">${esc(d.phone) || "Tanpa nomor HP"}</div></div>
      <button class="btn ghost small" onclick="$('detailDialog').close()">Tutup</button>
    </div>
    <h3>Rincian barang</h3>
    <table><tr><th>Barang</th><th class="r">Jml</th><th class="r">Harga</th><th class="r">Subtotal</th></tr>${rows}
      <tr><th colspan="3">Total hutang</th><th class="r">${rupiah(total(d))}</th></tr></table>
    ${d.note ? `<p class="meta">Catatan: ${esc(d.note)}</p>` : ""}
    <h3>Riwayat pembayaran</h3>
    <table>${pays}</table>
    <p><strong>Sisa hutang: ${rupiah(sisa(d))}</strong></p>
    ${isLunas(d) ? "" : `<form class="pay-form" onsubmit="addPayment(event,'${d.id}')">
      <input type="number" id="payAmount" min="1" max="${sisa(d)}" placeholder="Jumlah bayar" required>
      <button class="btn primary" type="submit">Catat bayar</button>
    </form>`}`;
  $("detailBody").insertAdjacentHTML("beforeend", `<div class="dact">${waLink(d)}<button class="btn ghost" onclick="editDebt('${d.id}')">Ubah</button><button class="btn danger" onclick="$('detailDialog').close();deleteDebt('${d.id}')">Hapus</button></div>`);
  if (!$("detailDialog").open) $("detailDialog").showModal();
}

async function addPayment(e, id) {
  e.preventDefault();
  const d = debts.find((x) => x.id === id);
  const amount = Math.min(Number($("payAmount").value), sisa(d));
  if (amount <= 0) return;
  d.payments.push({ date: today(), amount });
  try { await savePayments(d); } catch { d.payments.pop(); return toast("Gagal menyimpan pembayaran"); }
  render(); openDetail(id);
  toast("Pembayaran dicatat");
}

async function removePayment(id, idx) {
  const d = debts.find((x) => x.id === id);
  const [removed] = d.payments.splice(idx, 1);
  try { await savePayments(d); } catch { d.payments.splice(idx, 0, removed); return toast("Gagal membatalkan pembayaran"); }
  render(); openDetail(id);
}

$("detailDialog").addEventListener("click", (e) => {
  if (e.target === $("detailDialog")) $("detailDialog").close();
});

/* ---------- Ekspor CSV ---------- */
$("exportBtn").onclick = () => {
  if (!debts.length) return toast("Belum ada data");
  const lines = [["Nama", "Tanggal", "Jatuh tempo", "Barang", "Total", "Dibayar", "Sisa"]];
  debts.forEach((d) => lines.push([
    d.name, d.date, d.due,
    d.items.map((i) => `${i.name} x${i.qty}`).join("; "),
    total(d), paid(d), sisa(d),
  ]));
  const csv = lines.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv" }));
  a.download = "catatan-hutang.csv";
  a.click();
  URL.revokeObjectURL(a.href);
};

/* ---------- Navigasi halaman ---------- */
const TITLES = { dashboard: "Dashboard", pesanan: "Pesanan Online", kasir: "Kasir", produk: "Produk", toko: "Isi Toko", akun: "Kelola Akun", laporan: "Laporan", tambah: "Tambah Utang", daftar: "Daftar Utang", pembayaran: "Riwayat Pembayaran", pengaturan: "Pengaturan" };
function route() {
  const v = TITLES[location.hash.slice(1)] ? location.hash.slice(1) : "dashboard";
  if ((v === "toko" || v === "akun" || v === "laporan") && document.body.dataset.role && document.body.dataset.role !== "admin") { location.hash = "#dashboard"; return; }
  document.querySelectorAll(".view").forEach((s) => (s.hidden = s.id !== "v-" + v));
  if (v === "toko") loadSite();
  if (v === "akun") loadAccounts();
  if (v === "pesanan") loadOrders(true);
  const bv = { tambah: "pengaturan", daftar: "pengaturan", pembayaran: "pengaturan", laporan: "dashboard", toko: "pengaturan", akun: "pengaturan" }[v] || v; // menu bawah mengikuti halaman tujuan
  document.querySelectorAll("[data-v]").forEach((a) => a.classList.toggle("active", a.dataset.v === (a.closest(".bottom") ? bv : v)));
  $("pageTitle").textContent = TITLES[v];
  scrollTo(0, 0);
  document.body.classList.remove("nav-hide");
  moveInd();
  document.body.classList.add("nav");
  setTimeout(() => document.body.classList.remove("nav"), 500);
}
addEventListener("hashchange", route);

/* ---------- Tema & kata sandi ---------- */
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("theme", t); } catch {}
  $("themeSel").value = t;
}
$("themeBtn").onclick = () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
$("themeSel").onchange = (e) => setTheme(e.target.value);
$("themeSel").value = document.documentElement.dataset.theme;
$("pwToggle").onclick = () => { const p = $("loginPass"); p.type = p.type === "password" ? "text" : "password"; };

async function loadData() {
  $("list").innerHTML = '<div class="skel"></div><div class="skel"></div><div class="skel"></div>';
  ["chart", "dueSoon", "overdue", "activity"].forEach((id) => ($(id).innerHTML = '<div class="skel" style="height:80px"></div>'));
  try {
    debts = (await fetchDebts()).map(normalize);
    await loadRole();
    try { const st = await api("?id=eq.main&select=data", {}, "site_settings"); site = (st[0] && st[0].data) || {}; } catch (e) { console.warn(e); }
    try { [products, sales] = await Promise.all([DB.products.list(), DB.sales.list()]); storeReady = true; }
    catch (e) { console.warn(e); storeReady = false; } // data utang tetap tampil walau tabel toko belum dibuat
    await loadOrders(true);
    // Migrasi sekali jalan dari localStorage versi lama
    const old = JSON.parse(localStorage.getItem(OLD_KEY) || "[]");
    if (!debts.length && old.length && confirm(`Ada ${old.length} catatan lama di browser ini. Pindahkan ke Supabase?`)) {
      for (const d of old) await upsertDebt(d);
      localStorage.removeItem(OLD_KEY);
      debts = (await fetchDebts()).map(normalize);
      toast("Data lama berhasil dipindahkan");
    }
    render();
    setBanner(storeReady ? "" : "Fitur toko (Produk dan Kasir) belum aktif di database. Jalankan migrasi-toko.sql di Supabase SQL Editor, lalu muat ulang. Fitur utang tetap bisa dipakai.");
  } catch (err) {
    console.error(err);
    render();
    setBanner("Tidak bisa memuat data dari Supabase. Periksa koneksi internet, atau pastikan setup.sql dan migrasi-toko.sql sudah dijalankan, lalu muat ulang halaman.");
  } finally { hideSplash(); }
}

function hideSplash() {
  document.body.classList.remove("booting");
  const s = $("splash");
  if (s) { s.classList.add("off"); setTimeout(() => s.remove(), 500); }
}
setTimeout(hideSplash, 6000);

$("loginForm").onsubmit = async (e) => {
  e.preventDefault();
  if (Date.now() < lockUntil) { $("loginError").textContent = `Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil((lockUntil - Date.now()) / 1000)} detik.`; return; }
  const btn = $("loginBtn");
  btn.disabled = true;
  $("loginError").textContent = "";
  startWait();
  try {
    storeSession(await loginWith($("loginEmail").value, $("loginPass").value));
    $("loginPass").value = "";
    showApp();
    loadData();
  } catch (err) {
    if (++fails >= 5) { lockUntil = Date.now() + 60000; fails = 0; }
    $("loginError").textContent = /invalid login/i.test(err.message)
      ? "Nama pengguna atau kata sandi salah."
      : "Tidak bisa masuk: " + err.message;
  }
  btn.disabled = false;
  stopWait();
};

const doLogout = async () => {
  try {
    await fetch(AUTH_URL + "/logout", {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${session.access_token}` },
    });
  } catch {}
  storeSession(null);
  wipe();
  showLogin();
  location.replace("app.html"); // muat ulang bersih, riwayat tidak bisa menampilkan akun lama
};
$("logoutBtn").onclick = $("logoutBtn2").onclick = doLogout;

/* ---------- Toko: produk, kasir, penjualan ---------- */
let products = [], sales = [], cart = [], payMethod = "tunai";
const store = (t) => ({
  list: () => api("?select=*&order=created_at.desc", {}, t),
  put: (r) => api("", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(r) }, t),
  del: (id) => api(`?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" }, t),
  patch: (id, b) => api(`?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(b) }, t),
});
const DB = { products: store("products"), sales: store("sales"), staff: store("staff"), settings: store("site_settings") };
const low = (p) => p.stock <= p.min_stock;
const stockBadge = (p) => (p.stock <= 0 ? '<span class="badge bad">Habis</span>' : low(p) ? '<span class="badge warn">Menipis</span>' : '<span class="badge ok">Aman</span>');

function renderStore() {
  const ts = sales.filter((x) => x.date === today());
  $("todaySales").innerHTML = ts.length
    ? `<div class="act p"><span><b>${ts.length} transaksi</b><small>Hari ini</small></span><strong>${rupiah(ts.reduce((a, x) => a + Number(x.total), 0))}</strong></div>`
      + ts.slice(0, 4).map((x) => `<div class="act"><span><b>${esc(x.customer || "Tunai")}</b><small>${x.method === "utang" ? "Utang" : "Tunai"}</small></span><strong>${rupiah(x.total)}</strong></div>`).join("")
    : empty("cart", "Belum ada penjualan", "Penjualan dari menu Kasir tampil di sini.");
  const ls = products.filter(low);
  $("lowStock").innerHTML = ls.length
    ? ls.map((p) => `<button class="mini" onclick="openProd('${p.id}')"><span><b>${esc(p.name)}</b><small>Minimum ${p.min_stock} ${esc(p.unit)}</small></span><strong>Sisa ${p.stock}</strong></button>`).join("")
    : empty("check", "Stok aman", "Tidak ada produk yang menipis.");
}

function renderProducts() {
  const q = $("prSearch").value.trim().toLowerCase(), r = products.filter((p) => p.name.toLowerCase().includes(q));
  $("prList").innerHTML = r.length
    ? r.map((p) => `<button class="row" onclick="openProd('${p.id}')"><span class="avatar">${esc(p.name.charAt(0).toUpperCase())}</span><span class="rmain"><b>${esc(p.name)}</b><small>${rupiah(p.price)} · Stok ${p.stock} ${esc(p.unit)}</small></span><span class="rside">${stockBadge(p)}</span></button>`).join("")
    : empty("box", products.length ? "Tidak ada yang cocok" : "Belum ada produk", "Tekan + Produk untuk menambah.");
}

function openProd(id) {
  const p = products.find((x) => x.id === id) || { name: "", price: "", cost: "", stock: "", min_stock: 5, unit: "pcs" };
  $("detailBody").innerHTML = `<form id="prForm" class="accform"><h3>${id ? "Ubah" : "Tambah"} produk</h3>
    <label>Nama produk<input id="pfN" value="${esc(p.name)}" required></label>
    <div class="two"><label>Harga jual<input id="pfP" type="number" inputmode="numeric" min="0" value="${p.price}"></label><label>Harga modal<input id="pfC" type="number" inputmode="numeric" min="0" value="${p.cost}"></label>
    <label>Stok<input id="pfS" type="number" inputmode="decimal" min="0" value="${p.stock}"></label><label>Stok minimum<input id="pfM" type="number" min="0" value="${p.min_stock}"></label></div>
    <label>Satuan<input id="pfU" value="${esc(p.unit)}"></label>
    <div class="two"><label>Kategori (tampil di toko)<input id="pfK" value="${esc(p.category || "")}"></label><label>Harga promo (opsional)<input id="pfD" type="number" min="0" value="${p.promo_price || ""}"></label></div>
    <label>Foto produk (alamat gambar)<input id="pfI" value="${esc(p.image || "")}"></label>
    <label>Atau unggah foto<input id="pfF" type="file" accept="image/*"></label>
    <div class="dact"><button type="button" class="btn ghost" onclick="$('detailDialog').close()">Batal</button>${id ? `<button type="button" class="btn danger" onclick="delProd('${id}')">Hapus</button>` : ""}<button class="btn primary" type="submit">Simpan</button></div></form>`;
  $("pfF").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { $("pfI").value = await uploadImage(f, `produk/${uid()}`); toast("Foto terunggah"); } catch (err) { console.error(err); toast("Gagal mengunggah foto"); }
  };
  $("prForm").onsubmit = async (e) => {
    e.preventDefault();
    const r = { id: id || uid(), name: $("pfN").value.trim(), price: +$("pfP").value || 0, cost: +$("pfC").value || 0, stock: +$("pfS").value || 0, min_stock: +$("pfM").value || 0, unit: $("pfU").value.trim() || "pcs", category: $("pfK").value.trim(), promo_price: +$("pfD").value || null, image: $("pfI").value.trim() };
    try { await DB.products.put(r); } catch { return toast("Gagal menyimpan produk"); }
    const i = products.findIndex((x) => x.id === r.id);
    if (i < 0) products.unshift(r); else products[i] = { ...products[i], ...r };
    $("detailDialog").close(); render(); toast("Produk disimpan");
  };
  if (!$("detailDialog").open) $("detailDialog").showModal();
}
async function delProd(id) {
  if (!confirm("Hapus produk ini?")) return;
  try { await DB.products.del(id); } catch { return toast("Gagal menghapus"); }
  products = products.filter((x) => x.id !== id);
  $("detailDialog").close(); render(); toast("Produk dihapus");
}

function renderKasir() {
  const q = $("pSearch").value.trim().toLowerCase(), r = products.filter((p) => p.name.toLowerCase().includes(q));
  $("pGrid").innerHTML = r.length
    ? r.map((p) => `<button type="button" class="pbtn" ${p.stock <= 0 ? "disabled" : ""} onclick="addCart('${p.id}')"><b>${esc(p.name)}</b><small>${rupiah(p.price)}</small><small>Stok ${p.stock}</small></button>`).join("")
    : empty("box", "Belum ada produk", "Tambahkan produk di menu Produk.");
  $("cart").innerHTML = cart.length
    ? cart.map((c, i) => `<div class="irow"><span><b>${esc(c.name)}</b><small>${rupiah(c.price)} × ${c.qty} = ${rupiah(c.price * c.qty)}</small></span><span class="qty"><button type="button" onclick="cartQty(${i},-1)" aria-label="Kurangi">−</button><b>${c.qty}</b><button type="button" onclick="cartQty(${i},1)" aria-label="Tambah">+</button></span></div>`).join("")
    : empty("cart", "Keranjang kosong", "Ketuk produk di atas untuk menambahkan.");
  $("cTotal").textContent = rupiah(cart.reduce((a, c) => a + c.price * c.qty, 0));
  $("saleList").innerHTML = sales.length
    ? sales.slice(0, 8).map((x) => `<button class="act p" onclick="openSale('${x.id}')"><span><b>${esc(x.customer || "Tunai")}</b><small>${fmtDate(x.date)} · ${x.method === "utang" ? "Utang" : "Tunai"}</small></span><strong>${rupiah(x.total)}</strong></button>`).join("")
    : empty("list", "Belum ada penjualan", "Riwayat penjualan tampil di sini.");
}
function addCart(id) {
  const p = products.find((x) => x.id === id), c = cart.find((x) => x.pid === id);
  if ((c ? c.qty : 0) + 1 > p.stock) return toast("Stok tidak cukup");
  if (c) c.qty++; else cart.push({ pid: id, name: p.name, price: p.price, qty: 1 });
  renderKasir();
}
function cartQty(i, d) {
  const c = cart[i], p = products.find((x) => x.id === c.pid), n = c.qty + d;
  if (n <= 0) cart.splice(i, 1); else if (n > p.stock) return toast("Stok tidak cukup"); else c.qty = n;
  renderKasir();
}
$("pSearch").oninput = renderKasir;
$("prSearch").oninput = renderProducts;
$("prAdd").onclick = () => openProd();
$("payM").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  payMethod = b.dataset.m;
  [...$("payM").children].forEach((x) => x.classList.toggle("on", x === b));
};
$("cDone").onclick = async () => {
  if (!cart.length) return toast("Keranjang masih kosong");
  const cust = $("cCust").value.trim();
  if (payMethod === "utang" && !cust) return toast("Isi nama pelanggan untuk penjualan utang");
  const items = cart.map(({ name, qty, price }) => ({ name, qty, price }));
  const sale = { id: uid(), date: today(), customer: cust, method: payMethod, items: cart.map((c) => ({ pid: c.pid, name: c.name, qty: c.qty, price: c.price, cost: (products.find((x) => x.id === c.pid) || {}).cost || 0 })), total: items.reduce((a, i) => a + i.qty * i.price, 0), debt_id: null };
  try {
    if (payMethod === "utang") {
      const d = { id: uid(), name: cust, phone: "", date: today(), due: "", note: "Penjualan kasir", items, payments: [] };
      await upsertDebt(d); sale.debt_id = d.id; debts.unshift(d);
    }
    await DB.sales.put(sale);
    for (const c of cart) {
      const p = products.find((x) => x.id === c.pid);
      await DB.products.patch(p.id, { stock: p.stock - c.qty });
      p.stock -= c.qty;
    }
  } catch (err) { console.error(err); return toast("Gagal menyelesaikan penjualan"); }
  sales.unshift(sale); cart = []; $("cCust").value = "";
  render(); toast("Penjualan tercatat"); openSale(sale.id);
};

/* ---------- Role akun (admin / kasir / gudang) ---------- */
async function loadRole() {
  let role = "admin"; // akun lama / kolom role belum dibuat
  try {
    const uid = JSON.parse(atob(session.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub;
    myId = uid;
    const r = await api(`?select=role&user_id=eq.${uid}`, {}, "staff");
    if (r[0] && r[0].role) role = r[0].role;
  } catch (e) { console.warn(e); }
  document.body.dataset.role = role;
  const first = { kasir: "#kasir", gudang: "#produk" }[role];
  if (role !== "admin" && /^#(toko|akun|laporan)$/.test(location.hash)) location.hash = first || "#dashboard";
  else if (first && !location.hash) location.hash = first;
}

/* ---------- Unggah foto (Supabase Storage, bucket "toko") ---------- */
async function uploadImage(file, base) {
  let blob = file, type = file.type;
  if (/^image\/(jpeg|png|webp)$/.test(type)) { // kecilkan agar ringan di HP
    const bmp = await createImageBitmap(file), sc = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    type = type === "image/png" ? "image/png" : "image/jpeg";
    blob = await new Promise((r) => c.toBlob(r, type, 0.85));
  }
  const ext = type === "image/png" ? "png" : type === "image/svg+xml" ? "svg" : "jpg";
  const root = SUPABASE_URL.replace("/rest/v1", "/storage/v1");
  const res = await fetch(`${root}/object/toko/${base}.${ext}`, { method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${await getToken()}`, "Content-Type": type }, body: blob });
  if (!res.ok) throw new Error(await res.text());
  return `${root}/object/public/toko/${base}.${ext}`;
}

/* ---------- Isi Toko (admin) ---------- */
let site = {}, siteImgs = {};
const SITE_F = { name: "sName", wa: "sWa", address: "sAddr", hours: "sHours", heroTitle: "sHeroTitle", heroText: "sHeroText", promo: "sPromo", promoTitle: "sPromoTitle", promoText: "sPromoText", about: "sAbout" };
function showImg(k) {
  const b = document.querySelector(`.up[data-k="${k}"]`), has = !!siteImgs[k];
  b.querySelector(".prev").hidden = !has; b.querySelector(".clr").hidden = !has;
  if (has) b.querySelector(".prev").src = siteImgs[k];
}
async function loadSite() {
  try { const r = await api("?id=eq.main&select=data", {}, "site_settings"); site = (r[0] && r[0].data) || {}; } catch (e) { console.warn(e); toast("Gagal memuat pengaturan toko"); return; }
  Object.entries(SITE_F).forEach(([k, id]) => ($(id).value = site[k] || ""));
  $("sTesti").value = (site.testimonials || []).map((t) => `${t[0]} | ${t[1]}`).join("\n");
  ["logo", "hero", "bg"].forEach((k) => { siteImgs[k] = site[k] || ""; showImg(k); });
}
document.querySelectorAll(".up").forEach((b) => {
  const k = b.dataset.k;
  b.querySelector("input").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { siteImgs[k] = await uploadImage(f, `${k}-${uid()}`); showImg(k); toast("Foto terunggah. Tekan Simpan untuk menerapkan."); }
    catch (err) { console.error(err); toast("Gagal mengunggah foto (hanya admin yang boleh)"); }
    e.target.value = "";
  };
  b.querySelector(".clr").onclick = () => { siteImgs[k] = ""; showImg(k); };
});
$("siteForm").onsubmit = async (e) => {
  e.preventDefault();
  const data = { ...site };
  Object.entries(SITE_F).forEach(([k, id]) => (data[k] = $(id).value.trim()));
  data.testimonials = $("sTesti").value.split("\n").map((l) => l.split("|").map((x) => x.trim())).filter((p) => p[0]).map((p) => [p[0], p[1] || "Pelanggan"]);
  ["logo", "hero", "bg"].forEach((k) => (data[k] = siteImgs[k] || ""));
  const btn = e.submitter || e.target.querySelector("button[type=submit]");
  btn.disabled = true;
  try { await DB.settings.put({ id: "main", data, updated_at: new Date().toISOString() }); site = data; toast("Isi toko disimpan"); }
  catch (err) { console.error(err); toast("Gagal menyimpan (hanya admin yang boleh)"); }
  btn.disabled = false;
};

/* ---------- Kelola Akun (admin) ---------- */
let accounts = [];
const ROLE = { admin: "Admin", kasir: "Kasir", gudang: "Staff Gudang" };
async function loadAccounts() {
  $("accList").innerHTML = '<div class="skel" style="margin:12px"></div>';
  try { accounts = await api("?select=*&order=created_at.asc", {}, "staff"); } catch (e) { console.warn(e); $("accList").innerHTML = empty("users", "Gagal memuat akun", "Pastikan migrasi-role-toko.sql sudah dijalankan."); fillIcons(); return; }
  renderAccounts();
}
const accName = (a) => a.username || a.name || a.user_id.slice(0, 8);
function renderAccounts() {
  $("accList").innerHTML = accounts.length ? accounts.map((a) => `<button class="row" onclick="editAcc('${a.user_id}')"><span class="avatar">${esc(accName(a).charAt(0).toUpperCase())}</span><span class="rmain"><b>${esc(accName(a))}${a.user_id === myId ? " (Anda)" : ""}</b><small>${ROLE[a.role] || a.role}</small></span><span class="rside"><span class="badge ${a.role === "admin" ? "info" : a.role === "kasir" ? "ok" : "warn"}">${ROLE[a.role] || a.role}</span></span></button>`).join("")
    : empty("users", "Belum ada akun", "");
  fillIcons();
}
function editAcc(id) {
  const a = accounts.find((x) => x.user_id === id), admins = accounts.filter((x) => x.role === "admin").length;
  $("detailBody").innerHTML = `<form id="accEdit" class="accform"><h3>Ubah akun</h3>
    <label>Nama pengguna<input id="aN" value="${esc(a.username || a.name || "")}" autocapitalize="none" spellcheck="false" placeholder="Nama pengguna"></label>
    <label>Kata sandi baru<input id="aP" type="text" placeholder="Kosongkan jika tidak diganti" autocomplete="off"></label>
    <small class="muted">Jika nama pengguna diganti, kata sandi baru wajib diisi.</small>
    <label>Peran<select id="aR">${Object.entries(ROLE).map(([k, v]) => `<option value="${k}" ${a.role === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
    <div class="dact"><button type="button" class="btn ghost" onclick="$('detailDialog').close()">Batal</button>${id !== myId ? `<button type="button" class="btn danger" id="aDel">Cabut akses</button>` : ""}<button class="btn primary" type="submit">Simpan</button></div></form>`;
  $("accEdit").onsubmit = async (e) => {
    e.preventDefault();
    const nm = $("aN").value.trim(), pw = $("aP").value, role = $("aR").value, old = a.username || a.name || "";
    if (nm !== old && !pw) return toast("Mengganti nama pengguna perlu kata sandi baru juga");
    if (pw && !nm) return toast("Isi nama pengguna untuk menetapkan kata sandi");
    if (id === myId && role !== "admin" && admins <= 1) return toast("Harus ada minimal satu admin");
    let email = null, hashed = null;
    if (pw) { email = userEmails(nm)[0]; if (!email) return toast("Nama pengguna terlalu panjang"); hashed = await hashPw(nm, pw); }
    try { await api("", { method: "POST", body: JSON.stringify({ target: id, new_email: email, new_password: hashed, new_role: role, new_name: nm || null }) }, "rpc/admin_update_user"); }
    catch (err) { console.error(err); return toast("Gagal mengubah akun. Jalankan migrasi-role-toko.sql dan pastikan Anda admin."); }
    $("detailDialog").close(); toast("Akun diperbarui"); loadAccounts();
  };
  if ($("aDel")) $("aDel").onclick = async () => {
    if (!confirm(`Cabut akses ${accName(a)}? Akun tidak bisa lagi melihat data toko.`)) return;
    try { await api(`?user_id=eq.${id}`, { method: "DELETE" }, "staff"); } catch { return toast("Gagal mencabut akses"); }
    $("detailDialog").close(); toast("Akses dicabut"); loadAccounts();
  };
  if (!$("detailDialog").open) $("detailDialog").showModal();
}

/* ---------- Pesanan online ---------- */
let orders = [], ordFilter = "aktif", lastNew = -1;
const OST = { baru: ["Baru", "warn"], diproses: ["Diproses", "info"], dikirim: ["Dikirim", "info"], selesai: ["Selesai", "ok"], batal: ["Dibatalkan", "bad"] };
const OFLOW = ["baru", "diproses", "dikirim", "selesai"];
const fmtTime = (t) => new Date(t).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const waDigits = (p) => String(p || "").replace(/\D/g, "").replace(/^0/, "62");
async function loadOrders(quiet) {
  try { orders = await api("?select=*&order=created_at.desc&limit=200", {}, "orders"); }
  catch (e) { if (!quiet) toast("Gagal memuat pesanan"); return; }
  const n = orders.filter((o) => o.status === "baru").length;
  if (lastNew >= 0 && n > lastNew) { toast("Pesanan baru masuk!"); if (navigator.vibrate) navigator.vibrate(120); }
  lastNew = n;
  renderOrders();
}
function renderOrders() {
  const n = orders.filter((o) => o.status === "baru").length;
  ["ordBadge", "ordBadgeM"].forEach((id) => { const b = $(id); if (b) { b.textContent = n; b.hidden = !n; } });
  const f = ordFilter, r = orders.filter((o) => (f === "semua" ? true : f === "aktif" ? ["baru", "diproses", "dikirim"].includes(o.status) : o.status === f));
  $("ordList").innerHTML = r.length
    ? r.map((o) => `<button class="row" onclick="openOrder('${o.id}')"><span class="avatar">${esc(o.customer_name.trim().charAt(0).toUpperCase())}</span><span class="rmain"><b>${esc(o.customer_name)}</b><small>#${o.code} · ${fmtTime(o.created_at)} · ${(o.items || []).length} barang</small></span><span class="rside"><b>${rupiah(o.total)}</b><span class="badge ${OST[o.status][1]}">${OST[o.status][0]}</span></span></button>`).join("")
    : empty("bag", orders.length ? "Tidak ada pesanan" : "Belum ada pesanan online", orders.length ? "Coba filter lain." : "Pesanan dari halaman toko akan muncul di sini.");
  fillIcons();
}
$("ordChips").onclick = (e) => {
  const b = e.target.closest("button"); if (!b) return;
  ordFilter = b.dataset.o; [...$("ordChips").children].forEach((x) => x.classList.toggle("on", x === b)); renderOrders();
};
function openOrder(id) {
  const o = orders.find((x) => x.id === id); if (!o) return;
  const can = ["admin", "kasir"].includes(document.body.dataset.role);
  const next = { baru: [["diproses", "Proses pesanan", "primary"]], diproses: [["dikirim", "Tandai dikirim", "primary"], ["selesai", "Selesaikan", "ghost"]], dikirim: [["selesai", "Selesaikan", "primary"]] }[o.status] || [];
  const acts = can ? [...next, ...(["baru", "diproses", "dikirim"].includes(o.status) ? [["batal", "Batalkan", "danger"]] : [])] : [];
  const pos = OFLOW.indexOf(o.status), wa = waDigits(o.phone);
  $("detailBody").innerHTML = `<div class="dlg-head"><div><h3>Pesanan #${o.code}</h3><small class="muted">${fmtTime(o.created_at)}</small></div><span class="badge ${OST[o.status][1]}">${OST[o.status][0]}</span></div>
    <div class="otl ${o.status === "batal" ? "x" : ""}">${OFLOW.map((s, i) => `<i class="${o.status === "batal" ? "on" : i <= pos ? "on" : ""}"></i>`).join("")}</div>
    <div class="oinfo"><div><span>Pelanggan</span><b>${esc(o.customer_name)}</b></div><div><span>Telepon</span><b>${esc(o.phone)}</b></div>${o.address ? `<div><span>Alamat</span><b>${esc(o.address)}</b></div>` : ""}${o.note ? `<div><span>Catatan</span><b>${esc(o.note)}</b></div>` : ""}</div>
    <table><tr><th>Barang</th><th class="r">Jml</th><th class="r">Subtotal</th></tr>${(o.items || []).map((i) => `<tr><td>${esc(i.name)}</td><td class="r">${i.qty}</td><td class="r">${rupiah(i.qty * i.price)}</td></tr>`).join("")}<tr><th colspan="2">Total</th><th class="r">${rupiah(o.total)}</th></tr></table>
    <div class="dact">${wa ? `<a class="btn ghost" target="_blank" rel="noopener" href="https://wa.me/${wa}?text=${encodeURIComponent(`Halo ${o.customer_name}, pesanan #${o.code} di ${rcptName()} saat ini berstatus: ${OST[o.status][0]}.`)}">Hubungi WhatsApp</a>` : ""}${acts.map(([s, t, c]) => `<button class="btn ${c}" onclick="setOrder('${o.id}','${s}')">${t}</button>`).join("")}</div>
    <div class="dact"><button class="btn ghost" onclick="$('detailDialog').close()">Tutup</button></div>`;
  if (!$("detailDialog").open) $("detailDialog").showModal();
}
async function setOrder(id, st) {
  if (st === "batal" && !confirm("Batalkan pesanan ini? Stok yang sudah dikurangi akan dikembalikan.")) return;
  try { await api("", { method: "POST", body: JSON.stringify({ p_id: id, p_status: st }) }, "rpc/set_order_status"); }
  catch (e) { let m = "Gagal mengubah status"; try { m = JSON.parse(e.message).message || m; } catch {} return toast(m); }
  $("detailDialog").close();
  try { [products, sales] = await Promise.all([DB.products.list(), DB.sales.list()]); } catch {}
  await loadOrders(true); render(); toast("Status pesanan diperbarui");
}
setInterval(() => { if (session && !document.hidden && document.body.dataset.role) loadOrders(true); }, 30000);

/* ---------- Struk, detail & pembatalan penjualan ---------- */
const rcptName = () => site.name || "CV.CAHAYA ABADI";
function receiptHTML(s) {
  return `<div class="rc"><b>${esc(rcptName())}</b><small>${fmtDate(s.date)} · ${s.method === "utang" ? "UTANG" : "TUNAI"}${s.customer ? " · " + esc(s.customer) : ""}</small><hr>
    ${(s.items || []).map((i) => `<div><span>${esc(i.name)}<br><small>${i.qty} × ${rupiah(i.price)}</small></span><span>${rupiah(i.qty * i.price)}</span></div>`).join("")}
    <hr><div class="rt"><span>TOTAL</span><span>${rupiah(s.total)}</span></div><p>Terima kasih sudah berbelanja</p></div>`;
}
function printReceipt(id) {
  $("receipt").innerHTML = receiptHTML(sales.find((x) => x.id === id));
  document.body.classList.add("rcpt");
  setTimeout(() => window.print(), 60);
}
addEventListener("afterprint", () => document.body.classList.remove("rcpt"));
function openSale(id) {
  const s = sales.find((x) => x.id === id);
  if (!s) return;
  $("detailBody").innerHTML = `<div class="dlg-head"><h3>Detail penjualan</h3><button class="btn ghost small" onclick="$('detailDialog').close()">Tutup</button></div>${receiptHTML(s)}
    <div class="dact"><button class="btn primary" onclick="printReceipt('${id}')">Cetak struk</button>${document.body.dataset.role === "admin" ? `<button class="btn danger" onclick="voidSale('${id}')">Batalkan</button>` : ""}</div>`;
  if (!$("detailDialog").open) $("detailDialog").showModal();
}
async function voidSale(id) {
  const s = sales.find((x) => x.id === id);
  if (!confirm("Batalkan penjualan ini? Stok barang akan dikembalikan.")) return;
  const d = s.debt_id && debts.find((x) => x.id === s.debt_id);
  if (d && d.payments.length) return toast("Utang dari penjualan ini sudah dicicil. Batalkan pembayarannya dulu.");
  try {
    for (const i of s.items || []) {
      const p = products.find((x) => x.id === i.pid) || products.find((x) => x.name === i.name);
      if (p) { await DB.products.patch(p.id, { stock: Number(p.stock) + i.qty }); p.stock = Number(p.stock) + i.qty; }
    }
    if (d) { await removeDebt(d.id); debts = debts.filter((x) => x.id !== d.id); }
    await DB.sales.del(id); sales = sales.filter((x) => x.id !== id);
  } catch (e) { console.error(e); return toast("Gagal membatalkan penjualan"); }
  $("detailDialog").close(); render(); toast("Penjualan dibatalkan, stok dikembalikan");
}

/* ---------- Tagih utang via WhatsApp ---------- */
function waLink(d) {
  const n = String(d.phone || "").replace(/\D/g, "").replace(/^0/, "62");
  if (!n || isLunas(d)) return "";
  const t = `Halo ${d.name}, kami dari ${rcptName()}. Mengingatkan sisa tagihan Anda sebesar ${rupiah(sisa(d))}${d.due ? " (jatuh tempo " + fmtDate(d.due) + ")" : ""}. Terima kasih.`;
  return `<a class="btn ghost" target="_blank" rel="noopener" href="https://wa.me/${n}?text=${encodeURIComponent(t)}">Tagih via WhatsApp</a>`;
}

/* ---------- Laporan (admin) ---------- */
let rpRange = "today";
function inRange(d) {
  const t = today();
  if (rpRange === "all") return true;
  if (rpRange === "today") return d === t;
  if (rpRange === "month") return d.slice(0, 7) === t.slice(0, 7);
  const x = new Date(); x.setDate(x.getDate() - 6);
  return d >= ymd(x);
}
const rpRows = () => sales.filter((s) => inRange(s.date));
function renderReport() {
  const r = rpRows(), costOf = (i) => (i.cost != null ? i.cost : (products.find((p) => p.name === i.name) || {}).cost || 0);
  let omzet = 0, laba = 0; const top = {}, met = { tunai: 0, utang: 0 };
  r.forEach((s) => {
    omzet += Number(s.total); met[s.method] = (met[s.method] || 0) + Number(s.total);
    (s.items || []).forEach((i) => { laba += (i.price - costOf(i)) * i.qty; top[i.name] = (top[i.name] || 0) + i.qty; });
  });
  const days = [...Array(7)].map((_, i) => { const x = new Date(); x.setDate(x.getDate() - 6 + i); return { k: ymd(x), l: x.toLocaleDateString("id-ID", { weekday: "short" }), v: 0 }; });
  sales.forEach((s) => { const d = days.find((x) => x.k === s.date); if (d) d.v += Number(s.total); });
  const mx = Math.max(1, ...days.map((d) => d.v));
  $("rpChart").innerHTML = sales.length ? days.map((d) => `<div class="mcol"><div class="bars"><span class="b p" style="height:${(d.v / mx) * 100}%" title="${rupiah(d.v)}"></span></div>${d.l}</div>`).join("") : empty("chart", "Belum ada penjualan", "Grafik muncul setelah ada penjualan.");
  $("rpOmzet").textContent = rupiah(omzet); $("rpLaba").textContent = rupiah(laba);
  $("rpCount").textContent = r.length; $("rpAvg").textContent = rupiah(r.length ? omzet / r.length : 0);
  const t = Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 5);
  $("rpTop").innerHTML = t.length ? t.map(([n, q], k) => `<div class="act"><span><b>${k + 1}. ${esc(n)}</b></span><strong>${q} terjual</strong></div>`).join("") : empty("chart", "Belum ada penjualan", "Pilih periode lain.");
  $("rpMethod").innerHTML = r.length ? `<div class="act p"><span><b>Tunai</b></span><strong>${rupiah(met.tunai)}</strong></div><div class="act"><span><b>Utang</b></span><strong>${rupiah(met.utang)}</strong></div>` : empty("card", "Belum ada data", "");
}
$("rpRange").onclick = (e) => {
  const b = e.target.closest("button"); if (!b) return;
  rpRange = b.dataset.r; [...$("rpRange").children].forEach((x) => x.classList.toggle("on", x === b)); renderReport(); fillIcons();
};
$("rpPrint").onclick = () => window.print();
$("rpCsv").onclick = () => {
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [["Tanggal", "Pelanggan", "Metode", "Barang", "Total"], ...rpRows().map((s) => [s.date, s.customer || "Tunai", s.method, (s.items || []).map((i) => `${i.name} x${i.qty}`).join("; "), s.total])];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + lines.map((l) => l.map(q).join(",")).join("\n")], { type: "text/csv" }));
  a.download = "laporan-penjualan.csv"; a.click(); URL.revokeObjectURL(a.href);
};

/* ---------- Tambah akun ---------- */
$("accForm").onsubmit = async (e) => {
  e.preventDefault();
  const btn = e.submitter || e.target.querySelector("button");
  btn.disabled = true;
  try {
    const d = await createAccount($("accUser").value, $("accPass").value);
    const newId = d.user ? d.user.id : d.id;
    if (!newId) throw new Error("ID akun baru tidak diterima");
    await DB.staff.put({ user_id: newId, name: $("accUser").value.trim(), username: $("accUser").value.trim(), role: $("accRole").value }); // beri akses ke data toko
    toast(d.access_token || (d.user && d.user.confirmed_at) ? "Akun berhasil dibuat" : "Akun dibuat, tetapi perlu konfirmasi email. Matikan Confirm email di Supabase.");
    $("accForm").reset();
  } catch (err) {
    toast(/already/i.test(err.message) ? "Nama pengguna sudah dipakai" : /not allowed|disabled/i.test(err.message) ? "Pendaftaran dimatikan di Supabase" : "Gagal: " + err.message);
  }
  btn.disabled = false;
};

/* ---------- Keamanan sesi ---------- */
const IDLE_MS = 30 * 60 * 1000; // keluar otomatis setelah 30 menit tidak aktif
let idleT, fails = 0, lockUntil = 0;
function resetIdle() { clearTimeout(idleT); if (session) idleT = setTimeout(() => { toast("Sesi berakhir karena tidak aktif"); doLogout(); }, IDLE_MS); }
["pointerdown", "keydown", "touchstart", "scroll"].forEach((ev) => addEventListener(ev, resetIdle, { passive: true }));
function wipe() { debts = []; products = []; sales = []; cart = []; accounts = []; orders = []; lastNew = -1; site = {}; document.body.removeAttribute("data-role"); render(); }
// Tombol Kembali / tab lain: jika sesi sudah dihapus, tampilan akun tidak boleh muncul lagi
function checkSession() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(SESSION_KEY)); } catch {}
  if (!s) { if (session || !$("appView").hidden) { session = null; wipe(); showLogin(); } }
  else if (!session) session = s;
}
addEventListener("pageshow", checkSession);
addEventListener("storage", (e) => { if (e.key === SESSION_KEY) checkSession(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkSession(); });

/* ---------- Animasi login ---------- */
let waitTimer;
const WAIT = ["Memeriksa akun Anda…", "Mengamankan sesi masuk…", "Menyiapkan dashboard…", "Mengambil data utang…", "Sedikit lagi, hampir selesai…"];
function startWait() {
  let n = 0;
  if (!$("loginWait")) return;
  $("loginWait").hidden = false;
  $("waitMsg").textContent = WAIT[0];
  clearInterval(waitTimer);
  waitTimer = setInterval(() => { n = Math.min(n + 1, WAIT.length - 1); $("waitMsg").textContent = WAIT[n]; }, 1500);
}
function stopWait() {
  clearInterval(waitTimer);
  if ($("loginWait")) $("loginWait").hidden = true;
  if ($("loginError").textContent) { const f = $("loginForm"); f.classList.remove("shake"); void f.offsetWidth; f.classList.add("shake"); }
}

/* ---------- Navbar & sentuhan (HP/Android) ---------- */
function moveInd() {
  const a = document.querySelector(".bottom a.active"), ind = document.querySelector(".bottom .ind");
  document.body.classList.toggle("noind", !a);
  if (a && ind) { ind.style.width = a.offsetWidth + "px"; ind.style.transform = `translateX(${a.offsetLeft}px)`; }
}
addEventListener("resize", moveInd);
let lastY = scrollY;
addEventListener("scroll", () => {
  const y = scrollY;
  if (Math.abs(y - lastY) > 8) document.body.classList.toggle("nav-hide", y > lastY && y > 80);
  lastY = y;
}, { passive: true });
document.addEventListener("focusin", (e) => { if (e.target.matches("input,select,textarea")) document.body.classList.add("kb"); });
document.addEventListener("focusout", () => setTimeout(() => { if (!(document.activeElement && document.activeElement.matches("input,select,textarea"))) document.body.classList.remove("kb"); }, 100));
document.addEventListener("pointerdown", (e) => {
  const t = e.target.closest(".btn,.side a,.bottom a,.round,.out");
  if (!t) return;
  if (t.matches(".bottom a") && navigator.vibrate) navigator.vibrate(8);
  const r = t.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2, s = document.createElement("span");
  s.className = "rip";
  s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
  t.appendChild(s);
  setTimeout(() => s.remove(), 600);
});
function metaTheme() {
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.content = document.documentElement.dataset.theme === "dark" ? "#0F1722" : "#F4F6F9";
}
new MutationObserver(metaTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
metaTheme();

resetForm();
fillIcons();
render();
if (session) { showApp(); loadData(); } else { showLogin(); hideSplash(); }
