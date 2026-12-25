import { ApiError, apiFetch } from './api.js';
import { formatAngka, formatRupiah } from './format.js';
import {
  BarcodeScanner,
  BeepPlayer,
  MAX_BARCODE_LENGTH,
  barcodeCandidates,
  describeCameraError,
} from './scanner.js';

const ROLE_LABELS = { admin: 'Admin', cashier: 'Kasir' };
const SEARCH_DEBOUNCE_MS = 300;

const pageStates = {
  loading: document.querySelector('[data-state="loading"]'),
  error: document.querySelector('[data-state="error"]'),
  content: document.querySelector('[data-state="content"]'),
};
const pageErrorMessage = document.querySelector('[data-error-message]');
const pageRetryButton = document.querySelector('[data-retry]');
const pageNotice = document.querySelector('#pesan-halaman');
const userNameElements = document.querySelectorAll('[data-user-name]');
const userRoleElements = document.querySelectorAll('[data-user-role]');
const adminOnlyElements = document.querySelectorAll('[data-admin-only]');
const logoutButtons = document.querySelectorAll('[data-logout]');
const scanAnnouncer = document.querySelector('[data-scan-announcer]');

const scanStatus = document.querySelector('[data-scan-status]');
const startScanButton = document.querySelector('[data-start-scan]');
const stopScanButton = document.querySelector('[data-stop-scan]');
const scannerIdle = document.querySelector('[data-scanner-idle]');
const scanFrame = document.querySelector('[data-scanner-frame]');

const cameraErrorBox = document.querySelector('#galat-kamera');
const cameraErrorTitle = document.querySelector('[data-camera-error-title]');
const cameraErrorMessage = document.querySelector('[data-camera-error-message]');
const cameraErrorSteps = document.querySelector('[data-camera-error-steps]');
const focusManualButton = document.querySelector('[data-focus-manual]');

const manualForm = document.querySelector('[data-manual-form]');
const manualInput = document.querySelector('[data-manual-input]');
const manualSubmitButton = document.querySelector('[data-manual-submit]');
const searchStatus = document.querySelector('[data-search-status]');
const searchResultsList = document.querySelector('[data-search-results]');

const resultPanel = document.querySelector('.result-panel');
const resultEmpty = document.querySelector('[data-result-empty]');
const resultLoading = document.querySelector('[data-result-loading]');
const resultFound = document.querySelector('[data-result-found]');
const resultBadge = document.querySelector('[data-result-badge]');
const resultName = document.querySelector('[data-result-name]');
const resultBarcode = document.querySelector('[data-result-barcode]');
const resultPrice = document.querySelector('[data-result-price]');
const resultStock = document.querySelector('[data-result-stock]');
const resultCategory = document.querySelector('[data-result-category]');
const resultUnit = document.querySelector('[data-result-unit]');
const resultNotice = document.querySelector('[data-result-notice]');
const infoBox = document.querySelector('#info-hasil');
const infoTitle = document.querySelector('[data-notice-title]');
const infoMessage = document.querySelector('[data-notice-message]');
const errorBox = document.querySelector('#galat-hasil');
const errorTitle = document.querySelector('[data-error-title]');
const resultErrorMessage = document.querySelector(
  '[data-result-error-message]'
);
const resultActions = document.querySelector('[data-result-actions]');
const addProductLink = document.querySelector('[data-add-product-link]');
const editProductLink = document.querySelector('[data-edit-product-link]');
const retryLookupButton = document.querySelector('[data-retry-lookup]');

const state = {
  user: null,
  scanning: false,
  lookupSeq: 0,
  searchSeq: 0,
  searchTimer: null,
  searchResults: [],
  lastLookup: null,
};

let noticeTimer = null;

const beepPlayer = new BeepPlayer();
const scanner = new BarcodeScanner({
  elementId: 'pembaca-barcode',
  onScan: (code) => {
    lookupScannedCode(code);
  },
});

function showPageState(name) {
  for (const [key, element] of Object.entries(pageStates)) {
    if (element) element.hidden = key !== name;
  }
}

