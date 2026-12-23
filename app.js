// Telegram WebApp initialization (з точним розрізненням реального Telegram Mini App vs окремої вкладки браузера)
const tg = window.Telegram?.WebApp;
const _isWebTgPlatform = Boolean(tg && /^(web|weba|webk)$/i.test(String(tg.platform || "")));
const _isEmbeddedFrame = (() => {
  try { return window.self !== window.top; } catch (_) { return true; }
})();
const _hasNativeTgBridge = Boolean(
  window.TelegramWebviewProxy ||
  (window.external && typeof window.external.notify === "function")
);
const isInTelegram = Boolean(
  tg && (
    (_isWebTgPlatform && _isEmbeddedFrame) ||
    (!_isWebTgPlatform && (_hasNativeTgBridge || Boolean(tg.initData)))
  )
);
if (isInTelegram) {
  try {
    tg.ready();
    tg.expand();
  } catch (_) {}
  if (tg.BackButton) {
    tg.BackButton.onClick(() => {
      if (photoLightbox && photoLightbox.classList.contains("open")) {
        closeLightbox();
      } else {
        closeModal();
      }
    });
  }
}

// Global State
let allProducts = [];
let allCategories = [];
let soldProducts = [];
let soldCategories = [];
let soldLoaded = false;
let soldLoading = false;
let soldCountHint = 0;
let isAdminUser = false;
let verifiedAdminHash = "";
const ADMIN_HASH_SALT = "modnyashki-adm-v1:";
const ADMIN_STORAGE_KEY = "modnyashki_adm_sig";

let filteredProducts = [];
let displayedCount = 0;
const BATCH_SIZE = 24;
let botUsername = "Clothesshopua_bot";

let activeCategoryId = 0;
let searchQuery = "";
let onlyInStock = false;
let onlyDiscount = false;
let onlyNew = false;
let onlyPreorder = false;
let onlySold = false;
let selectedSize = "";
let sortMode = "default";
let reverseOrder = false;
let currentModalProduct = null;
let modalPhotos = [];
let currentPhotoIndex = 0;
let deferredInstallPrompt = null;
let toastTimer = null;

// DOM Elements
const searchInput = document.getElementById("searchInput");
const searchClearBtn = document.getElementById("searchClearBtn");
const categoriesNav = document.getElementById("categoriesNav");
const productsGrid = document.getElementById("productsGrid");
const emptyState = document.getElementById("emptyState");
const resetFiltersBtn = document.getElementById("resetFiltersBtn");
const totalCountBadge = document.getElementById("totalCountBadge");
const loadMoreSpinner = document.querySelector(".loader-spinner");

// Filter chips & header controls
const chipInStock = document.getElementById("filterInStock");
const chipDiscount = document.getElementById("filterDiscount");
const chipNew = document.getElementById("filterNew");
const chipPreorder = document.getElementById("filterPreorder");
const chipSold = document.getElementById("filterSold");
const sizeFilterSelect = document.getElementById("sizeFilterSelect");
const sortFilterSelect = document.getElementById("sortFilterSelect");
const orderNormalBtn = document.getElementById("orderNormalBtn");
const orderReverseBtn = document.getElementById("orderReverseBtn");
const openBrowserBtn = document.getElementById("openBrowserBtn");
const fullscreenBtn = document.getElementById("fullscreenBtn");
const installAppBtn = document.getElementById("installAppBtn");
const appToast = document.getElementById("appToast");

// Modal Elements
const productModal = document.getElementById("productModal");
const modalCloseBtn = document.getElementById("modalCloseBtn");
const modalGallery = document.getElementById("modalGallery");
const modalImg = document.getElementById("modalImg");
const downloadPhotoBtn = document.getElementById("downloadPhotoBtn");
const galleryPrevBtn = document.getElementById("galleryPrevBtn");
const galleryNextBtn = document.getElementById("galleryNextBtn");
const galleryCounter = document.getElementById("galleryCounter");
const modalThumbs = document.getElementById("modalThumbs");
const modalBadges = document.getElementById("modalBadges");
const modalArticle = document.getElementById("modalArticle");
const copyArtBtn = document.getElementById("copyArtBtn");
const copyDescBtn = document.getElementById("copyDescBtn");
const modalTitle = document.getElementById("modalTitle");
const modalPrice = document.getElementById("modalPrice");
const modalOldPrice = document.getElementById("modalOldPrice");
const modalDiscountTag = document.getElementById("modalDiscountTag");
const modalSizesGrid = document.getElementById("modalSizesGrid");
const legendPreorderItem = document.getElementById("legendPreorderItem");
const modalDescription = document.getElementById("modalDescription");
const modalMeasurementsBox = document.getElementById("modalMeasurementsBox");
const modalMeasurementsList = document.getElementById("modalMeasurementsList");
const btnReserveInBot = document.getElementById("btnReserveInBot");
const btnOrderInBot = document.getElementById("btnOrderInBot");

// Lightbox Elements
const photoLightbox = document.getElementById("photoLightbox");
const lightboxStage = document.getElementById("lightboxStage");
const lightboxImg = document.getElementById("lightboxImg");
const lightboxCounter = document.getElementById("lightboxCounter");
const lightboxPrevBtn = document.getElementById("lightboxPrevBtn");
const lightboxNextBtn = document.getElementById("lightboxNextBtn");
const lightboxDownloadBtn = document.getElementById("lightboxDownloadBtn");
const lightboxCloseBtn = document.getElementById("lightboxCloseBtn");

function showToast(msg, durationMs = 2200) {
  if (!appToast) return;
  appToast.textContent = msg;
  appToast.classList.add("show");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    appToast.classList.remove("show");
  }, durationMs);
}

function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopyText(text));
  }
  return fallbackCopyText(text);
}

function fallbackCopyText(text) {
  return new Promise((resolve, reject) => {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      if (ok) resolve();
      else reject(new Error("Copy failed"));
    } catch (e) {
      reject(e);
    }
  });
}

