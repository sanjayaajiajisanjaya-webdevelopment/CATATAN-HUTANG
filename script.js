const SUPABASE_URL = "https://gxmwrbpxiggdnlfmoees.supabase.co/rest/v1";
const SUPABASE_KEY = "sb_publishable_eInwpZeqnoop62PwWI0zZw_YcwhIKy_";
const OLD_KEY = "catatan_hutang_v1"; // data lama di localStorage (untuk migrasi)
let debts = [];

const $ = (id) => document.getElementById(id);
const rupiah = (n) => "Rp " + Math.round(n).toLocaleString("id-ID");
const ymd = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
const today = () => ymd(new Date());
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const fmtDate = (d) => (d ? new Date(d + "T00:00:00").toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "-");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------- Supabase ---------- */
async function api(path = "", opts = {}) {
  const token = await getToken();
  const res = await fetch(`${SUPABASE_URL}/debts${path}`, {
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
function toLoginEmail(input) {
  const v = input.trim().toLowerCase();
  if (v.includes("@")) return v; // email lengkap tetap diterima
  const name = v.replace(/\s+/g, ".").replace(/[^a-z0-9._-]/g, "");
  return name ? `${name}@${USER_DOMAIN}` : "";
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

/* ---------- Form barang ---------- */
function addItemRow(item = { name: "", qty: 1, price: "" }) {
  const row = document.createElement("div");
  row.className = "item-row";
  row.innerHTML = `
    <label>Nama barang<input type="text" class="i-name" value="${esc(item.name)}" placeholder="Contoh: Beras 5 kg" required></label>
    <label>Jumlah<input type="number" class="i-qty" min="1" value="${item.qty}" required></label>
    <label>Harga satuan<input type="number" class="i-price" min="0" value="${item.price}" placeholder="0" required></label>
    <div class="sub-wrap"><label>Subtotal</label><div class="sub">Rp 0</div></div>
    <button type="button" class="icon-btn" title="Hapus barang" aria-label="Hapus barang">&times;</button>`;
  row.querySelector("button").onclick = () => {
    if ($("items").children.length > 1) { row.remove(); updateFormTotal(); }
    else toast("Minimal satu barang");
  };
  row.addEventListener("input", updateFormTotal);
  $("items").appendChild(row);
  updateFormTotal();
}

function readItems() {
  return [...$("items").children].map((r) => ({
    name: r.querySelector(".i-name").value.trim(),
    qty: Number(r.querySelector(".i-qty").value) || 0,
    price: Number(r.querySelector(".i-price").value) || 0,
  }));
}

function updateFormTotal() {
  let sum = 0, qty = 0;
  [...$("items").children].forEach((r) => {
    const sub = (Number(r.querySelector(".i-qty").value) || 0) * (Number(r.querySelector(".i-price").value) || 0);
    r.querySelector(".sub").textContent = rupiah(sub);
    sum += sub;
    qty += Number(r.querySelector(".i-qty").value) || 0;
  });
  $("formCount").textContent = qty + " item";
  $("formTotal").textContent = rupiah(sum);
}

function resetForm() {
  $("debtForm").reset();
  $("editId").value = "";
  $("items").innerHTML = "";
  $("date").value = today();
  addItemRow();
  $("formTitle").textContent = "Tambah hutang baru";
  $("cancelEdit").hidden = true;
}

$("addItem").onclick = () => addItemRow();
$("cancelEdit").onclick = resetForm;

$("debtForm").onsubmit = async (e) => {
  e.preventDefault();
  const items = readItems().filter((i) => i.name);
  if (!items.length) return toast("Isi minimal satu barang");

  const id = $("editId").value;
  const data = {
    name: $("name").value.trim(),
    phone: $("phone").value.trim(),
    date: $("date").value,
    due: $("due").value,
    note: $("note").value.trim(),
    items,
  };
  const existing = id && debts.find((d) => d.id === id);
  const debt = existing ? { ...existing, ...data } : { id: uid(), payments: [], ...data };
  try {
    await upsertDebt(debt);
  } catch (err) {
    console.error(err);
    return toast("Gagal menyimpan ke Supabase");
  }
  if (existing) debts[debts.indexOf(existing)] = debt;
  else debts.unshift(debt);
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
    : `<div class="panel">${empty("list", debts.length ? "Tidak ada yang cocok" : "Belum ada catatan utang", debts.length ? "Coba ubah pencarian atau filter." : "Mulai dari menu Tambah Utang.")}</div>`;
}

function renderPayments() {
  const rows = debts.flatMap((d) => d.payments.map((p) => ({ name: d.name, ...p }))).sort((x, y) => y.date.localeCompare(x.date));
  $("payList").innerHTML = rows.length
    ? rows.map((r) => `<div class="act p"><span><b>${esc(r.name)}</b><small>${fmtDate(r.date)}</small></span><strong>${rupiah(r.amount)}</strong></div>`).join("")
    : empty("card", "Belum ada pembayaran", "Riwayat pembayaran dari semua pelanggan tampil di sini.");
}

function render() { renderDashboard(); renderList(); renderPayments(); fillIcons(); }

function cardHTML(d) {
  const names = d.items.map((i) => `${esc(i.name)} ×${i.qty}`).join(", ");
  return `
  <article class="debt-card">
    <div class="dc-main"><div class="avatar">${esc(d.name.trim().charAt(0).toUpperCase())}</div>
      <div style="min-width:0"><h3>${esc(d.name)} ${badge(d)}</h3>
        <div class="meta">${d.phone ? esc(d.phone) + " · " : ""}${fmtDate(d.date)}${d.due ? " · Tempo " + fmtDate(d.due) : ""}</div>
        <div class="meta items">${names}</div></div></div>
    <div class="dc-nums"><div><small>Total</small><b>${rupiah(total(d))}</b></div><div><small>Dibayar</small><b class="ok">${rupiah(paid(d))}</b></div><div><small>Sisa</small><b class="bad">${rupiah(sisa(d))}</b></div></div>
    <div class="card-actions">
      <button class="btn ghost small" onclick="openDetail('${d.id}')">Detail &amp; bayar</button>
      <button class="btn ghost small" onclick="editDebt('${d.id}')">Ubah</button>
      <button class="btn danger small" onclick="deleteDebt('${d.id}')">Hapus</button>
    </div>
  </article>`;
}

["search", "filter", "sort", "dFrom", "dTo"].forEach((id) => $(id).addEventListener("input", renderList));

/* ---------- Aksi ---------- */
function editDebt(id) {
  const d = debts.find((x) => x.id === id);
  resetForm();
  $("editId").value = id;
  $("name").value = d.name;
  $("phone").value = d.phone;
  $("date").value = d.date;
  $("due").value = d.due;
  $("note").value = d.note;
  $("items").innerHTML = "";
  d.items.forEach(addItemRow);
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
  $("detailDialog").showModal();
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
const TITLES = { dashboard: "Dashboard", tambah: "Tambah Utang", daftar: "Daftar Utang", pembayaran: "Riwayat Pembayaran", pengaturan: "Pengaturan" };
function route() {
  const v = TITLES[location.hash.slice(1)] ? location.hash.slice(1) : "dashboard";
  document.querySelectorAll(".view").forEach((s) => (s.hidden = s.id !== "v-" + v));
  document.querySelectorAll("[data-v]").forEach((a) => a.classList.toggle("active", a.dataset.v === v));
  $("pageTitle").textContent = TITLES[v];
  scrollTo(0, 0);
  document.body.classList.remove("nav-hide");
  moveInd();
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
    // Migrasi sekali jalan dari localStorage versi lama
    const old = JSON.parse(localStorage.getItem(OLD_KEY) || "[]");
    if (!debts.length && old.length && confirm(`Ada ${old.length} catatan lama di browser ini. Pindahkan ke Supabase?`)) {
      for (const d of old) await upsertDebt(d);
      localStorage.removeItem(OLD_KEY);
      debts = (await fetchDebts()).map(normalize);
      toast("Data lama berhasil dipindahkan");
    }
    render();
  } catch (err) {
    console.error(err);
    $("list").innerHTML = '<div class="empty">Tidak bisa terhubung ke Supabase. Pastikan tabel sudah dibuat dengan menjalankan setup.sql, lalu muat ulang halaman.</div>';
  } finally { hideSplash(); }
}

function hideSplash() {
  const s = $("splash");
  if (s) { s.classList.add("off"); setTimeout(() => s.remove(), 500); }
}
setTimeout(hideSplash, 6000);

$("loginForm").onsubmit = async (e) => {
  e.preventDefault();
  const btn = $("loginBtn");
  btn.disabled = true;
  $("loginError").textContent = "";
  startWait();
  try {
    const email = toLoginEmail($("loginEmail").value);
    if (!email) throw new Error("Nama pengguna hanya boleh berisi huruf, angka, titik, strip, atau garis bawah.");
    storeSession(await authRequest("/token?grant_type=password", {
      email,
      password: $("loginPass").value,
    }));
    $("loginPass").value = "";
    showApp();
    loadData();
  } catch (err) {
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
  showLogin();
};
$("logoutBtn").onclick = $("logoutBtn2").onclick = doLogout;

/* ---------- Animasi login ---------- */
let waitTimer;
const WAIT = ["Memeriksa akun Anda…", "Mengamankan sesi masuk…", "Menyiapkan dashboard…", "Mengambil data utang…", "Sedikit lagi, hampir selesai…"];
function startWait() {
  let n = 0;
  $("loginWait").hidden = false;
  $("waitMsg").textContent = WAIT[0];
  clearInterval(waitTimer);
  waitTimer = setInterval(() => { n = Math.min(n + 1, WAIT.length - 1); $("waitMsg").textContent = WAIT[n]; }, 1500);
}
function stopWait() {
  clearInterval(waitTimer);
  $("loginWait").hidden = true;
  if ($("loginError").textContent) { const f = $("loginForm"); f.classList.remove("shake"); void f.offsetWidth; f.classList.add("shake"); }
}

/* ---------- Navbar & sentuhan (HP/Android) ---------- */
function moveInd() {
  const a = document.querySelector(".bottom a.active"), ind = document.querySelector(".bottom .ind");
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
document.addEventListener("focusout", () => setTimeout(() => { if (!document.activeElement.matches("input,select,textarea")) document.body.classList.remove("kb"); }, 100));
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