function applyUser(user) {
  for (const element of userNameElements) {
    element.textContent = user.name;
  }
  for (const element of userRoleElements) {
    element.textContent = ROLE_LABELS[user.role] || user.role;
  }
  for (const element of adminOnlyElements) {
    element.hidden = user.role !== 'admin';
  }
}

function handleAuthError(error) {
  if (error instanceof ApiError && error.status === 401) {
    window.location.replace('/?perlu=masuk');
    return true;
  }
  return false;
}

function errorMessage(error, fallback) {
  return error instanceof ApiError ? error.message : fallback;
}

function announce(message) {
  if (scanAnnouncer) scanAnnouncer.textContent = message;
}

function showNotice(message, tone = 'success') {
  if (!pageNotice) return;
  pageNotice.textContent = message;
  pageNotice.className = `alert alert--${tone}`;
  pageNotice.hidden = false;
  clearTimeout(noticeTimer);
  if (tone === 'success') {
    noticeTimer = setTimeout(() => {
      pageNotice.hidden = true;
    }, 4500);
  }
}

function setScanBadge(text, tone = 'muted') {
  scanStatus.textContent = text;
  scanStatus.className = `badge badge--${tone}`;
}

function updateScanButtons({ busy = false, busyLabel = '' } = {}) {
  if (busy) {
    startScanButton.disabled = true;
    stopScanButton.disabled = true;
    if (state.scanning) {
      stopScanButton.textContent = busyLabel || 'Menghentikan...';
    } else {
      startScanButton.textContent = busyLabel || 'Menyiapkan...';
    }
    return;
  }

  startScanButton.textContent = 'Mulai scan';
  stopScanButton.textContent = 'Hentikan kamera';
  startScanButton.disabled = false;
  stopScanButton.disabled = false;
  startScanButton.hidden = state.scanning;
  stopScanButton.hidden = !state.scanning;
}

function clearCameraError() {
  cameraErrorBox.hidden = true;
  cameraErrorTitle.textContent = '';
  cameraErrorMessage.textContent = '';
  cameraErrorSteps.replaceChildren();
}

function showCameraError(info) {
  cameraErrorTitle.textContent = info.title;
  cameraErrorMessage.textContent = info.message;
  const fragment = document.createDocumentFragment();
  for (const step of info.steps) {
    fragment.append(createElement('li', '', step));
  }
  cameraErrorSteps.replaceChildren(fragment);
  cameraErrorBox.hidden = false;
}

async function startCamera() {
  if (state.scanning) return;

  clearCameraError();
  beepPlayer.unlock();
  setScanBadge('Menyalakan kamera...', 'muted');
  updateScanButtons({ busy: true, busyLabel: 'Menyalakan...' });

  try {
    await scanner.start();
    state.scanning = true;
    scannerIdle.hidden = true;
    scanFrame.classList.add('is-active');
    updateScanButtons();
    setScanBadge('Kamera aktif', 'success');
    announce('Kamera aktif. Arahkan kamera ke barcode produk.');
  } catch (error) {
    state.scanning = false;
    scannerIdle.hidden = false;
    scanFrame.classList.remove('is-active');
    updateScanButtons();
    const info = describeCameraError(error);
    showCameraError(info);
    setScanBadge('Kamera tidak aktif', 'danger');
    announce(`${info.title}. ${info.message}`);
  }
}

async function stopCamera() {
  if (!state.scanning) return;

  updateScanButtons({ busy: true, busyLabel: 'Menghentikan...' });
  await scanner.stop();
  state.scanning = false;
  scannerIdle.hidden = false;
  scanFrame.classList.remove('is-active');
  updateScanButtons();
  setScanBadge('Kamera dihentikan', 'muted');
}

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function hideResultBlocks() {
  resultEmpty.hidden = true;
  resultLoading.hidden = true;
  resultFound.hidden = true;
  resultNotice.hidden = true;
  infoBox.hidden = true;
  errorBox.hidden = true;
  resultActions.hidden = true;
  addProductLink.hidden = true;
  editProductLink.hidden = true;
  retryLookupButton.hidden = true;
}

function syncResultActions() {
  resultActions.hidden =
    addProductLink.hidden && editProductLink.hidden && retryLookupButton.hidden;
}

