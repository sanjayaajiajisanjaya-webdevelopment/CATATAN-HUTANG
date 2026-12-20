/* Halaman toko · CV.CAHAYA ABADI. Data dibaca dari Supabase (tanpa login); keranjang disimpan di browser. */
const SB = "https://gxmwrbpxiggdnlfmoees.supabase.co/rest/v1";
const KEY = "sb_publishable_eInwpZeqnoop62PwWI0zZw_YcwhIKy_";
const $ = (id) => document.getElementById(id);
const rp = (n) => "Rp " + Math.round(Number(n) || 0).toLocaleString("id-ID");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(v)); } catch { return null; } };

const P_ICON = {
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3", user: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
  cart: "M3 4h2l2.4 11h10.2l2-8H6.2M9 20h.01M17 20h.01", heart: "M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11z",
  x: "M18 6L6 18M6 6l12 12", truck: "M1 6h13v10H1zM14 10h4l3 3v3h-7zM6 19a2 2 0 1 0 0-.01M17 19a2 2 0 1 0 0-.01",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z", tag: "M20 12l-8 8-9-9V3h8zM7.5 7.5h.01", chat: "M21 12a8 8 0 0 1-11.5 7.2L3 21l1.8-6A8 8 0 1 1 21 12z",
  pin: "M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2",
};
const fillIcons = () => document.querySelectorAll("i[data-i]:empty").forEach((el) => {
  el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P_ICON[el.dataset.i]}"/></svg>`;
});
const toast = (m) => { const t = $("toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2200); };

/* ---------- Data ---------- */
const DEMO = [
  ["Beras Premium 5 kg", 72000, 65000, "Sembako", "🍚", "Terlaris", 4.9], ["Minyak Goreng 2 L", 38000, null, "Sembako", "🛢️", "", 4.7],
  ["Gula Pasir 1 kg", 17000, null, "Sembako", "🧂", "", 4.6], ["Kopi Bubuk 200 g", 28000, 24000, "Minuman", "☕", "Promo", 4.8],
  ["Teh Celup 25 pcs", 12000, null, "Minuman", "🍵", "Baru", 4.5], ["Sabun Cuci Piring", 15000, null, "Rumah Tangga", "🧼", "", 4.6],
  ["Mie Instan Box", 95000, 89000, "Makanan", "🍜", "Terlaris", 4.9], ["Biskuit Keluarga", 22000, null, "Makanan", "🍪", "Baru", 4.7],
].map((d, i) => ({ id: "demo" + i, name: d[0], price: d[1], promo_price: d[2], category: d[3], emoji: d[4], badge: d[5], rating: d[6], featured: i < 4, ready: true, created_at: "2026-12-" + String(20 - i).padStart(2, "0") }));
const DEMO_TESTI = [["Pelayanan cepat dan ramah. Barang selalu lengkap.", "Ibu Sari"], ["Harga bersahabat, pesan lewat WhatsApp mudah sekali.", "Pak Budi"], ["Produk asli dan rapi. Sudah langganan lama.", "Rina"]];
let S = {}, P = [], demo = false;
let cart = store("cart") || [], wish = store("wish") || [], doneCode = "";

async function get(path) {
  const r = await fetch(`${SB}/${path}`, { headers: { apikey: KEY } });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
async function load() {
  try { const s = await get("site_settings?id=eq.main&select=data"); S = (s[0] && s[0].data) || {}; } catch (e) { console.warn("pengaturan toko:", e.message); }
  try { P = await get("storefront?select=*&order=created_at.desc"); } catch (e) { console.warn("etalase:", e.message); P = []; }
  if (!P.length) { P = DEMO; demo = true; }
  applyStore(); render(); fillIcons();
}

/* ---------- Tampilan ---------- */
function applyStore() {
  const set = (id, v, attr) => { if (v && $(id)) attr ? ($(id)[attr] = v) : ($(id).textContent = v); };
  set("storeName", S.name); set("fName", S.name); set("heroText", S.heroText); set("heroPromo", S.promo);
  set("promoTitle", S.promoTitle); set("promoText", S.promoText); set("aboutText", S.about); set("addr", S.address); set("hours", S.hours);
  set("waTxt", S.wa ? "WhatsApp " + S.wa : ""); document.title = (S.name || "CV.CAHAYA ABADI") + " · Toko";
  if (S.heroTitle) $("heroTitle").textContent = S.heroTitle;
  if (S.logo) document.querySelectorAll(".brand img").forEach((i) => (i.src = S.logo));
  if (S.hero) $("heroImg").src = S.hero;
  if (S.bg) document.querySelector(".bg").style.backgroundImage = `url(${S.bg})`;
  const wa = String(S.wa || "").replace(/\D/g, "");
  if (wa) { $("waFab").href = `https://wa.me/${wa.replace(/^0/, "62")}?text=${encodeURIComponent("Halo, saya ingin bertanya tentang produk")}`; $("waFab").hidden = false; }
  $("sCount").textContent = demo ? "100+" : P.length;
  $("demoNote").textContent = demo ? "Contoh tampilan. Tambahkan produk di aplikasi staf agar tampil di sini." : "";
  const t = S.testimonials && S.testimonials.length ? S.testimonials : DEMO_TESTI;
  $("testi").innerHTML = t.map((x) => `<div class="glass"><span class="stars">★★★★★</span><p>${esc(x[0])}</p><b>${esc(x[1])}</b></div>`).join("");
}
const stars = (r) => (r ? `<span class="stars" aria-label="Rating ${r}">${"★".repeat(Math.round(r))}${"☆".repeat(5 - Math.round(r))} <small>${Number(r).toFixed(1)}</small></span>` : "");
function card(p) {
  const sale = p.promo_price && p.promo_price < p.price, on = wish.includes(p.id);
  return `<article class="pcard"><div class="pimg">${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" onerror="this.parentNode.textContent='🛍️'">` : p.emoji || "🛍️"}</div>
    ${p.badge ? `<span class="bdg">${esc(p.badge)}</span>` : ""}<button class="wish ${on ? "on" : ""}" data-w="${p.id}" aria-label="Wishlist" aria-pressed="${on}"><i data-i="heart"></i></button>
    <div class="pbody"><h3>${esc(p.name)}</h3>${stars(p.rating)}<div class="price"><b>${rp(sale ? p.promo_price : p.price)}</b>${sale ? `<s>${rp(p.price)}</s>` : ""}</div>
    <button class="add" data-a="${p.id}" ${p.ready === false ? "disabled" : ""}>${p.ready === false ? "Stok habis" : "+ Keranjang"}</button></div></article>`;
}
function render() {
  const feat = P.filter((p) => p.featured), list = feat.length ? feat : P;
  $("featured").innerHTML = list.slice(0, 8).map(card).join("");
  $("newest").innerHTML = [...P].sort((a, b) => String(b.created_at).localeCompare(a.created_at)).slice(0, 4).map(card).join("");
  const by = {}; P.forEach((p) => { const c = p.category || "Umum"; by[c] = (by[c] || 0) + 1; });
  const em = { Sembako: "🍚", Minuman: "☕", Makanan: "🍜", "Rumah Tangga": "🧼", Umum: "🛍️" };
  $("cats").innerHTML = Object.entries(by).map(([c, n]) => `<button class="cat" data-c="${esc(c)}"><span class="em">${em[c] || "📦"}</span><b>${esc(c)}</b><small>${n} produk</small></button>`).join("");
  renderCart(); fillIcons();
}

/* ---------- Keranjang ---------- */
const price = (p) => (p.promo_price && p.promo_price < p.price ? p.promo_price : p.price);
function saveCart() { store("cart", cart); renderCart(); }
function renderCart() {
  const n = cart.reduce((a, c) => a + c.qty, 0), b = $("badge"); b.textContent = n; b.classList.add("pop"); setTimeout(() => b.classList.remove("pop"), 250);
  $("ordForm").hidden = !cart.length; $("checkout").hidden = !cart.length;
  if (!cart.length && doneCode) { $("cartList").innerHTML = `<div class="glass done"><b>Pesanan terkirim ✓</b><p>Kode pesanan Anda <strong>${doneCode}</strong>. Simpan kode ini. Toko akan menghubungi Anda lewat WhatsApp.</p></div>`; $("cartTotal").textContent = rp(0); return; }
  $("cartList").innerHTML = cart.length ? cart.map((c, i) => `<div class="ci"><span><b>${esc(c.name)}</b><small>${rp(c.price)} × ${c.qty}</small></span><span class="qty"><button data-q="${i}" data-d="-1" aria-label="Kurangi">−</button><b>${c.qty}</b><button data-q="${i}" data-d="1" aria-label="Tambah">+</button></span></div>`).join("") : '<div class="empty">Keranjang masih kosong</div>';
  $("cartTotal").textContent = rp(cart.reduce((a, c) => a + c.price * c.qty, 0));
}
function addToCart(id) {
  const p = P.find((x) => x.id === id); if (!p) return;
  doneCode = ""; const c = cart.find((x) => x.id === id); c ? c.qty++ : cart.push({ id, name: p.name, price: price(p), qty: 1 });
  saveCart(); toast(`${p.name} masuk keranjang`);
}
$("checkout").onclick = () => {
  if (!cart.length) return toast("Keranjang masih kosong");
  const total = cart.reduce((a, c) => a + c.price * c.qty, 0);
  const text = `Halo, saya ingin memesan:\n${cart.map((c) => `- ${c.name} x${c.qty} = ${rp(c.price * c.qty)}`).join("\n")}\nTotal: ${rp(total)}`;
  const wa = String(S.wa || "").replace(/\D/g, "");
  if (!wa) { navigator.clipboard && navigator.clipboard.writeText(text); return toast("Nomor WhatsApp toko belum diatur. Pesanan disalin."); }
  open(`https://wa.me/${wa.replace(/^0/, "62")}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
};
const cust = store("cust") || {};
$("oName").value = cust.n || ""; $("oPhone").value = cust.p || ""; $("oAddr").value = cust.a || "";
$("ordForm").onsubmit = async (e) => {
  e.preventDefault();
  if (!cart.length) return toast("Keranjang masih kosong");
  if (cart.some((c) => String(c.id).startsWith("demo"))) return toast("Produk contoh belum bisa dipesan. Tambahkan produk asli di aplikasi staf.");
  const btn = $("ordBtn"); btn.disabled = true; btn.textContent = "Mengirim…";
  try {
    const r = await fetch(`${SB}/rpc/place_order`, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ p_name: $("oName").value, p_phone: $("oPhone").value, p_address: $("oAddr").value, p_note: $("oNote").value, p_items: cart.map((c) => ({ id: c.id, qty: c.qty })) }) });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error((j && j.message) || "Gagal mengirim pesanan. Coba lagi.");
    store("cust", { n: $("oName").value.trim(), p: $("oPhone").value.trim(), a: $("oAddr").value.trim() });
    doneCode = j; cart = []; $("oNote").value = ""; saveCart(); toast("Pesanan terkirim!");
  } catch (err) { toast(err.message); }
  btn.disabled = false; btn.textContent = "Kirim Pesanan";
};
const panel = (open) => { $("cartBox").classList.toggle("on", open); $("cartBox").setAttribute("aria-hidden", !open); $("scrim").classList.toggle("on", open); };
$("btnCart").onclick = () => panel(true); $("cartClose").onclick = () => panel(false);