// Компактний SHA-256 (Web Crypto + резервна реалізація для старих WebView) для перевірки прав адміна без відкритих ID
function _sha256FallbackHex(asciiStr) {
  const bytes = new TextEncoder ? Array.from(new TextEncoder().encode(asciiStr)) : Array.from(unescape(encodeURIComponent(asciiStr)), (c) => c.charCodeAt(0));
  const K = [
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
  ];
  const H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while ((bytes.length % 64) !== 56) bytes.push(0);
  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  bytes.push((hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff);
  bytes.push((lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  const w = new Array(64);
  for (let i = 0; i < bytes.length; i += 64) {
    for (let j = 0; j < 16; j++) {
      w[j] = ((bytes[i + j * 4] << 24) | (bytes[i + j * 4 + 1] << 16) | (bytes[i + j * 4 + 2] << 8) | bytes[i + j * 4 + 3]) >>> 0;
    }
    for (let j = 16; j < 64; j++) {
      const s0 = (rotr(w[j - 15], 7) ^ rotr(w[j - 15], 18) ^ (w[j - 15] >>> 3)) >>> 0;
      const s1 = (rotr(w[j - 2], 17) ^ rotr(w[j - 2], 19) ^ (w[j - 2] >>> 10)) >>> 0;
      w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let j = 0; j < 64; j++) {
      const S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
      const ch = ((e & f) ^ (~e & g)) >>> 0;
      const t1 = (h + S1 + ch + K[j] + w[j]) >>> 0;
      const S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return H.map((v) => v.toString(16).padStart(8, "0")).join("");
}

async function computeAdminHash(userId) {
  const payload = `${ADMIN_HASH_SALT}${String(userId).trim()}`;
  try {
    if (window.crypto?.subtle && typeof TextEncoder !== "undefined") {
      const buf = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
      const hex = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
      return hex.slice(0, 24);
    }
  } catch (_) {}
  return _sha256FallbackHex(payload).slice(0, 24);
}

async function detectAdminUser(adminHashes) {
  isAdminUser = false;
  verifiedAdminHash = "";
  const validSet = new Set(Array.isArray(adminHashes) ? adminHashes.map((h) => String(h || "").trim()) : []);
  if (validSet.size === 0) return;

  // 1. Якщо Telegram передав реальний user.id — довіряємо ТІЛЬКИ йому (щоб звичайний клієнт ніколи не отримав доступ)
  const tgUid = tg?.initDataUnsafe?.user?.id;
  if (tgUid) {
    const h = await computeAdminHash(tgUid);
    if (validSet.has(h)) {
      isAdminUser = true;
      verifiedAdminHash = h;
    }
    return;
  }

  // 2. Якщо user.id відсутній (нижня Reply-кнопка Telegram або окремий браузер) — перевіряємо ?adm=...
  try {
    const params = new URLSearchParams(window.location.search);
    const urlSig = (params.get("adm") || "").trim();
    if (urlSig && validSet.has(urlSig)) {
      isAdminUser = true;
      verifiedAdminHash = urlSig;
      if (!isInTelegram) {
        try { localStorage.setItem(ADMIN_STORAGE_KEY, urlSig); } catch (_) {}
      }
      params.delete("adm");
      const nextSearch = params.toString();
      const cleanPath = window.location.pathname + (nextSearch ? `?${nextSearch}` : "") + (window.location.hash || "");
      try { window.history.replaceState(null, "", cleanPath); } catch (_) {}
      return;
    }
    // Збережений адмін-режим у браузері (після переходу по «🌐 У браузері» з Telegram)
    if (!isInTelegram) {
      const savedSig = (localStorage.getItem(ADMIN_STORAGE_KEY) || "").trim();
      if (savedSig && validSet.has(savedSig)) {
        isAdminUser = true;
        verifiedAdminHash = savedSig;
      }
    }
  } catch (_) {}
}

function updateSoldChipVisibility() {
  if (!chipSold) return;
  if (!isAdminUser) {
    chipSold.style.display = "none";
    return;
  }
  const cnt = soldLoaded ? soldProducts.length : soldCountHint;
  chipSold.textContent = cnt > 0 ? `🔒 ПРОДАНО (${cnt})` : "🔒 ПРОДАНО";
  chipSold.style.display = "inline-flex";
}

async function ensureSoldCatalogLoaded() {
  if (soldLoaded || soldLoading) return soldLoaded;
  soldLoading = true;
  if (chipSold) chipSold.textContent = "⏳ ПРОДАНО...";
  try {
    const res = await fetch("sold_catalog.json?v=" + Date.now());
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    soldProducts = Array.isArray(data.products) ? data.products : [];
    soldCategories = Array.isArray(data.categories) ? data.categories : [];
    soldLoaded = true;
  } catch (err) {
    console.warn("Не вдалося завантажити sold_catalog.json:", err);
    soldProducts = [];
    soldCategories = [{ id: 0, name: "Усі продані", emoji: "📦", count: 0 }];
    showToast("Розділ ПРОДАНО з'явиться після найближчого /sync у боті", 3200);
  } finally {
    soldLoading = false;
    updateSoldChipVisibility();
  }
  return soldLoaded;
}

function exitSoldMode() {
  if (!onlySold) return;
  onlySold = false;
  if (chipSold) chipSold.classList.remove("active");
  activeCategoryId = 0;
  selectedSize = "";
  sizeFilterSelect.value = "";
  renderCategories();
  populateSizesFilter();
}

// Налаштування кнопок розвороту, браузера та встановлення на головний екран (PWA / Telegram Home Screen)
function setupWindowControls() {
  // Реєстрація Service Worker для PWA (тільки по HTTPS / localhost)
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  const isStandalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
  const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent || "");

  if (installAppBtn) {
    if (isInTelegram && typeof tg.addToHomeScreen === "function") {
      installAppBtn.style.display = "inline-flex";
      installAppBtn.title = "Додати ярлик на екран смартфона";
      installAppBtn.addEventListener("click", () => {
        try {
          tg.addToHomeScreen();
          if (tg?.HapticFeedback) tg.HapticFeedback.impactOccurred("light");
        } catch (_) {
          showToast("Відкрийте меню ⋮ вгорі → «Додати на головний екран»", 3200);
        }
      });
    } else if (!isInTelegram && !isStandalone) {
      window.addEventListener("beforeinstallprompt", (e) => {
        e.preventDefault();
        deferredInstallPrompt = e;
        installAppBtn.style.display = "inline-flex";
      });
      if (isIOS) {
        installAppBtn.style.display = "inline-flex";
      }
      installAppBtn.addEventListener("click", async () => {
        if (deferredInstallPrompt) {
          deferredInstallPrompt.prompt();
          try {
            await deferredInstallPrompt.userChoice;
          } catch (_) {}
          deferredInstallPrompt = null;
          installAppBtn.style.display = "none";
        } else if (isIOS) {
          showToast("Safari: натисніть «Поділитися» ⬆️ → «На екран «Домой»»", 3800);
        } else {
          showToast("Меню браузера ⋮ → «Встановити додаток»", 3200);
        }
      });
    }
  }

  if (!isInTelegram) return;

  if (openBrowserBtn) {
    const isDesktopClient =
      tg.platform === "tdesktop" ||
      tg.platform === "macos" ||
      tg.platform === "web" ||
      tg.platform === "weba" ||
      tg.platform === "webk";
    openBrowserBtn.textContent = isDesktopClient ? "🌐 У браузері" : "🌐";
    openBrowserBtn.style.display = "inline-flex";
    openBrowserBtn.addEventListener("click", () => {
      // Відкриваємо чистий URL без #tgWebApp... хешу, щоб у браузері коректно працювали посилання в бот і скачування
      let cleanUrl = window.location.origin + window.location.pathname;
      if (isAdminUser && verifiedAdminHash) {
        cleanUrl += `?adm=${encodeURIComponent(verifiedAdminHash)}`;
      }
      try {
        if (typeof tg.openLink === "function") {
          tg.openLink(cleanUrl);
          return;
        }
      } catch (_) {}
      window.open(cleanUrl, "_blank");
    });
  }

  if (fullscreenBtn && typeof tg.requestFullscreen === "function") {
    fullscreenBtn.style.display = "inline-flex";
    const syncFsIcon = () => {
      fullscreenBtn.textContent = tg.isFullscreen ? "🗗" : "⛶";
      fullscreenBtn.title = tg.isFullscreen ? "Згорнути" : "На весь екран";
    };
    syncFsIcon();
    fullscreenBtn.addEventListener("click", () => {
      try {
        if (tg.isFullscreen && typeof tg.exitFullscreen === "function") {
          tg.exitFullscreen();
        } else {
          tg.requestFullscreen();
        }
      } catch (_) {
        try { tg.expand(); } catch (__) {}
      }
      setTimeout(syncFsIcon, 250);
    });
    if (typeof tg.onEvent === "function") {
      try {
        tg.onEvent("fullscreenChanged", syncFsIcon);
      } catch (_) {}
    }
  }
}

function escapeHtml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isPreorderProduct(p) {
  if (!p) return false;
  if (p.is_preorder) return true;
  const cn = String(p.category_name || "").toLowerCase();
  return cn.includes("передзамовлен");
}

function getProductPhotos(prod) {
  if (!prod) return ["placeholder.svg"];
  const list = [];
  if (Array.isArray(prod.photos) && prod.photos.length > 0) {
    prod.photos.forEach((p) => {
      if (p && !list.includes(p)) list.push(p);
    });
  }
  if (list.length === 0 && prod.photo) {
    list.push(prod.photo);
  }
  return list.length > 0 ? list : ["placeholder.svg"];
}

// 1. Ініціалізація та завантаження каталогу
async function initApp() {
  try {
    const res = await fetch("catalog.json?v=" + Date.now());
    if (!res.ok) throw new Error("Не вдалося завантажити catalog.json");
    const data = await res.json();

    allCategories = data.categories || [];
    allProducts = data.products || [];
    soldCountHint = Number(data.sold_count || 0);
    if (data.bot_username) {
      botUsername = data.bot_username;
    }

    await detectAdminUser(data.admin_hashes || []);
    updateSoldChipVisibility();

    renderCategories();
    populateSizesFilter();
    applyFilters();
  } catch (err) {
    console.error("Помилка ініціалізації:", err);
    productsGrid.innerHTML = `
      <div style="grid-column: 1/-1; text-align: center; padding: 40px 10px;">
        <p style="color: #e91e63; font-weight: 700;">Помилка завантаження каталогу</p>
        <p style="font-size: 12px; color: var(--hint-color); margin-top: 6px;">Перевірте інтернет-з'єднання або спробуйте пізніше</p>
      </div>
    `;
  }
}

// 2. Рендер кнопок категорій
function renderCategories() {
  categoriesNav.innerHTML = "";
  const sourceCats = onlySold
    ? (soldCategories.length > 0 ? soldCategories : [{ id: 0, name: "Усі продані", emoji: "📦", count: soldProducts.length }])
    : allCategories;
  sourceCats.forEach((cat) => {
    const chip = document.createElement("button");
    chip.className = `cat-chip ${cat.id === activeCategoryId ? "active" : ""}`;
    chip.dataset.id = cat.id;
    chip.innerHTML = `
      <span>${escapeHtml(cat.emoji || "🛍️")}</span>
      <span>${escapeHtml(cat.name)}</span>
      <span class="cat-count">(${Number(cat.count) || 0})</span>
    `;
    chip.addEventListener("click", () => {
      if (activeCategoryId !== cat.id) {
        activeCategoryId = cat.id;
        document.querySelectorAll(".cat-chip").forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        if (tg?.HapticFeedback) tg.HapticFeedback.selectionChanged();
        applyFilters();
      }
    });
    categoriesNav.appendChild(chip);
  });
}

function isSizeAvailableForProduct(prod, s) {
  if (!s || !s.size) return false;
  if (Number(s.stock || 0) > 0) return true;
  if (isPreorderProduct(prod)) {
    return typeof s.preorder_stock !== "number" || s.preorder_stock !== 0;
  }
  return false;
}

// 3. Заповнення випадаючого списку розмірів
function populateSizesFilter() {
  const sizesSet = new Set();
  const sourceList = onlySold ? soldProducts : allProducts;
  sourceList.forEach((p) => {
    if (p.sizes && Array.isArray(p.sizes)) {
      p.sizes.forEach((s) => {
        if (onlySold ? Boolean(s && s.size) : isSizeAvailableForProduct(p, s)) {
          sizesSet.add(s.size.trim());
        }
      });
    }
  });

  const sortedSizes = Array.from(sizesSet).sort((a, b) => {
    const numA = parseInt(a);
    const numB = parseInt(b);
    if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
    return a.localeCompare(b);
  });

  sizeFilterSelect.innerHTML = `<option value="">📏 Всі розміри</option>`;
  sortedSizes.forEach((sz) => {
    const opt = document.createElement("option");
    opt.value = sz;
    opt.textContent = `р. ${sz}`;
    sizeFilterSelect.appendChild(opt);
  });
}

// 4. Фільтрація та сортування товарів
function applyFilters() {
  const sourceList = onlySold ? soldProducts : allProducts;
  filteredProducts = sourceList.filter((p) => {
    if (activeCategoryId !== 0 && p.category_id !== activeCategoryId) {
      return false;
    }
    if (!onlySold) {
      if (onlyInStock && (!p.total_stock || p.total_stock <= 0)) {
        return false;
      }
      if (onlyDiscount && (!p.manual_discount || p.manual_discount <= 0)) {
        return false;
      }
      if (onlyNew && !p.is_new) {
        return false;
      }
      if (onlyPreorder && !isPreorderProduct(p)) {
        return false;
      }
    }
    if (selectedSize) {
      const hasSize = (p.sizes || []).some(
        (s) =>
          s.size &&
          s.size.trim().toLowerCase() === selectedSize.toLowerCase() &&
          (onlySold || isSizeAvailableForProduct(p, s))
      );
      if (!hasSize) return false;
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const inArt = (p.article || "").toLowerCase().includes(q);
      const inName = (p.name || "").toLowerCase().includes(q);
      const inDesc = (p.description || "").toLowerCase().includes(q);
      if (!inArt && !inName && !inDesc) return false;
    }
    return true;
  });

  // Сортування
  if (sortMode === "price_asc") {
    filteredProducts.sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
  } else if (sortMode === "price_desc") {
    filteredProducts.sort((a, b) => Number(b.price || 0) - Number(a.price || 0));
  } else if (sortMode === "newest" || onlyNew) {
    filteredProducts.sort((a, b) => {
      const ta = String(a.new_added_at || "");
      const tb = String(b.new_added_at || "");
      if (tb !== ta) return tb.localeCompare(ta);
      return (b.id || 0) - (a.id || 0);
    });
  }

  // Переворот порядку (стрілочки ↓ / ↑): нижні картки стають зверху, верхні — знизу
  if (reverseOrder) {
    filteredProducts.reverse();
  }

  totalCountBadge.textContent = `${filteredProducts.length} шт.`;
  productsGrid.innerHTML = "";
  displayedCount = 0;

  if (filteredProducts.length === 0) {
    emptyState.style.display = "block";
  } else {
    emptyState.style.display = "none";
    loadMoreProducts();
  }
}

// 5. Почергове підвантаження порцій карток (Lazy Loading)
function loadMoreProducts() {
  const nextBatch = filteredProducts.slice(displayedCount, displayedCount + BATCH_SIZE);
  if (nextBatch.length === 0) return;

  const fragment = document.createDocumentFragment();

  nextBatch.forEach((prod) => {
    const card = document.createElement("div");
    card.className = "product-card";

    let badgesHtml = "";
    if (isPreorderProduct(prod)) {
      badgesHtml += `<span class="badge badge-preorder">✈️ Передзамовлення</span>`;
    }
    if (prod.is_new) {
      badgesHtml += `<span class="badge badge-new">Новинка</span>`;
    }
    if (prod.manual_discount && prod.manual_discount > 0) {
      badgesHtml += `<span class="badge badge-discount">-${Math.round(prod.manual_discount)}%</span>`;
    }
    if (prod.is_sold || onlySold) {
      badgesHtml += `<span class="badge badge-sold">Продано</span>`;
    } else if (prod.total_stock <= 0 && !isPreorderProduct(prod)) {
      if (prod.has_active_reserve) {
        badgesHtml += `<span class="badge badge-reserve">⏳ У броні</span>`;
      } else {
        badgesHtml += `<span class="badge badge-out">Немає</span>`;
      }
    }

    const minBaseP = Number(prod.price || 0);
    const maxBaseP = Number(prod.max_price && prod.max_price > minBaseP ? prod.max_price : minBaseP);
    const hasPriceRange = Math.round(maxBaseP) > Math.round(minBaseP);
    const discFrac = prod.manual_discount && prod.manual_discount > 0 ? Math.min(prod.manual_discount, 99) / 100 : 0;

    let priceLabel = hasPriceRange
      ? `${Math.round(minBaseP)} – ${Math.round(maxBaseP)} грн`
      : `${Math.round(minBaseP)} грн`;

    let oldPriceHtml = "";
    if (discFrac > 0) {
      const oldMin = Math.round(minBaseP / (1 - discFrac));
      const oldMax = Math.round(maxBaseP / (1 - discFrac));
      const oldStr = hasPriceRange ? `${oldMin}–${oldMax} грн` : `${oldMin} грн`;
      oldPriceHtml = `<span class="card-old-price">${oldStr}</span>`;
    }

    let sizesHtml = "";
    if (prod.sizes && prod.sizes.length > 0) {
      const isSoldCard = Boolean(prod.is_sold || onlySold);
      const availSizes = isSoldCard
        ? prod.sizes.filter((s) => s && s.size)
        : prod.sizes.filter((s) => isSizeAvailableForProduct(prod, s));
      const displaySizes = availSizes.slice(0, 4);
      const pillClass = isSoldCard ? "size-pill" : "size-pill in-stock";
      sizesHtml = displaySizes
        .map((s) => `<span class="${pillClass}">${escapeHtml(s.size)}</span>`)
        .join("");
      if (availSizes.length > 4) {
        sizesHtml += `<span class="size-pill">+${availSizes.length - 4}</span>`;
      }
    }

    const photoSrc = escapeHtml(prod.photo || "placeholder.svg");
    const safeTitle = escapeHtml(prod.name || prod.article || "");
    const safeArt = escapeHtml(prod.article || "—");

    card.innerHTML = `
      <div class="card-img-box">
        <div class="card-badges">${badgesHtml}</div>
        <img src="${photoSrc}" alt="${safeTitle}" loading="lazy" onerror="this.src='placeholder.svg'">
        <span class="card-art-tag">${safeArt}</span>
      </div>
      <div class="card-info">
        <div class="card-title">${safeTitle}</div>
        <div class="card-price-row">
          <span class="card-price">${priceLabel}</span>
          ${oldPriceHtml}
        </div>
        <div class="card-sizes">${sizesHtml}</div>
      </div>
    `;

    card.addEventListener("click", () => openModal(prod));
    fragment.appendChild(card);
  });

  productsGrid.appendChild(fragment);
  displayedCount += nextBatch.length;
}

// 6. Нескінченний скрол
window.addEventListener("scroll", () => {
  if (displayedCount >= filteredProducts.length) return;
  const { scrollTop, scrollHeight, clientHeight } = document.documentElement;
  if (scrollTop + clientHeight >= scrollHeight - 400) {
    loadMoreProducts();
  }
});

// 7. Галерея та завантаження фото
function updateGalleryView() {
  const total = modalPhotos.length;
  if (currentPhotoIndex < 0) currentPhotoIndex = total - 1;
  if (currentPhotoIndex >= total) currentPhotoIndex = 0;

  const src = modalPhotos[currentPhotoIndex] || "placeholder.svg";
  modalImg.src = src;
  modalImg.onerror = () => { modalImg.src = "placeholder.svg"; };

  if (photoLightbox && photoLightbox.classList.contains("open")) {
    lightboxImg.src = src;
    lightboxCounter.textContent = `${currentPhotoIndex + 1}/${total}`;
  }

  const hasMultiple = total > 1;
  if (galleryPrevBtn) galleryPrevBtn.style.display = hasMultiple ? "flex" : "none";
  if (galleryNextBtn) galleryNextBtn.style.display = hasMultiple ? "flex" : "none";
  if (lightboxPrevBtn) lightboxPrevBtn.style.display = hasMultiple ? "flex" : "none";
  if (lightboxNextBtn) lightboxNextBtn.style.display = hasMultiple ? "flex" : "none";
  if (galleryCounter) {
    galleryCounter.style.display = hasMultiple ? "block" : "none";
    galleryCounter.textContent = `${currentPhotoIndex + 1}/${total}`;
  }

  if (modalThumbs) {
    modalThumbs.querySelectorAll(".modal-thumb").forEach((el, idx) => {
      el.classList.toggle("active", idx === currentPhotoIndex);
    });
  }
}

function renderModalThumbs() {
  if (!modalThumbs) return;
  modalThumbs.innerHTML = "";
  if (modalPhotos.length <= 1) {
    modalThumbs.style.display = "none";
    return;
  }
  modalThumbs.style.display = "flex";
  modalPhotos.forEach((src, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `modal-thumb ${idx === currentPhotoIndex ? "active" : ""}`;
    btn.innerHTML = `<img src="${escapeHtml(src)}" alt="Фото ${idx + 1}" loading="lazy">`;
    const thumbImg = btn.querySelector("img");
    thumbImg.onerror = () => {
      btn.style.display = "none";
    };
    btn.addEventListener("click", () => {
      currentPhotoIndex = idx;
      if (tg?.HapticFeedback) tg.HapticFeedback.selectionChanged();
      updateGalleryView();
    });
    modalThumbs.appendChild(btn);
  });
}

async function downloadCurrentPhoto(triggerBtn) {
  if (!currentModalProduct) return;
  const relSrc = modalPhotos[currentPhotoIndex] || currentModalProduct.photo;
  if (!relSrc || relSrc === "placeholder.svg") {
    showToast("Фото недоступне для завантаження");
    return;
  }

  const absUrl = new URL(relSrc, window.location.href).href;
  const safeArt = String(currentModalProduct.article || `product_${currentModalProduct.id}`)
    .replace(/[^a-zA-Z0-9_-]/g, "_");
  const suffix = currentPhotoIndex > 0 ? `_${currentPhotoIndex + 1}` : "";
  const fileName = `${safeArt}${suffix}.jpg`;

  if (tg?.HapticFeedback) tg.HapticFeedback.impactOccurred("light");

  // 1. Нативне завантаження через Telegram Bot API 8.0+ (найкраще працює на iOS та Android)
  if (isInTelegram && typeof tg.downloadFile === "function") {
    try {
      tg.downloadFile({ url: absUrl, file_name: fileName }, (accepted) => {
        if (accepted !== false) {
          showToast("⬇️ Фото завантажується...");
        }
      });
      if (triggerBtn && triggerBtn === downloadPhotoBtn) {
        downloadPhotoBtn.classList.add("done");
        setTimeout(() => downloadPhotoBtn.classList.remove("done"), 1400);
      }
      return;
    } catch (_) {}
  }

  // 2. Звичайний браузер або старіші клієнти — пробуємо Blob download
  try {
    const resp = await fetch(absUrl);
    if (!resp.ok) throw new Error("HTTP " + resp.status);
    const blob = await resp.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 3000);
    if (triggerBtn && triggerBtn === downloadPhotoBtn) {
      downloadPhotoBtn.classList.add("done");
      setTimeout(() => downloadPhotoBtn.classList.remove("done"), 1400);
    }
    showToast("✅ Фото збережено!");
    return;
  } catch (_) {}

  // 3. Резервний варіант — відкрити фото напряму
  if (isInTelegram && typeof tg.openLink === "function") {
    tg.openLink(absUrl);
  } else {
    window.open(absUrl, "_blank");
  }
}

// Свайпи для галереї та повноекранного перегляду
function bindSwipe(el, onSwipeLeft, onSwipeRight) {
  if (!el) return;
  let startX = 0;
  let startY = 0;
  el.addEventListener("touchstart", (e) => {
    if (!e.touches || e.touches.length !== 1) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
  }, { passive: true });
  el.addEventListener("touchend", (e) => {
    if (!e.changedTouches || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - startX;
    const dy = e.changedTouches[0].clientY - startY;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) onSwipeLeft();
      else onSwipeRight();
    }
  }, { passive: true });
}

bindSwipe(
  modalGallery,
  () => { if (modalPhotos.length > 1) { currentPhotoIndex++; updateGalleryView(); } },
  () => { if (modalPhotos.length > 1) { currentPhotoIndex--; updateGalleryView(); } }
);
bindSwipe(
  lightboxStage,
  () => { if (modalPhotos.length > 1) { currentPhotoIndex++; updateGalleryView(); } },
  () => { if (modalPhotos.length > 1) { currentPhotoIndex--; updateGalleryView(); } }
);

function openLightbox() {
  if (!photoLightbox || modalPhotos.length === 0) return;
  const src = modalPhotos[currentPhotoIndex] || "placeholder.svg";
  lightboxImg.src = src;
  lightboxCounter.textContent = `${currentPhotoIndex + 1}/${modalPhotos.length}`;
  photoLightbox.classList.add("open");
  if (tg?.HapticFeedback) tg.HapticFeedback.impactOccurred("light");
}

function closeLightbox() {
  if (!photoLightbox) return;
  photoLightbox.classList.remove("open");
}

// 8. Очистка, рендер та копіювання опису і замірів (БЕЗ дроп-ціни та дублюючих заголовків!)
const _RE_EMPTY_ZAMIRY_HDR = /^(?:📐\s*)?(?:замір[иі]?|замер[ыи]?|замріи|вимір[иі]?)\s*[:!\-–—.]*$/i;
const _RE_EMPTY_ROZMIRY_HDR = /^(?:📏\s*)?(?:розмір[иі]?|размер[ыи]?)(?:\s*(?:в|у)?\s*(?:наявност[іи]+|наличи[иі]+))?\s*[:!\-–—.]*$/i;
const _RE_DROP_PRICE_LINE = /^(?:💰\s*)?(?:(?:нова|новая|стара|старая|дроп|опт|роздріб)\s+)?(?:ціна|цена)\b/i;
const _RE_SIZE_PRICE_LINE = /^(?:📏\s*)?(?:розмір[иі]?|размер[ыи]?|р\.?\s*\d).*?\b(?:ціна|цена)\b/i;

function cleanMeasurementsLines(rawMeas) {
  if (!rawMeas) return [];
  const lines = String(rawMeas)
    .split(/\r?\n/)
    .map((ln) => ln.trim())
    .filter((ln) => {
      if (!ln || ln === "." || ln === "-" || ln === ":") return false;
      if (_RE_EMPTY_ZAMIRY_HDR.test(ln)) return false;
      if (_RE_EMPTY_ROZMIRY_HDR.test(ln)) return false;
      return true;
    });
  if (lines.length === 0) return [];
  const firstClean = lines[0].replace(/^(?:замір[иі]?|замер[ыи]?|замріи)\s*[:!\-]*\s*/i, "").trim();
  if (firstClean) {
    lines[0] = firstClean;
  } else {
    lines.shift();
  }
  return lines;
}

function cleanProductDescriptionText(rawDesc, rawMeas = "", stripPrices = true) {
  if (!rawDesc) return "";
  const measLower = String(rawMeas || "").toLowerCase();
  const out = [];
  for (const rawLine of String(rawDesc).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      if (out.length > 0 && out[out.length - 1] !== "") out.push("");
      continue;
    }
    if (_RE_EMPTY_ZAMIRY_HDR.test(line)) continue;
    if (_RE_EMPTY_ROZMIRY_HDR.test(line)) continue;
    if (stripPrices && (_RE_DROP_PRICE_LINE.test(line) || _RE_SIZE_PRICE_LINE.test(line))) continue;
    if (
      /^(?:замір[иі]?|замер[ыи]?|замріи)\b/i.test(line) &&
      measLower &&
      measLower.includes(line.toLowerCase())
    ) {
      continue;
    }
    out.push(line);
  }
  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  return out.join("\n").trim();
}

function buildDescriptionOnlyText(prod) {
  const modalIsPreorder = isPreorderProduct(prod);
  const parts = [];
  if (modalIsPreorder) {
    parts.push(
      prod.preorder_eta
        ? `✈️ Передзамовлення • Орієнтовне прибуття: ${prod.preorder_eta}`
        : "✈️ Доступно за передзамовленням (відправка після прибуття партії)."
    );
  }
  const desc = cleanProductDescriptionText(prod.description || "", prod.measurements || "", true);
  if (desc) parts.push(desc);
  return parts.join("\n\n").trim();
}

function renderModalMeasurements(prod) {
  if (!modalMeasurementsBox || !modalMeasurementsList) return false;
  const measLines = cleanMeasurementsLines(prod.measurements || "");
  const desc = cleanProductDescriptionText(prod.description || "", prod.measurements || "", true);
  const isAlreadyInDesc =
    measLines.length > 0 && desc && desc.includes(measLines[0].slice(0, Math.min(28, measLines[0].length)));

  if (measLines.length === 0 || isAlreadyInDesc) {
    modalMeasurementsBox.style.display = "none";
    modalMeasurementsList.innerHTML = "";
    return false;
  }

  modalMeasurementsList.innerHTML = "";
  measLines.forEach((line) => {
    const row = document.createElement("div");
    row.className = "meas-row";
    // Виділяємо розмір на початку рядка (наприклад: 32(128), 42(158), 146, 122-128, XS, S/M)
    const m = line.match(/^((?:\d{2,3}\s*\(\d{2,3}\)|\d{2,3}(?:\s*[-–/]\s*\d{2,3})?|(?:XXS|XS|S|M|L|XL|XXL)(?:\s*[-–/]\s*(?:XS|S|M|L|XL|XXL))?))\s*[:\-–—]?\s+(.+)$/i);
    if (m) {
      row.innerHTML = `
        <span class="meas-size-chip">${escapeHtml(m[1].trim())}</span>
        <span class="meas-detail">${escapeHtml(m[2].trim())}</span>
      `;
    } else {
      row.innerHTML = `<span class="meas-detail">${escapeHtml(line)}</span>`;
    }
    modalMeasurementsList.appendChild(row);
  });
  modalMeasurementsBox.style.display = "block";
  return true;
}

function buildCopyableClientPost(prod) {
  const lines = [];
  if (prod.name) lines.push(prod.name.trim());
  const desc = cleanProductDescriptionText(prod.description || "", prod.measurements || "", true);
  if (desc) lines.push(desc);
  const measLines = cleanMeasurementsLines(prod.measurements || "");
  const isAlreadyInDesc =
    measLines.length > 0 && desc && desc.includes(measLines[0].slice(0, Math.min(28, measLines[0].length)));
  if (measLines.length > 0 && !isAlreadyInDesc) {
    lines.push(`Заміри:\n${measLines.join("\n")}`);
  }
  const modalIsPreorder = isPreorderProduct(prod);
  const availSizes = (prod.sizes || [])
    .filter((s) => s.stock > 0 || (modalIsPreorder && (typeof s.preorder_stock !== "number" || s.preorder_stock !== 0)))
    .map((s) => (s.color ? `${s.size} (${s.color})` : s.size))
    .filter(Boolean);
  if (availSizes.length > 0) {
    lines.push(`Розміри: ${availSizes.join(", ")}`);
  }
  return lines.join("\n\n").trim();
}

// 9. Відкриття та закриття модального вікна
function openModal(prod) {
  currentModalProduct = prod;
  modalPhotos = getProductPhotos(prod);
  currentPhotoIndex = 0;

  renderModalThumbs();
  updateGalleryView();

  modalArticle.textContent = `Арт: ${prod.article || "—"}`;
  modalTitle.textContent = prod.name || prod.article;

  const mMinP = Number(prod.price || 0);
  const mMaxP = Number(prod.max_price && prod.max_price > mMinP ? prod.max_price : mMinP);
  const mHasRange = Math.round(mMaxP) > Math.round(mMinP);
  modalPrice.textContent = mHasRange
    ? `${Math.round(mMinP)} – ${Math.round(mMaxP)} грн`
    : `${Math.round(mMinP)} грн`;
  if (prod.manual_discount && prod.manual_discount > 0) {
    const clampedDisc = Math.min(Number(prod.manual_discount), 99);
    const oldMin = Math.round(mMinP / (1 - clampedDisc / 100));
    const oldMax = Math.round(mMaxP / (1 - clampedDisc / 100));
    modalOldPrice.textContent = mHasRange ? `${oldMin}–${oldMax} грн` : `${oldMin} грн`;
    modalOldPrice.style.display = "inline";
    modalDiscountTag.textContent = `Знижка -${Math.round(clampedDisc)}%`;
    modalDiscountTag.style.display = "inline";
  } else {
    modalOldPrice.style.display = "none";
    modalDiscountTag.style.display = "none";
  }

  // Кольорові плитки розмірів (як на референсі: вільно / на броні / передзамовлення / закінчився)
  modalSizesGrid.innerHTML = "";
  const modalIsPreorder = isPreorderProduct(prod);
  if (legendPreorderItem) {
    legendPreorderItem.style.display = modalIsPreorder ? "inline-flex" : "none";
  }

  let canReserveAny = false;
  if (prod.sizes && prod.sizes.length > 0) {
    const uniqSzPrices = new Set(
      prod.sizes.map((s) => Math.round(Number(s.price || mMinP))).filter((v) => v > 0)
    );
    const showPerSizePrice = uniqSzPrices.size >= 2;
    prod.sizes.forEach((s) => {
      const item = document.createElement("div");
      const stockQty = Number(s.stock || 0);
      const resQty = Number(s.reserved || 0);
      const preSt = typeof s.preorder_stock === "number" ? s.preorder_stock : -1;
      const preResQty = Number(s.preorder_reserved || 0);
      const isOut = stockQty <= 0;
      const isReservedOnly = isOut && resQty > 0;
      const isPreSize = isOut && !isReservedOnly && modalIsPreorder && preSt !== 0;
      const isPreReservedOnly = isOut && !isReservedOnly && modalIsPreorder && preSt === 0 && preResQty > 0;

      if (!isOut || isReservedOnly || isPreSize || isPreReservedOnly) {
        canReserveAny = true;
      }

      let tileClass = "out";
      let badgeClass = "zero";
      let badgeLabel = "закінчився";

      if (!isOut) {
        tileClass = "avail";
        badgeClass = "";
        badgeLabel = `${stockQty} шт. вільно`;
        if (modalIsPreorder && preSt > 0) {
          badgeLabel += ` • ✈️+${preSt}`;
        }
      } else if (isReservedOnly) {
        tileClass = "reserved";
        badgeClass = "reserved";
        badgeLabel = "на броні";
      } else if (isPreSize) {
        tileClass = "preorder";
        badgeClass = "preorder";
        badgeLabel = preSt > 0 ? `✈️ ${preSt} шт.` : "✈️ під замовл.";
      } else if (isPreReservedOnly) {
        tileClass = "reserved";
        badgeClass = "reserved";
        badgeLabel = "✈️ на броні";
      }

      const sp = Math.round(Number(s.price || mMinP));
      const colorPart = s.color ? ` (${escapeHtml(s.color)})` : "";
      const priceSubHtml = showPerSizePrice && sp > 0 ? `<span class="size-tile-sub">${sp} грн</span>` : "";

      item.className = `size-item-card ${tileClass}`;
      item.innerHTML = `
        <span class="size-tile-label">${escapeHtml(s.size)}${colorPart}</span>
        <span class="size-stock-badge ${badgeClass}">${escapeHtml(badgeLabel)}</span>
        ${priceSubHtml}
      `;
      modalSizesGrid.appendChild(item);
    });
  } else {
    modalSizesGrid.innerHTML = `<p style="font-size: 13px; color: var(--hint-color); grid-column: 1/-1;">Розміри уточнюйте в боті</p>`;
  }

  // Опис та стилізовані заміри
  const descOnlyText = buildDescriptionOnlyText(prod);
  if (descOnlyText) {
    modalDescription.textContent = descOnlyText;
    modalDescription.style.display = "block";
  } else {
    modalDescription.textContent = "";
    modalDescription.style.display = "none";
  }
  const hasMeasBox = renderModalMeasurements(prod);
  document.getElementById("modalDescSection").style.display =
    descOnlyText || hasMeasBox ? "block" : "none";

  // Кнопки дій внизу
  const isSoldModal = Boolean(prod.is_sold || onlySold);
  if (btnReserveInBot) {
    btnReserveInBot.style.display = (!isSoldModal && (canReserveAny || prod.has_active_reserve)) ? "flex" : "none";
  }
  if (btnOrderInBot) {
    const isPurePreorder = modalIsPreorder && (!prod.total_stock || prod.total_stock <= 0);
    btnOrderInBot.textContent = isSoldModal
      ? "⚙️ Керувати в боті"
      : (isPurePreorder ? "✈️ Передзамовити" : "🛒 Замовити в боті");
  }

  // Скидаємо скрол модалки нагору
  const scrollBody = productModal.querySelector(".modal-scroll-body");
  if (scrollBody) scrollBody.scrollTop = 0;

  productModal.classList.add("open");
  document.body.style.overflow = "hidden";

  if (tg?.BackButton) tg.BackButton.show();
  if (tg?.HapticFeedback) tg.HapticFeedback.impactOccurred("light");
}

function closeModal() {
  closeLightbox();
  productModal.classList.remove("open");
  document.body.style.overflow = "";
  currentModalProduct = null;
  if (tg?.BackButton) tg.BackButton.hide();
}

function openProductInBot(mode) {
  if (!currentModalProduct) return;
  const cleanArt = String(currentModalProduct.article || "").trim();
  const validArt = /^[A-Za-z0-9_-]{1,50}$/.test(cleanArt);

  let startParam;
  if (mode === "reserve") {
    startParam = validArt ? `res_${cleanArt}` : `resprod_${currentModalProduct.id}`;
  } else {
    startParam = validArt ? `art_${cleanArt}` : `prod_${currentModalProduct.id}`;
  }

  if (tg?.HapticFeedback) tg.HapticFeedback.impactOccurred("medium");

  const targetBot = botUsername || "Clothesshopua_bot";
  const botLink = `https://t.me/${targetBot}?start=${startParam}`;

  if (isInTelegram && typeof tg?.openTelegramLink === "function") {
    tg.openTelegramLink(botLink);
    setTimeout(() => {
      try { tg.close(); } catch (_) {}
    }, 150);
  } else {
    const win = window.open(botLink, "_blank", "noopener");
    if (!win) {
      window.location.href = botLink;
    }
  }
}

// Обробники модалки та галереї
modalCloseBtn.addEventListener("click", closeModal);
productModal.addEventListener("click", (e) => {
  if (e.target === productModal) closeModal();
});

if (modalImg) {
  modalImg.addEventListener("click", openLightbox);
}
if (downloadPhotoBtn) {
  downloadPhotoBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    downloadCurrentPhoto(downloadPhotoBtn);
  });
}
if (galleryPrevBtn) {
  galleryPrevBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    currentPhotoIndex--;
    updateGalleryView();
  });
}
if (galleryNextBtn) {
  galleryNextBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    currentPhotoIndex++;
    updateGalleryView();
  });
}