function showResultEmpty() {
  hideResultBlocks();
  resultEmpty.hidden = false;
}

function showResultLoading() {
  hideResultBlocks();
  resultLoading.hidden = false;
}

function showFoundProduct(product) {
  hideResultBlocks();

  const lowStock =
    Number(product.stock) <= Number(product.min_stock)
      ? Number(product.stock) <= 0
        ? ' · stok habis'
        : ' · stok menipis'
      : '';

  resultBadge.textContent = 'Produk ditemukan';
  resultBadge.className = 'badge badge--success';
  resultName.textContent = product.name;
  resultBarcode.textContent = product.barcode;
  resultPrice.textContent = formatRupiah(product.sell_price);
  resultStock.textContent = `${formatAngka(product.stock)} ${product.unit}${lowStock}`;
  resultCategory.textContent = product.category_name || 'Tanpa kategori';
  resultUnit.textContent = product.unit;
  resultFound.hidden = false;

  beepPlayer.play();
  announce(
    `Produk ditemukan: ${product.name}. Harga ${formatRupiah(product.sell_price)}, stok ${formatAngka(product.stock)} ${product.unit}.`
  );
}

function showUnknownBarcode(code) {
  hideResultBlocks();

  const isAdmin = state.user?.role === 'admin';
  infoBox.className = 'alert alert--info';
  infoTitle.textContent = 'Barcode belum terdaftar';
  infoMessage.textContent = isAdmin
    ? `Belum ada produk dengan barcode ${code}. Tambahkan produk baru dengan barcode tersebut.`
    : `Belum ada produk dengan barcode ${code}. Hubungi admin untuk menambahkan produk ini.`;
  infoBox.hidden = false;

  if (isAdmin) {
    addProductLink.href = `/pages/products.html?barcode=${encodeURIComponent(code)}`;
    addProductLink.hidden = false;
  }

  syncResultActions();
  resultNotice.hidden = false;
  announce(`${infoTitle.textContent}. ${infoMessage.textContent}`);
}

function showInactiveProduct(product) {
  hideResultBlocks();

  const isAdmin = state.user?.role === 'admin';
  infoBox.className = 'alert alert--warning';
  infoTitle.textContent = 'Produk nonaktif';
  infoMessage.textContent = isAdmin
    ? `${product.name} (${product.barcode}) sedang nonaktif dan tidak dapat dijual. Aktifkan kembali produk ini di halaman Produk.`
    : `${product.name} sedang nonaktif dan tidak dapat dijual. Hubungi admin.`;
  infoBox.hidden = false;

  if (isAdmin) {
    editProductLink.href = `/pages/products.html?q=${encodeURIComponent(product.barcode)}`;
    editProductLink.hidden = false;
  }

  syncResultActions();
  resultNotice.hidden = false;
  announce(`${infoTitle.textContent}. ${infoMessage.textContent}`);
}

function showLookupError(message, { retry = false } = {}) {
  hideResultBlocks();

  errorTitle.textContent = 'Gagal mencari produk';
  resultErrorMessage.textContent = message;
  errorBox.hidden = false;

  if (retry && state.lastLookup) {
    retryLookupButton.hidden = false;
  }

  syncResultActions();
  resultNotice.hidden = false;
  announce(`Gagal mencari produk. ${message}`);
}

async function lookupByBarcode(rawCode) {
  const candidates = barcodeCandidates(rawCode);
  if (candidates.length === 0) {
    throw new ApiError(
      'Barcode tidak valid. Gunakan 1–64 karakter tanpa karakter kontrol.',
      400
    );
  }

  for (const candidate of candidates) {
    try {
      return await apiFetch(
        `/api/products/barcode/${encodeURIComponent(candidate)}`
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) continue;
      throw error;
    }
  }

  return null;
}

