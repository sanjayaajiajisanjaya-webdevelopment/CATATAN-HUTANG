const SUPABASE_URL = "https://gxmwrbpxiggdnlfmoees.supabase.co/rest/v1";
const SUPABASE_KEY = "sb_publishable_eInwpZeqnoop62PwWI0zZw_YcwhIKy_";
const OLD_KEY = "catatan_hutang_v1"; // data lama di localStorage (untuk migrasi)
let debts = [];

const $ = (id) => document.getElementById(id);
const rupiah = (n) => "Rp " + Math.round(n).toLocaleString("id-ID");
const today = () => new Date().toISOString().slice(0, 10);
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
  let sum = 0;
  [...$("items").children].forEach((r) => {
    const sub = (Number(r.querySelector(".i-qty").value) || 0) * (Number(r.querySelector(".i-price").value) || 0);
    r.querySelector(".sub").textContent = rupiah(sub);
    sum += sub;
  });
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
function render() {
  const all = debts;
  $("statTotal").textContent = rupiah(all.reduce((s, d) => s + total(d), 0));
  $("statPaid").textContent = rupiah(all.reduce((s, d) => s + paid(d), 0));
  $("statSisa").textContent = rupiah(all.reduce((s, d) => s + sisa(d), 0));
  $("statCount").textContent = all.filter((d) => !isLunas(d)).length + " orang";

  const q = $("search").value.trim().toLowerCase();
  const f = $("filter").value;
  const shown = all.filter((d) =>
    d.name.toLowerCase().includes(q) &&
    (f === "semua" || (f === "lunas" ? isLunas(d) : !isLunas(d)))
  );

  $("list").innerHTML = shown.length
    ? shown.map(cardHTML).join("")
    : `<div class="empty">${all.length ? "Tidak ada data yang cocok." : "Belum ada catatan hutang. Tambahkan lewat formulir di atas."}</div>`;
}

function cardHTML(d) {
  const status = isLunas(d) ? "Lunas" : isTelat(d) ? "Lewat tempo" : "Belum lunas";
  const cls = isTelat(d) ? "badge telat" : "badge";
  const names = d.items.map((i) => `${esc(i.name)} (${i.qty})`).join(", ");
  return `
  <article class="debt-card ${isLunas(d) ? "lunas" : ""}">
    <div>
      <h3>${esc(d.name)}<span class="${cls}">${status}</span></h3>
      <div class="meta">${fmtDate(d.date)}${d.due ? " · tempo " + fmtDate(d.due) : ""}</div>
      <div class="meta">${names}</div>
    </div>
    <div class="amounts">
      <div class="meta">Total ${rupiah(total(d))} · Dibayar ${rupiah(paid(d))}</div>
      <div class="sisa">Sisa ${rupiah(sisa(d))}</div>
      <div class="card-actions">
        <button class="btn ghost small" onclick="openDetail('${d.id}')">Detail &amp; bayar</button>
        <button class="btn ghost small" onclick="editDebt('${d.id}')">Ubah</button>
        <button class="btn danger small" onclick="deleteDebt('${d.id}')">Hapus</button>
      </div>
    </div>
  </article>`;
}

$("search").oninput = render;
$("filter").onchange = render;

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

/* ---------- Menu aktif saat scroll ---------- */
const links = document.querySelectorAll(".nav-links a");
const obs = new IntersectionObserver((entries) => {
  entries.forEach((en) => {
    if (en.isIntersecting) links.forEach((l) => l.classList.toggle("active", l.getAttribute("href") === "#" + en.target.id));
  });
}, { rootMargin: "-40% 0px -55% 0px" });
document.querySelectorAll(".section").forEach((s) => obs.observe(s));

async function loadData() {
  $("list").innerHTML = '<div class="empty">Memuat data…</div>';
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
  }
}

$("loginForm").onsubmit = async (e) => {
  e.preventDefault();
  const btn = $("loginBtn");
  btn.disabled = true;
  $("loginError").textContent = "";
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
};

$("logoutBtn").onclick = async () => {
  try {
    await fetch(AUTH_URL + "/logout", {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${session.access_token}` },
    });
  } catch {}
  storeSession(null);
  showLogin();
};

resetForm();
render();
if (session) { showApp(); loadData(); } else { showLogin(); }