if (lightboxCloseBtn) lightboxCloseBtn.addEventListener("click", closeLightbox);
if (lightboxDownloadBtn) lightboxDownloadBtn.addEventListener("click", () => downloadCurrentPhoto(lightboxDownloadBtn));
if (lightboxPrevBtn) {
  lightboxPrevBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    currentPhotoIndex--;
    updateGalleryView();
  });
}
if (lightboxNextBtn) {
  lightboxNextBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    currentPhotoIndex++;
    updateGalleryView();
  });
}
if (photoLightbox) {
  photoLightbox.addEventListener("click", (e) => {
    if (e.target === photoLightbox || e.target === lightboxStage) closeLightbox();
  });
}

document.addEventListener("keydown", (e) => {
  if (photoLightbox && photoLightbox.classList.contains("open")) {
    if (e.key === "Escape") closeLightbox();
    else if (e.key === "ArrowLeft" && modalPhotos.length > 1) { currentPhotoIndex--; updateGalleryView(); }
    else if (e.key === "ArrowRight" && modalPhotos.length > 1) { currentPhotoIndex++; updateGalleryView(); }
  } else if (productModal.classList.contains("open")) {
    if (e.key === "Escape") closeModal();
    else if (e.key === "ArrowLeft" && modalPhotos.length > 1) { currentPhotoIndex--; updateGalleryView(); }
    else if (e.key === "ArrowRight" && modalPhotos.length > 1) { currentPhotoIndex++; updateGalleryView(); }
  }
});