async function lookupScannedCode(code) {
  const seq = ++state.lookupSeq;
  state.lastLookup = { code, source: 'scan' };
  showResultLoading();

  try {
    const product = await lookupByBarcode(code);
    if (seq !== state.lookupSeq) return;

    if (!product) {
      showUnknownBarcode(code);
      return;
    }
    if (!product.is_active) {
      showInactiveProduct(product);
      return;
    }
    showFoundProduct(product);
  } catch (error) {
    if (handleAuthError(error)) return;
    if (seq !== state.lookupSeq) return;
    showLookupError(
      errorMessage(error, 'Gagal mencari produk. Silakan coba lagi.'),
      { retry: true }
    );
  }
}

function setSearchStatus(message, tone = 'normal') {
  searchStatus.textContent = message;
  searchStatus.dataset.tone = tone;
}

function clearSearchResults() {
  state.searchResults = [];
  searchResultsList.replaceChildren();
}

function buildSearchResult(product) {
  const li = createElement('li', 'search-result-item');
  const button = createElement('button', 'search-result');
  button.type = 'button';
  button.dataset.productId = String(product.id);
  button.setAttribute('aria-label', `Pilih produk ${product.name}`);

  const main = createElement('span', 'search-result__main');
  main.append(
    createElement('strong', 'search-result__name', product.name),
    createElement(
      'span',
      'search-result__meta',
      `${product.barcode} · ${product.category_name || 'Tanpa kategori'}`
    )
  );

  const side = createElement('span', 'search-result__side');
  side.append(
    createElement(
      'span',
      'search-result__price',
      formatRupiah(product.sell_price)
    ),
    createElement(
      'span',
      'search-result__stock',
      `Stok ${formatAngka(product.stock)} ${product.unit}`
    )
  );
  if (product.is_active === false) {
    side.append(createElement('span', 'badge badge--muted', 'Nonaktif'));
  }

  button.append(main, side);
  li.append(button);
  return li;
}

function renderSearchResults(products) {
  const fragment = document.createDocumentFragment();
  for (const product of products) {
    fragment.append(buildSearchResult(product));
  }
  searchResultsList.replaceChildren(fragment);
}

async function runSearch(query) {
  const seq = ++state.searchSeq;
  clearSearchResults();
  setSearchStatus('Mencari produk...', 'loading');

  try {
    const products = await apiFetch(
      `/api/products?q=${encodeURIComponent(query)}`
    );
    if (seq !== state.searchSeq) {
      return { stale: true, products: [] };
    }

    state.searchResults = products;
    renderSearchResults(products);
    setSearchStatus(
      products.length === 0
        ? 'Produk tidak ditemukan.'
        : `${formatAngka(products.length)} produk ditemukan.`,
      products.length === 0 ? 'empty' : 'normal'
    );
    return { stale: false, products };
  } catch (error) {
    if (handleAuthError(error)) {
      return { stale: true, products: [], auth: true };
    }
    if (seq !== state.searchSeq) {
      return { stale: true, products: [] };
    }
    setSearchStatus(
      errorMessage(error, 'Gagal mencari produk. Silakan coba lagi.'),
      'error'
    );
    return { stale: false, products: [], error: true };
  }
}

function clearManualInvalid() {
  manualInput.closest('.form-field')?.classList.remove('is-invalid');
  manualInput.removeAttribute('aria-invalid');
}

function scrollResultIntoView() {
  if (!resultPanel || !window.matchMedia('(max-width: 899px)').matches) {
    return;
  }
  const reduceMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)'
  ).matches;
  resultPanel.scrollIntoView({
    behavior: reduceMotion ? 'auto' : 'smooth',
    block: 'start',
  });
}

startScanButton.addEventListener('click', startCamera);
stopScanButton.addEventListener('click', stopCamera);

for (const button of logoutButtons) {
  button.addEventListener('click', async () => {
    const originalText = button.textContent;
    for (const item of logoutButtons) item.disabled = true;
    button.textContent = 'Keluar...';

    try {
      await stopCamera();
      await apiFetch('/api/auth/logout', { method: 'POST' });
      window.location.replace('/');
    } catch (error) {
      if (handleAuthError(error)) return;
      for (const item of logoutButtons) item.disabled = false;
      button.textContent = originalText;
      showNotice(
        errorMessage(error, 'Gagal keluar. Silakan coba lagi.'),
        'error'
      );
    }
  });
}