/* ---------- Klik: tambah, wishlist, kategori, jumlah ---------- */
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-a],[data-w],[data-c],[data-q]"); if (!t) return;
  if (t.dataset.a) addToCart(t.dataset.a);
  if (t.dataset.w) { const id = t.dataset.w; wish = wish.includes(id) ? wish.filter((x) => x !== id) : [...wish, id]; store("wish", wish); document.querySelectorAll(`[data-w="${id}"]`).forEach((b) => { b.classList.toggle("on", wish.includes(id)); b.setAttribute("aria-pressed", wish.includes(id)); }); toast(wish.includes(id) ? "Ditambahkan ke wishlist" : "Dihapus dari wishlist"); }
  if (t.dataset.c) { openSearch(t.dataset.c); }
  if (t.dataset.q) { const c = cart[+t.dataset.q]; c.qty += +t.dataset.d; if (c.qty <= 0) cart.splice(+t.dataset.q, 1); saveCart(); }
});

/* ---------- Pencarian ---------- */
function openSearch(q = "") { $("sov").hidden = false; $("scrim").classList.add("on"); $("sIn").value = q; $("sIn").focus(); runSearch(); }
function runSearch() { const q = $("sIn").value.trim().toLowerCase(); const r = P.filter((p) => !q || p.name.toLowerCase().includes(q) || (p.category || "").toLowerCase() === q); $("sRes").innerHTML = r.length ? r.map(card).join("") : '<div class="empty">Produk tidak ditemukan</div>'; fillIcons(); }
$("btnSearch").onclick = () => openSearch(); $("sIn").oninput = runSearch;
$("sClose").onclick = () => { $("sov").hidden = true; if (!$("cartBox").classList.contains("on") && !$("links").classList.contains("on")) $("scrim").classList.remove("on"); };

