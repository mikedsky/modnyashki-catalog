// Telegram WebApp initialization
const tg = window.Telegram?.WebApp;
const isInTelegram = Boolean(tg && (tg.initData || (tg.platform && tg.platform !== "unknown")));
if (isInTelegram) {
  try {
    tg.ready();
    tg.expand();
  } catch (_) {}
  if (tg.BackButton) {
    tg.BackButton.onClick(() => {
      closeModal();
    });
  }
}

// Global State
let allProducts = [];
let allCategories = [];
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
let selectedSize = "";
let currentModalProduct = null;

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
const sizeFilterSelect = document.getElementById("sizeFilterSelect");
const openBrowserBtn = document.getElementById("openBrowserBtn");
const fullscreenBtn = document.getElementById("fullscreenBtn");

// Налаштування кнопок розвороту / відкриття у браузері (безпечно для всіх клієнтів)
function setupWindowControls() {
  if (!isInTelegram) return;

  if (openBrowserBtn) {
    const isDesktopClient = tg.platform === "tdesktop" || tg.platform === "macos" || tg.platform === "web" || tg.platform === "weba" || tg.platform === "webk";
    openBrowserBtn.textContent = isDesktopClient ? "🌐 У браузері" : "🌐";
    openBrowserBtn.style.display = "inline-flex";
    openBrowserBtn.addEventListener("click", () => {
      const currentUrl = window.location.href;
      try {
        if (typeof tg.openLink === "function") {
          tg.openLink(currentUrl);
          return;
        }
      } catch (_) {}
      window.open(currentUrl, "_blank");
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

// Modal Elements
const productModal = document.getElementById("productModal");
const modalCloseBtn = document.getElementById("modalCloseBtn");
const modalImg = document.getElementById("modalImg");
const modalBadges = document.getElementById("modalBadges");
const modalArticle = document.getElementById("modalArticle");
const copyArtBtn = document.getElementById("copyArtBtn");
const modalTitle = document.getElementById("modalTitle");
const modalPrice = document.getElementById("modalPrice");
const modalOldPrice = document.getElementById("modalOldPrice");
const modalDiscountTag = document.getElementById("modalDiscountTag");
const modalSizesGrid = document.getElementById("modalSizesGrid");
const modalDescription = document.getElementById("modalDescription");
const btnOrderInBot = document.getElementById("btnOrderInBot");

// 1. Ініціалізація та завантаження каталогу
async function initApp() {
  try {
    const res = await fetch("catalog.json?v=" + Date.now());
    if (!res.ok) throw new Error("Не вдалося завантажити catalog.json");
    const data = await res.json();

    allCategories = data.categories || [];
    allProducts = data.products || [];
    if (data.bot_username) {
      botUsername = data.bot_username;
    }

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
  allCategories.forEach((cat) => {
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

// 3. Заповнення випадаючого списку розмірів
function populateSizesFilter() {
  const sizesSet = new Set();
  allProducts.forEach((p) => {
    if (p.sizes && Array.isArray(p.sizes)) {
      p.sizes.forEach((s) => {
        if (s.size && s.stock > 0) {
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

// 4. Фільтрація товарів
function applyFilters() {
  filteredProducts = allProducts.filter((p) => {
    // Категорія
    if (activeCategoryId !== 0 && p.category_id !== activeCategoryId) {
      return false;
    }

    // Тільки в наявності
    if (onlyInStock && (!p.total_stock || p.total_stock <= 0)) {
      return false;
    }

    // Тільки зі знижкою
    if (onlyDiscount && (!p.manual_discount || p.manual_discount <= 0)) {
      return false;
    }

    // Тільки новинки
    if (onlyNew && !p.is_new) {
      return false;
    }

    // Тільки передзамовлення
    if (onlyPreorder && !isPreorderProduct(p)) {
      return false;
    }

    // Фільтр за конкретним розміром
    if (selectedSize) {
      const hasSize = (p.sizes || []).some(
        (s) => s.size && s.size.trim().toLowerCase() === selectedSize.toLowerCase() && s.stock > 0
      );
      if (!hasSize) return false;
    }

    // Пошуковий запит
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const inArt = (p.article || "").toLowerCase().includes(q);
      const inName = (p.name || "").toLowerCase().includes(q);
      const inDesc = (p.description || "").toLowerCase().includes(q);
      if (!inArt && !inName && !inDesc) return false;
    }

    return true;
  });

  // Коли увімкнено фільтр «Новинки» — показуємо спочатку найсвіжіші додані/оновлені у новинках!
  if (onlyNew) {
    filteredProducts.sort((a, b) => {
      const ta = String(a.new_added_at || "");
      const tb = String(b.new_added_at || "");
      if (tb !== ta) return tb.localeCompare(ta);
      return (b.id || 0) - (a.id || 0);
    });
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

    // Бейджі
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
    if (prod.total_stock <= 0 && !isPreorderProduct(prod)) {
      if (prod.has_active_reserve) {
        badgesHtml += `<span class="badge badge-reserve">⏳ У броні</span>`;
      } else {
        badgesHtml += `<span class="badge badge-out">Немає</span>`;
      }
    }

    // Ціна (підтримка діапазону цін, якщо розміри мають різну ціну)
    const minBaseP = Number(prod.price || 0);
    const maxBaseP = Number(prod.max_price && prod.max_price > minBaseP ? prod.max_price : minBaseP);
    const hasPriceRange = Math.round(maxBaseP) > Math.round(minBaseP);
    const discFrac = prod.manual_discount && prod.manual_discount > 0 ? Math.min(prod.manual_discount, 99) / 100 : 0;

    let priceLabel = hasPriceRange
      ? `${Math.round(minBaseP * (1 - discFrac))} – ${Math.round(maxBaseP * (1 - discFrac))} грн`
      : `${Math.round(minBaseP * (1 - discFrac))} грн`;

    let oldPriceHtml = "";
    if (discFrac > 0) {
      // Якщо в базі prod.price вже зі знижкою або базовий: відштовхуємося від поточної формули вітрини
      const oldMin = Math.round(minBaseP / (1 - discFrac));
      const oldMax = Math.round(maxBaseP / (1 - discFrac));
      const oldStr = hasPriceRange ? `${oldMin}–${oldMax} грн` : `${oldMin} грн`;
      priceLabel = hasPriceRange
        ? `${Math.round(minBaseP)} – ${Math.round(maxBaseP)} грн`
        : `${Math.round(minBaseP)} грн`;
      oldPriceHtml = `<span class="card-old-price">${oldStr}</span>`;
    } else {
      priceLabel = hasPriceRange
        ? `${Math.round(minBaseP)} – ${Math.round(maxBaseP)} грн`
        : `${Math.round(minBaseP)} грн`;
    }

    // Розміри
    let sizesHtml = "";
    if (prod.sizes && prod.sizes.length > 0) {
      const inStockSizes = prod.sizes.filter((s) => s.stock > 0);
      const displaySizes = inStockSizes.slice(0, 4);
      sizesHtml = displaySizes
        .map((s) => `<span class="size-pill in-stock">${escapeHtml(s.size)}</span>`)
        .join("");
      if (inStockSizes.length > 4) {
        sizesHtml += `<span class="size-pill">+${inStockSizes.length - 4}</span>`;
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

// 7. Відкриття та закриття модального вікна
function openModal(prod) {
  currentModalProduct = prod;

  modalImg.src = prod.photo || "placeholder.svg";
  modalArticle.textContent = `Арт: ${prod.article || "—"}`;
  modalTitle.textContent = prod.name || prod.article;

  // Ціни (включно з діапазоном для різноцінових ростовок)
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

  // Розміри
  modalSizesGrid.innerHTML = "";
  const modalIsPreorder = isPreorderProduct(prod);
  if (prod.sizes && prod.sizes.length > 0) {
    const uniqSzPrices = new Set(
      prod.sizes.map((s) => Math.round(Number(s.price || mMinP))).filter((v) => v > 0)
    );
    const showPerSizePrice = uniqSzPrices.size >= 2;
    prod.sizes.forEach((s) => {
      const item = document.createElement("div");
      const isOut = s.stock <= 0;
      const preSt = typeof s.preorder_stock === "number" ? s.preorder_stock : -1;
      const isPreSize = isOut && modalIsPreorder && preSt !== 0;
      const sp = Math.round(Number(s.price || mMinP));
      const spSuffix = showPerSizePrice && sp > 0 ? ` — <b>${sp} грн</b>` : "";
      item.className = `size-item-card ${isOut && !isPreSize ? "out" : ""}`;
      let badgeLabel = `${s.stock} шт.`;
      if (!isOut && modalIsPreorder && preSt > 0) {
        badgeLabel = `${s.stock} шт. • ✈️ +${preSt} у дорозі`;
      } else if (isPreSize) {
        badgeLabel = preSt > 0 ? `✈️ В дорозі: ${preSt} шт.` : "✈️ Під замовлення";
      } else if (isOut) {
        badgeLabel = preSt === 0 && modalIsPreorder ? "Ліміт вичерпано" : "Немає";
      }
      const safeSize = escapeHtml(s.size);
      const safeColor = s.color ? `(${escapeHtml(s.color)})` : "";
      item.innerHTML = `
        <span>р. ${safeSize} ${safeColor}${spSuffix}</span>
        <span class="size-stock-badge ${isOut && !isPreSize ? "zero" : ""}">${escapeHtml(badgeLabel)}</span>
      `;
      modalSizesGrid.appendChild(item);
    });
  } else {
    modalSizesGrid.innerHTML = `<p style="font-size: 13px; color: var(--hint-color);">Розміри уточнюйте в боті</p>`;
  }

  // Опис (плюс дата прибуття для передзамовлення, якщо задана)
  const etaPrefix = modalIsPreorder && prod.preorder_eta ? `✈️ Передзамовлення • Орієнтовне прибуття: ${prod.preorder_eta}\n\n` : (modalIsPreorder ? "✈️ Доступно за передзамовленням (відправка після прибуття партії).\n\n" : "");
  const fullModalDesc = etaPrefix + (prod.description || "");
  if (fullModalDesc.trim()) {
    modalDescription.textContent = fullModalDesc.trim();
    document.getElementById("modalDescSection").style.display = "block";
  } else {
    document.getElementById("modalDescSection").style.display = "none";
  }

  productModal.classList.add("open");
  document.body.style.overflow = "hidden";

  if (tg?.BackButton) tg.BackButton.show();
  if (tg?.HapticFeedback) tg.HapticFeedback.impactOccurred("light");
}

function closeModal() {
  productModal.classList.remove("open");
  document.body.style.overflow = "";
  currentModalProduct = null;
  if (tg?.BackButton) tg.BackButton.hide();
}

modalCloseBtn.addEventListener("click", closeModal);
productModal.addEventListener("click", (e) => {
  if (e.target === productModal) closeModal();
});

// Копіювання артикулу
copyArtBtn.addEventListener("click", () => {
  if (!currentModalProduct || !currentModalProduct.article) return;
  navigator.clipboard.writeText(currentModalProduct.article).then(() => {
    copyArtBtn.textContent = "✅ Скопійовано!";
    if (tg?.HapticFeedback) tg.HapticFeedback.notificationOccurred("success");
    setTimeout(() => {
      copyArtBtn.textContent = "📋 Копіювати";
    }, 1500);
  });
});

// Кнопка переходу в бот
btnOrderInBot.addEventListener("click", () => {
  if (!currentModalProduct) return;
  const cleanArt = String(currentModalProduct.article || "").trim();
  const startParam = /^[A-Za-z0-9_-]{1,50}$/.test(cleanArt)
    ? `art_${cleanArt}`
    : `prod_${currentModalProduct.id}`;

  if (tg?.HapticFeedback) tg.HapticFeedback.impactOccurred("medium");

  const targetBot = botUsername || "Clothesshopua_bot";
  const botLink = `https://t.me/${targetBot}?start=${startParam}`;

  // Якщо WebApp запущено всередині Telegram — переходимо в бота через SDK; у звичайному браузері — напряму за посиланням
  if (isInTelegram && typeof tg?.openTelegramLink === "function") {
    tg.openTelegramLink(botLink);
    setTimeout(() => {
      try {
        tg.close();
      } catch (_) {}
    }, 150);
  } else {
    window.open(botLink, "_blank") || (window.location.href = botLink);
  }
});

// 8. Слухачі пошуку та фільтрів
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
  onlyInStock = !onlyInStock;
  chipInStock.classList.toggle("active", onlyInStock);
  if (tg?.HapticFeedback) tg.HapticFeedback.selectionChanged();
  applyFilters();
});

chipDiscount.addEventListener("click", () => {
  onlyDiscount = !onlyDiscount;
  chipDiscount.classList.toggle("active", onlyDiscount);
  if (tg?.HapticFeedback) tg.HapticFeedback.selectionChanged();
  applyFilters();
});

chipNew.addEventListener("click", () => {
  onlyNew = !onlyNew;
  chipNew.classList.toggle("active", onlyNew);
  if (tg?.HapticFeedback) tg.HapticFeedback.selectionChanged();
  applyFilters();
});

if (chipPreorder) {
  chipPreorder.addEventListener("click", () => {
    onlyPreorder = !onlyPreorder;
    chipPreorder.classList.toggle("active", onlyPreorder);
    if (tg?.HapticFeedback) tg.HapticFeedback.selectionChanged();
    applyFilters();
  });
}

sizeFilterSelect.addEventListener("change", (e) => {
  selectedSize = e.target.value;
  if (tg?.HapticFeedback) tg.HapticFeedback.selectionChanged();
  applyFilters();
});

resetFiltersBtn.addEventListener("click", () => {
  activeCategoryId = 0;
  searchQuery = "";
  onlyInStock = false;
  onlyDiscount = false;
  onlyNew = false;
  onlyPreorder = false;
  selectedSize = "";

  searchInput.value = "";
  searchClearBtn.style.display = "none";
  chipInStock.classList.remove("active");
  chipDiscount.classList.remove("active");
  chipNew.classList.remove("active");
  if (chipPreorder) chipPreorder.classList.remove("active");
  sizeFilterSelect.value = "";

  renderCategories();
  applyFilters();
});

// Запуск
document.addEventListener("DOMContentLoaded", () => {
  setupWindowControls();
  initApp();
});