focusManualButton.addEventListener('click', () => {
  document.querySelector('#input-manual')?.scrollIntoView({
    behavior: 'smooth',
    block: 'center',
  });
  manualInput.focus();
});

manualForm.addEventListener('input', () => {
  clearManualInvalid();
  if (!cameraErrorBox.hidden) return;
});

manualForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (manualSubmitButton.disabled) return;

  clearTimeout(state.searchTimer);
  clearManualInvalid();
  const query = manualInput.value.trim();

  if (!query) {
    manualInput.closest('.form-field')?.classList.add('is-invalid');
    manualInput.setAttribute('aria-invalid', 'true');
    setSearchStatus('Masukkan nama produk atau barcode terlebih dahulu.', 'error');
    manualInput.focus();
    return;
  }

  if (query.length > 100) {
    manualInput.closest('.form-field')?.classList.add('is-invalid');
    manualInput.setAttribute('aria-invalid', 'true');
    setSearchStatus('Kata kunci maksimal 100 karakter.', 'error');
    manualInput.focus();
    return;
  }

  beepPlayer.unlock();
  manualSubmitButton.disabled = true;
  manualSubmitButton.textContent = 'Mencari...';

  try {
    state.searchSeq += 1;

    if (query.length <= MAX_BARCODE_LENGTH && !/\s/.test(query)) {
      const seq = ++state.lookupSeq;
      state.lastLookup = { code: query, source: 'manual' };
      clearSearchResults();
      setSearchStatus('Mencari produk...', 'loading');

      let product;
      try {
        product = await lookupByBarcode(query);
      } catch (error) {
        if (handleAuthError(error)) return;
        if (seq === state.lookupSeq) {
          showLookupError(
            errorMessage(error, 'Gagal mencari produk. Silakan coba lagi.'),
            { retry: true }
          );
          setSearchStatus('Gagal mencari produk.', 'error');
        }
        return;
      }

      if (seq !== state.lookupSeq) return;

      if (product) {
        setSearchStatus('');
        if (product.is_active) {
          showFoundProduct(product);
        } else {
          showInactiveProduct(product);
        }
        return;
      }
    }

    const result = await runSearch(query);
    if (result.stale || result.auth || result.error) return;

    if (
      result.products.length === 0 &&
      query.length >= 4 &&
      query.length <= MAX_BARCODE_LENGTH &&
      !/\s/.test(query) &&
      /\d/.test(query)
    ) {
      showUnknownBarcode(query);
    }
  } finally {
    manualSubmitButton.disabled = false;
    manualSubmitButton.textContent = 'Cari';
  }
});

manualInput.addEventListener('input', () => {
  clearTimeout(state.searchTimer);
  const query = manualInput.value.trim();

  if (!query) {
    state.searchSeq += 1;
    clearSearchResults();
    setSearchStatus('');
    return;
  }

  setSearchStatus('Menunggu ketikan selesai...', 'normal');
  state.searchTimer = setTimeout(() => {
    runSearch(query);
  }, SEARCH_DEBOUNCE_MS);
});

searchResultsList.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-product-id]');
  if (!button) return;

  const product = state.searchResults.find(
    (item) => item.id === Number(button.dataset.productId)
  );
  if (!product) return;

  beepPlayer.unlock();
  if (product.is_active === false) {
    showInactiveProduct(product);
  } else {
    showFoundProduct(product);
  }
  scrollResultIntoView();
});

retryLookupButton.addEventListener('click', () => {
  const last = state.lastLookup;
  if (!last) return;
  lookupScannedCode(last.code);
});

window.addEventListener('pagehide', () => {
  clearTimeout(state.searchTimer);
  scanner.stop();
});

if (pageRetryButton) {
  pageRetryButton.addEventListener('click', init);
}

async function init() {
  showPageState('loading');

  try {
    const me = await apiFetch('/api/auth/me');
    state.user = me.user;
    applyUser(me.user);
    showPageState('content');
  } catch (error) {
    if (handleAuthError(error)) return;
    pageErrorMessage.textContent = errorMessage(
      error,
      'Terjadi kesalahan saat memuat data pengguna.'
    );
    showPageState('error');
  }
}

init();