// Копіювання артикулу
copyArtBtn.addEventListener("click", () => {
  if (!currentModalProduct || !currentModalProduct.article) return;
  copyTextToClipboard(currentModalProduct.article).then(() => {
    copyArtBtn.textContent = "✅ Скопійовано!";
    copyArtBtn.classList.add("copied");
    if (tg?.HapticFeedback) tg.HapticFeedback.notificationOccurred("success");
    setTimeout(() => {
      copyArtBtn.textContent = "📋 Артикул";
      copyArtBtn.classList.remove("copied");
    }, 1500);
  });
});

// Копіювання опису та замірів (без дроп-ціни!)
if (copyDescBtn) {
  copyDescBtn.addEventListener("click", () => {
    if (!currentModalProduct) return;
    const postText = buildCopyableClientPost(currentModalProduct);
    if (!postText) return;
    copyTextToClipboard(postText).then(() => {
      copyDescBtn.textContent = "✅ Скопійовано!";
      copyDescBtn.classList.add("copied");
      showToast("📋 Опис і заміри скопійовано (без дроп-ціни)");
      if (tg?.HapticFeedback) tg.HapticFeedback.notificationOccurred("success");
      setTimeout(() => {
        copyDescBtn.textContent = "📋 Копіювати опис";
        copyDescBtn.classList.remove("copied");
      }, 1700);
    });
  });
}