/* ---------- Navbar ---------- */
const links = [...document.querySelectorAll("#links a")];
function moveInk() { const a = document.querySelector("#links a.active"), k = $("ink"); if (a && innerWidth > 900) { k.style.width = a.offsetWidth * .5 + "px"; k.style.transform = `translateX(${a.offsetLeft + a.offsetWidth * .25}px)`; } }
function menu(open) { $("links").classList.toggle("on", open); $("burger").setAttribute("aria-expanded", open); $("scrim").classList.toggle("on", open); }
$("burger").onclick = () => menu(!$("links").classList.contains("on"));
links.forEach((a) => a.addEventListener("click", () => menu(false)));
$("scrim").onclick = () => { menu(false); panel(false); $("sov").hidden = true; $("scrim").classList.remove("on"); };
addEventListener("keydown", (e) => { if (e.key === "Escape") $("scrim").click(); });
addEventListener("scroll", () => $("nav").classList.toggle("scrolled", scrollY > 30), { passive: true });
addEventListener("resize", moveInk);
const spy = new IntersectionObserver((en) => en.forEach((x) => { if (x.isIntersecting) { links.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === "#" + x.target.id)); moveInk(); } }), { rootMargin: "-45% 0px -50% 0px" });
["beranda", "produk", "kategori", "promo", "tentang"].forEach((id) => spy.observe($(id)));