// Кнопки переходу в бот (Забронювати / Замовити)
if (btnReserveInBot) {
  btnReserveInBot.addEventListener("click", () => openProductInBot("reserve"));
}
btnOrderInBot.addEventListener("click", () => openProductInBot("order"));

// 10. Слухачі пошуку, фільтрів та сортування
searchInput.addEventListener("input", (e) => {
  searchQuery = e.target.value.trim();
  searchClearBtn.style.display = searchQuery ? "flex" : "none";
  applyFilters();
});

searchClearBtn.addEventListener("click", () => {
  searchInput.value = "";
  searchQuery = "";
  searchClearBtn.style.display = "none";
  applyFilters();
  searchInput.focus();
});

chipInStock.addEventListener("click", () => {
  exitSoldMode();
  onlyInStock = !onlyInStock;
  chipInStock.classList.toggle("active", onlyInStock);
  if (tg?.HapticFeedback) tg.HapticFeedback.selectionChanged();
  applyFilters();
});

chipDiscount.addEventListener("click", () => {
  exitSoldMode();
  onlyDiscount = !onlyDiscount;
  chipDiscount.classList.toggle("active", onlyDiscount);
  if (tg?.HapticFeedback) tg.HapticFeedback.selectionChanged();
  applyFilters();
});

chipNew.addEventListener("click", () => {
  exitSoldMode();
  onlyNew = !onlyNew;
  chipNew.classList.toggle("active", onlyNew);
  if (tg?.HapticFeedback) tg.HapticFeedback.selectionChanged();
  applyFilters();
});

if (chipPreorder) {
  chipPreorder.addEventListener("click", () => {
    exitSoldMode();
    onlyPreorder = !onlyPreorder;
    chipPreorder.classList.toggle("active", onlyPreorder);
    if (tg?.HapticFeedback) tg.HapticFeedback.selectionChanged();
    applyFilters();
  });
}

if (chipSold) {
  chipSold.addEventListener("click", async () => {
    if (!isAdminUser) return;
    if (onlySold) {
      exitSoldMode();
      if (tg?.HapticFeedback) tg.HapticFeedback.selectionChanged();
      applyFilters();
      return;
    }
    onlyInStock = false;
    onlyDiscount = false;
    onlyNew = false;
    onlyPreorder = false;
    chipInStock.classList.remove("active");
    chipDiscount.classList.remove("active");
    chipNew.classList.remove("active");
    if (chipPreorder) chipPreorder.classList.remove("active");

    onlySold = true;
    chipSold.classList.add("active");
    activeCategoryId = 0;
    selectedSize = "";
    sizeFilterSelect.value = "";
    if (tg?.HapticFeedback) tg.HapticFeedback.selectionChanged();

    await ensureSoldCatalogLoaded();
    renderCategories();
    populateSizesFilter();
    applyFilters();
  });
}

sizeFilterSelect.addEventListener("change", (e) => {
  selectedSize = e.target.value;
  if (tg?.HapticFeedback) tg.HapticFeedback.selectionChanged();
  applyFilters();
});