/* ---------- Animasi ---------- */
const io = new IntersectionObserver((en) => en.forEach((x) => { if (x.isIntersecting) { x.target.classList.add("in"); io.unobserve(x.target); } }), { threshold: .08 });
document.querySelectorAll(".rv").forEach((s) => io.observe(s));
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
if (!reduce) addEventListener("pointermove", (e) => { if (innerWidth < 900) return; $("heroImg").style.transform = `translate(${(e.clientX / innerWidth - .5) * 18}px,${(e.clientY / innerHeight - .5) * 18}px)`; });
document.addEventListener("pointerdown", (e) => {
  const t = e.target.closest(".btn,.add,.ib"); if (!t) return;
  const r = t.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2, s = document.createElement("span");
  s.className = "rip"; s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`; t.appendChild(s); setTimeout(() => s.remove(), 600);
});

/* ---------- Newsletter ---------- */
$("newsForm").onsubmit = async (e) => {
  e.preventDefault(); const email = $("newsMail").value.trim();
  try {
    const r = await fetch(`${SB}/subscribers`, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json", Prefer: "return=minimal" }, body: JSON.stringify({ email }) });
    toast(r.ok || r.status === 409 ? "Terima kasih, Anda sudah terdaftar!" : "Pendaftaran belum aktif. Coba lagi nanti.");
    if (r.ok || r.status === 409) $("newsMail").value = "";
  } catch { toast("Tidak ada koneksi. Coba lagi nanti."); }
};

/* ---------- Mulai ---------- */
fillIcons(); renderCart(); moveInk();
const done = () => $("load").classList.add("off");
addEventListener("load", () => setTimeout(done, 300)); setTimeout(done, 2500);
load();