if (sortFilterSelect) {
  sortFilterSelect.addEventListener("change", (e) => {
    sortMode = e.target.value || "default";
    if (tg?.HapticFeedback) tg.HapticFeedback.selectionChanged();
    applyFilters();
  });
}

function syncOrderArrowButtons() {
  if (orderNormalBtn) orderNormalBtn.classList.toggle("active", !reverseOrder);
  if (orderReverseBtn) orderReverseBtn.classList.toggle("active", reverseOrder);
}

if (orderNormalBtn) {
  orderNormalBtn.addEventListener("click", () => {
    if (reverseOrder) {
      reverseOrder = false;
      syncOrderArrowButtons();
      if (tg?.HapticFeedback) tg.HapticFeedback.selectionChanged();
      applyFilters();
    }
  });
}

if (orderReverseBtn) {
  orderReverseBtn.addEventListener("click", () => {
    if (!reverseOrder) {
      reverseOrder = true;
      syncOrderArrowButtons();
      if (tg?.HapticFeedback) tg.HapticFeedback.selectionChanged();
      applyFilters();
    }
  });
}

resetFiltersBtn.addEventListener("click", () => {
  activeCategoryId = 0;
  searchQuery = "";
  onlyInStock = false;
  onlyDiscount = false;
  onlyNew = false;
  onlyPreorder = false;
  onlySold = false;
  selectedSize = "";
  sortMode = "default";
  reverseOrder = false;

  searchInput.value = "";
  searchClearBtn.style.display = "none";
  chipInStock.classList.remove("active");
  chipDiscount.classList.remove("active");
  chipNew.classList.remove("active");
  if (chipPreorder) chipPreorder.classList.remove("active");
  if (chipSold) chipSold.classList.remove("active");
  sizeFilterSelect.value = "";
  if (sortFilterSelect) sortFilterSelect.value = "default";
  syncOrderArrowButtons();

  renderCategories();
  populateSizesFilter();
  applyFilters();
});

// Запуск
document.addEventListener("DOMContentLoaded", () => {
  // Горизонтальна прокрутка категорій коліщатком миші на вузьких вікнах ПК (Telegram Desktop)
  const catWrapper = document.querySelector(".categories-wrapper");
  if (catWrapper) {
    catWrapper.addEventListener("wheel", (e) => {
      if (catWrapper.scrollWidth > catWrapper.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        catWrapper.scrollLeft += e.deltaY;
      }
    }, { passive: false });
  }
  setupWindowControls();
  initApp();
});
