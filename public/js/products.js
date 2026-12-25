import { ApiError, apiFetch } from './api.js';
import { formatAngka, formatRupiah } from './format.js';

const MAX_MONEY = 999_999_999_999;
const MAX_STOCK = 1_000_000_000;
const ROLE_LABELS = { admin: 'Admin', cashier: 'Kasir' };

const pageStates = {
  loading: document.querySelector('[data-state="loading"]'),
  error: document.querySelector('[data-state="error"]'),
  content: document.querySelector('[data-state="content"]'),
};
const pageErrorMessage = document.querySelector('[data-error-message]');
const pageRetryButton = document.querySelector('[data-retry]');
const pageNotice = document.querySelector('#pesan-halaman');
const logoutButtons = document.querySelectorAll('[data-logout]');
const userNameElements = document.querySelectorAll('[data-user-name]');
const userRoleElements = document.querySelectorAll('[data-user-role]');

const searchInput = document.querySelector('[data-search]');
const filterCategory = document.querySelector('[data-filter-category]');
const filterStatus = document.querySelector('[data-filter-status]');
const productCount = document.querySelector('[data-product-count]');
const productsLoading = document.querySelector('[data-products-loading]');
const productsError = document.querySelector('[data-products-error]');
const productsErrorMessage = document.querySelector(
  '[data-products-error-message]'
);
const productsRetry = document.querySelector('[data-products-retry]');
const productsEmpty = document.querySelector('[data-products-empty]');
const emptyTitle = document.querySelector('[data-empty-title]');
const emptyMessage = document.querySelector('[data-empty-message]');
const clearFilterButton = document.querySelector('[data-clear-filter]');
const productsTable = document.querySelector('[data-products-table]');
const productsBody = document.querySelector('[data-products-body]');

const dialogProduct = document.querySelector('#dialog-produk');
const formProduct = document.querySelector('#form-produk');
const productDialogTitle = document.querySelector('#judul-dialog-produk');
const productError = document.querySelector('#galat-produk');
const productName = document.querySelector('#produk-nama');
const productBarcode = document.querySelector('#produk-barcode');
const productCategorySelect = document.querySelector('#produk-kategori');
const productUnit = document.querySelector('#produk-satuan');
const productCost = document.querySelector('#produk-harga-beli');
const productSell = document.querySelector('#produk-harga-jual');
const productStock = document.querySelector('#produk-stok');
const productMinStock = document.querySelector('#produk-stok-minimum');
const productActive = document.querySelector('#produk-aktif');
const productStockField = document.querySelector('[data-stock-field]');
const productStockNote = document.querySelector('[data-stock-note]');
const productStockCurrent = document.querySelector('[data-stock-current]');
const productSubmit = document.querySelector('[data-submit-product]');

const dialogStock = document.querySelector('#dialog-stok');
const formStock = document.querySelector('#form-stok');
const stockError = document.querySelector('#galat-stok');
const stockName = document.querySelector('[data-stock-name]');
const stockNow = document.querySelector('[data-stock-now]');
const stockUnit = document.querySelector('[data-stock-unit]');
const stockType = document.querySelector('[data-stock-type]');
const stockQty = document.querySelector('#stok-jumlah');
const stockNoteInput = document.querySelector('#stok-catatan');
const stockNoteRequired = document.querySelector('[data-stock-note-required]');
const stockQtyHint = document.querySelector('[data-stock-qty-hint]');
const stockNoteHint = document.querySelector('[data-stock-note-hint]');
const stockPreview = document.querySelector('[data-stock-preview]');
const stockSubmit = document.querySelector('[data-submit-stock]');

const dialogCategory = document.querySelector('#dialog-kategori');
const formCategory = document.querySelector('#form-kategori');
const categoryError = document.querySelector('#galat-kategori');
const categoryInfo = document.querySelector('#info-kategori');
const categoryNameInput = document.querySelector('#kategori-nama');
const categoryFormLabel = document.querySelector(
  '[data-kategori-form-label]'
);
const categorySubmit = document.querySelector('#tombol-kategori');
const cancelCategoryButton = document.querySelector(
  '[data-cancel-category]'
);
const categoriesLoading = document.querySelector('[data-categories-loading]');
const categoriesEmpty = document.querySelector('[data-categories-empty]');
const categoriesList = document.querySelector('[data-categories-list]');

const state = {
  user: null,
  products: [],
  categories: [],
  filters: { q: '', category_id: '', status: '' },
  editingProductId: null,
  stockProduct: null,
  editingCategoryId: null,
};

let productRequestSeq = 0;
let searchTimer = null;
let noticeTimer = null;
let queryPrefillApplied = false;

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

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
}

function handleAuthError(error) {
  if (error instanceof ApiError && error.status === 401) {
    window.location.replace('/?perlu=masuk');
    return true;
  }
  return false;
}

function showNotice(message, type = 'success') {
  pageNotice.textContent = message;
  pageNotice.className = `alert alert--${type}`;
  pageNotice.hidden = false;
  clearTimeout(noticeTimer);
  if (type === 'success') {
    noticeTimer = setTimeout(() => {
      pageNotice.hidden = true;
    }, 4500);
  }
}

function setSubmitBusy(button, busy, busyText) {
  if (busy) {
    if (!button.dataset.idleText) {
      button.dataset.idleText = button.textContent;
    }
    button.textContent = busyText;
    button.disabled = true;
  } else {
    if (button.dataset.idleText) {
      button.textContent = button.dataset.idleText;
      delete button.dataset.idleText;
    }
    button.disabled = false;
  }
}

function showFormError(box, message) {
  box.textContent = message;
  box.hidden = false;
}

function clearFormError(box) {
  box.textContent = '';
  box.hidden = true;
}

function clearFieldInvalid(form) {
  for (const wrapper of form.querySelectorAll('.form-field.is-invalid')) {
    wrapper.classList.remove('is-invalid');
  }
  for (const control of form.querySelectorAll('[aria-invalid]')) {
    control.removeAttribute('aria-invalid');
  }
}

function showFieldError(box, message, field) {
  showFormError(box, message);
  if (!field) return;
  field.closest('.form-field')?.classList.add('is-invalid');
  field.setAttribute('aria-invalid', 'true');
  field.focus();
  if (field.tagName === 'INPUT' && field.type !== 'checkbox') {
    field.select?.();
  }
}

function openDialog(dialog) {
  if (!dialog.open) dialog.showModal();
}

function hideCategoryInfo() {
  categoryInfo.hidden = true;
  categoryInfo.textContent = '';
}

function hasActiveFilters() {
  return Boolean(
    state.filters.q || state.filters.category_id || state.filters.status
  );
}

function showProductsState(name) {
  const elements = {
    loading: productsLoading,
    error: productsError,
    empty: productsEmpty,
    table: productsTable,
  };
  for (const [key, element] of Object.entries(elements)) {
    element.hidden = key !== name;
  }
}

function populateCategorySelects() {
  const currentFilter = state.filters.category_id;
  filterCategory.replaceChildren(new Option('Semua kategori', ''));
  for (const category of state.categories) {
    filterCategory.append(new Option(category.name, String(category.id)));
  }
  if (
    currentFilter &&
    state.categories.some((category) => String(category.id) === currentFilter)
  ) {
    filterCategory.value = currentFilter;
  } else {
    filterCategory.value = '';
    state.filters.category_id = '';
  }

  const selectedProductCategory = productCategorySelect.value;
  productCategorySelect.replaceChildren(new Option('Tanpa kategori', ''));
  for (const category of state.categories) {
    productCategorySelect.append(
      new Option(category.name, String(category.id))
    );
  }
  if (
    selectedProductCategory &&
    [...productCategorySelect.options].some(
      (option) => option.value === selectedProductCategory
    )
  ) {
    productCategorySelect.value = selectedProductCategory;
  } else {
    productCategorySelect.value = '';
  }
}

function buildProductRow(product) {
  const tr = document.createElement('tr');
  tr.dataset.id = String(product.id);

  const tdProduct = document.createElement('td');
  tdProduct.dataset.label = 'Produk';
  const productCell = createElement('div', 'product-cell');
  productCell.append(
    createElement('span', 'product-name', product.name),
    createElement(
      'span',
      'product-meta',
      `${product.barcode} · ${product.unit}`
    )
  );
  tdProduct.append(productCell);

  const tdCategory = document.createElement('td');
  tdCategory.dataset.label = 'Kategori';
  tdCategory.append(
    createElement(
      'span',
      'cell-text',
      product.category_name || 'Tanpa kategori'
    )
  );

  const tdCost = createElement('td', 'num');
  tdCost.dataset.label = 'Harga beli';
  tdCost.append(
    createElement('span', 'cell-text', formatRupiah(product.cost_price))
  );

  const tdSell = createElement('td', 'num');
  tdSell.dataset.label = 'Harga jual';
  tdSell.append(
    createElement('span', 'cell-text', formatRupiah(product.sell_price))
  );

  const tdStock = createElement('td', 'num');
  tdStock.dataset.label = 'Stok';
  const stockWrap = createElement('div', 'stock-cell__inner');
  const stockValue = createElement('span', 'stock-value');
  stockValue.append(
    createElement('strong', '', formatAngka(product.stock)),
    document.createTextNode(` ${product.unit}`)
  );
  stockWrap.append(stockValue);
  if (Number(product.stock) <= Number(product.min_stock)) {
    const warning = createElement('span', 'badge badge--warning', 'Menipis');
    warning.title = `Stok minimum ${formatAngka(product.min_stock)} ${product.unit}`;
    stockWrap.append(warning);
  }
  stockWrap.append(
    createElement(
      'span',
      'stock-min',
      `Min. ${formatAngka(product.min_stock)}`
    )
  );
  tdStock.append(stockWrap);

  const tdStatus = document.createElement('td');
  tdStatus.dataset.label = 'Status';
  tdStatus.append(
    createElement(
      'span',
      `badge ${product.is_active ? 'badge--success' : 'badge--muted'}`,
      product.is_active ? 'Aktif' : 'Nonaktif'
    )
  );

  const tdActions = document.createElement('td');
  tdActions.dataset.label = 'Aksi';
  const actions = createElement('div', 'table-actions');
  const editButton = createElement('button', 'btn btn--ghost btn--sm', 'Ubah');
  editButton.type = 'button';
  editButton.dataset.action = 'edit';
  editButton.dataset.id = String(product.id);
  editButton.setAttribute('aria-label', `Ubah produk ${product.name}`);

  const stockButton = createElement('button', 'btn btn--ghost btn--sm', 'Stok');
  stockButton.type = 'button';
  stockButton.dataset.action = 'stock';
  stockButton.dataset.id = String(product.id);
  stockButton.setAttribute('aria-label', `Sesuaikan stok ${product.name}`);

  actions.append(editButton, stockButton);
  tdActions.append(actions);

  tr.append(tdProduct, tdCategory, tdCost, tdSell, tdStock, tdStatus, tdActions);
  return tr;
}

function renderProducts() {
  if (state.products.length === 0) {
    const filtered = hasActiveFilters();
    emptyTitle.textContent = filtered
      ? 'Produk tidak ditemukan'
      : 'Belum ada produk';
    emptyMessage.textContent = filtered
      ? 'Coba ubah kata kunci atau filter pencarian.'
      : 'Tambahkan produk pertama Anda agar dapat dijual di kasir.';
    clearFilterButton.hidden = !filtered;
    productCount.textContent = '0 produk';
    showProductsState('empty');
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const product of state.products) {
    fragment.append(buildProductRow(product));
  }
  productsBody.replaceChildren(fragment);
  productCount.textContent = `${formatAngka(state.products.length)} produk`;
  showProductsState('table');
}

async function loadProducts() {
  const requestSeq = ++productRequestSeq;
  showProductsState('loading');
  productCount.textContent = '';

  const params = new URLSearchParams();
  if (state.filters.q) params.set('q', state.filters.q);
  if (state.filters.category_id) {
    params.set('category_id', state.filters.category_id);
  }
  if (state.filters.status) params.set('status', state.filters.status);
  const query = params.toString();

  try {
    const data = await apiFetch(`/api/products${query ? `?${query}` : ''}`);
    if (requestSeq !== productRequestSeq) return;
    state.products = data;
    renderProducts();
  } catch (error) {
    if (handleAuthError(error)) return;
    if (requestSeq !== productRequestSeq) return;
    productsErrorMessage.textContent =
      error instanceof ApiError
        ? error.message
        : 'Gagal memuat produk. Silakan coba lagi.';
    productCount.textContent = '';
    showProductsState('error');
  }
}

function parseSignedIntegerRaw(raw) {
  if (!/^-?\d+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : null;
}

function readIntegerField(input, label, max) {
  const raw = input.value.trim();
  if (!raw) {
    return { error: `${label} wajib diisi.`, field: input };
  }
  if (!/^\d+$/.test(raw)) {
    return {
      error: `${label} harus berupa bilangan bulat minimal 0.`,
      field: input,
    };
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 0 || value > max) {
    return {
      error: `${label} harus berupa bilangan bulat antara 0 dan ${formatAngka(max)}.`,
      field: input,
    };
  }
  return { value };
}

function buildProductPayload() {
  const name = productName.value.trim();
  if (!name) {
    return { error: 'Nama produk wajib diisi.', field: productName };
  }
  if (name.length > 150) {
    return {
      error: 'Nama produk maksimal 150 karakter.',
      field: productName,
    };
  }

  const barcode = productBarcode.value.trim();
  if (!barcode) {
    return { error: 'Barcode wajib diisi.', field: productBarcode };
  }
  if (barcode.length > 64) {
    return { error: 'Barcode maksimal 64 karakter.', field: productBarcode };
  }
  if (/[\u0000-\u001f\u007f]/.test(barcode)) {
    return {
      error: 'Barcode tidak boleh memuat karakter kontrol.',
      field: productBarcode,
    };
  }

  const unit = productUnit.value.trim();
  if (!unit) {
    return { error: 'Satuan wajib diisi.', field: productUnit };
  }
  if (unit.length > 20) {
    return { error: 'Satuan maksimal 20 karakter.', field: productUnit };
  }

  const costPrice = readIntegerField(productCost, 'Harga beli', MAX_MONEY);
  if (costPrice.error) return costPrice;

  const sellPrice = readIntegerField(productSell, 'Harga jual', MAX_MONEY);
  if (sellPrice.error) return sellPrice;

  let stock;
  if (!state.editingProductId) {
    stock = readIntegerField(productStock, 'Stok awal', MAX_STOCK);
    if (stock.error) return stock;
  }

  const minStock = readIntegerField(
    productMinStock,
    'Stok minimum',
    MAX_STOCK
  );
  if (minStock.error) return minStock;

  const categoryValue = productCategorySelect.value;
  const payload = {
    name,
    barcode,
    category_id: categoryValue ? Number(categoryValue) : null,
    unit,
    cost_price: costPrice.value,
    sell_price: sellPrice.value,
    min_stock: minStock.value,
    is_active: productActive.checked,
  };
  if (!state.editingProductId) {
    payload.stock = stock.value;
  }

  return { payload };
}

function openProductDialog(product = null) {
  state.editingProductId = product ? product.id : null;
  formProduct.reset();
  clearFormError(productError);
  clearFieldInvalid(formProduct);
  populateCategorySelects();

  const isEdit = Boolean(product);
  productDialogTitle.textContent = isEdit ? 'Ubah produk' : 'Tambah produk';
  productSubmit.textContent = isEdit ? 'Simpan perubahan' : 'Simpan produk';
  productStockField.hidden = isEdit;
  productStockNote.hidden = !isEdit;

  if (product) {
    productName.value = product.name;
    productBarcode.value = product.barcode;
    productUnit.value = product.unit;
    productCost.value = String(product.cost_price);
    productSell.value = String(product.sell_price);
    productMinStock.value = String(product.min_stock);
    productActive.checked = Boolean(product.is_active);
    productCategorySelect.value = product.category_id
      ? String(product.category_id)
      : '';
    productStockCurrent.textContent = `${formatAngka(product.stock)} ${product.unit}`;
  } else {
    productUnit.value = 'pcs';
    productCost.value = '0';
    productSell.value = '';
    productStock.value = '0';
    productMinStock.value = '5';
    productActive.checked = true;
    productCategorySelect.value = '';
  }

  openDialog(dialogProduct);
  productName.focus();
}

function openStockDialog(product) {
  state.stockProduct = product;
  formStock.reset();
  clearFormError(stockError);
  clearFieldInvalid(formStock);

  stockName.textContent = product.name;
  stockNow.textContent = formatAngka(product.stock);
  stockUnit.textContent = product.unit;
  stockType.value = 'in';
  stockQty.value = '';
  stockNoteInput.value = '';
  updateStockFormState();

  openDialog(dialogStock);
  stockQty.focus();
}

function updateStockFormState() {
  if (stockType.value === 'in') {
    stockQty.setAttribute('min', '1');
    stockQty.placeholder = 'Contoh: 10';
    stockQtyHint.textContent = 'Isi angka positif, misalnya 10.';
    stockNoteRequired.hidden = true;
    stockNoteHint.textContent = 'Contoh: restok dari pemasok.';
  } else {
    stockQty.removeAttribute('min');
    stockQty.placeholder = 'Contoh: -2 atau 3';
    stockQtyHint.textContent =
      'Gunakan angka negatif untuk mengurangi stok.';
    stockNoteRequired.hidden = false;
    stockNoteHint.textContent =
      'Wajib diisi. Contoh: barang rusak atau koreksi stok opname.';
  }
  updateStockPreview();
}

function updateStockPreview() {
  const product = state.stockProduct;
  stockPreview.classList.remove('stock-preview--danger');

  if (!product) {
    stockPreview.textContent = 'Stok setelah perubahan: —';
    return;
  }

  const raw = stockQty.value.trim();
  if (!raw) {
    stockPreview.textContent = 'Stok setelah perubahan: —';
    return;
  }

  const qty = parseSignedIntegerRaw(raw);
  if (qty === null) {
    stockPreview.textContent = 'Jumlah belum valid.';
    stockPreview.classList.add('stock-preview--danger');
    return;
  }

  if (stockType.value === 'in' && qty <= 0) {
    stockPreview.textContent = 'Jumlah stok masuk harus lebih dari 0.';
    stockPreview.classList.add('stock-preview--danger');
    return;
  }

  if (stockType.value === 'adjust' && qty === 0) {
    stockPreview.textContent = 'Jumlah penyesuaian tidak boleh 0.';
    stockPreview.classList.add('stock-preview--danger');
    return;
  }

  const nextStock = Number(product.stock) + qty;
  if (nextStock < 0) {
    stockPreview.textContent = `Stok tidak cukup. Sisa stok: ${formatAngka(product.stock)} ${product.unit}.`;
    stockPreview.classList.add('stock-preview--danger');
    return;
  }

  if (nextStock > MAX_STOCK) {
    stockPreview.textContent = `Stok melebihi batas maksimum ${formatAngka(MAX_STOCK)}.`;
    stockPreview.classList.add('stock-preview--danger');
    return;
  }

  stockPreview.textContent = `Stok setelah perubahan: ${formatAngka(nextStock)} ${product.unit}`;
}

function buildStockPayload() {
  const type = stockType.value;
  const rawQty = stockQty.value.trim();

  if (!rawQty) {
    return { error: 'Jumlah perubahan stok wajib diisi.', field: stockQty };
  }

  const qty = parseSignedIntegerRaw(rawQty);
  if (qty === null) {
    return {
      error: 'Jumlah harus berupa bilangan bulat.',
      field: stockQty,
    };
  }

  if (type === 'in' && qty <= 0) {
    return {
      error: 'Jumlah stok masuk harus berupa bilangan bulat lebih dari 0.',
      field: stockQty,
    };
  }

  if (type === 'adjust' && qty === 0) {
    return {
      error: 'Jumlah penyesuaian tidak boleh 0.',
      field: stockQty,
    };
  }

  if (Math.abs(qty) > MAX_STOCK) {
    return {
      error: `Jumlah perubahan stok maksimal ${formatAngka(MAX_STOCK)}.`,
      field: stockQty,
    };
  }

  const note = stockNoteInput.value.trim();
  if (note.length > 255) {
    return {
      error: 'Catatan stok maksimal 255 karakter.',
      field: stockNoteInput,
    };
  }

  if (type === 'adjust' && !note) {
    return {
      error: 'Catatan alasan penyesuaian stok wajib diisi.',
      field: stockNoteInput,
    };
  }

  return { payload: { type, qty, ...(note ? { note } : {}) } };
}

function resetCategoryForm({ clearMessages = true } = {}) {
  state.editingCategoryId = null;
  formCategory.reset();
  clearFieldInvalid(formCategory);
  delete categorySubmit.dataset.idleText;
  categoryFormLabel.textContent = 'Tambah kategori baru';
  categorySubmit.textContent = 'Tambah';
  cancelCategoryButton.hidden = true;
  if (clearMessages) {
    clearFormError(categoryError);
    hideCategoryInfo();
  }
}

function renderCategoriesList() {
  categoriesList.replaceChildren();

  if (state.categories.length === 0) {
    categoriesEmpty.hidden = false;
    categoriesList.hidden = true;
    return;
  }

  categoriesEmpty.hidden = true;
  categoriesList.hidden = false;
  const fragment = document.createDocumentFragment();

  for (const category of state.categories) {
    const li = createElement('li', 'category-row');
    const info = createElement('div', 'category-info');
    info.append(
      createElement('strong', 'category-name', category.name),
      createElement(
        'span',
        'category-count',
        `${formatAngka(category.product_count)} produk`
      )
    );

    const actions = createElement('div', 'category-actions');
    const editButton = createElement('button', 'btn btn--ghost btn--sm', 'Ubah');
    editButton.type = 'button';
    editButton.dataset.categoryAction = 'edit';
    editButton.dataset.id = String(category.id);
    editButton.setAttribute(
      'aria-label',
      `Ubah kategori ${category.name}`
    );

    const deleteButton = createElement(
      'button',
      'btn btn--danger btn--sm',
      'Hapus'
    );
    deleteButton.type = 'button';
    deleteButton.dataset.categoryAction = 'delete';
    deleteButton.dataset.id = String(category.id);
    deleteButton.setAttribute(
      'aria-label',
      `Hapus kategori ${category.name}`
    );

    actions.append(editButton, deleteButton);
    li.append(info, actions);
    fragment.append(li);
  }

  categoriesList.append(fragment);
}

async function loadCategoriesForDialog() {
  categoriesLoading.hidden = false;
  categoriesEmpty.hidden = true;
  categoriesList.hidden = true;

  try {
    state.categories = await apiFetch('/api/categories');
    populateCategorySelects();
    renderCategoriesList();
  } catch (error) {
    if (handleAuthError(error)) return;
    showFormError(
      categoryError,
      error instanceof ApiError
        ? error.message
        : 'Gagal memuat kategori. Silakan coba lagi.'
    );
  } finally {
    categoriesLoading.hidden = true;
  }
}

function openCategoryDialog() {
  resetCategoryForm({ clearMessages: true });
  openDialog(dialogCategory);
  loadCategoriesForDialog();
}

for (const dialog of [dialogProduct, dialogStock, dialogCategory]) {
  for (const button of dialog.querySelectorAll('[data-close-dialog]')) {
    button.addEventListener('click', () => {
      if (dialog.open) dialog.close();
    });
  }
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
}

dialogProduct.addEventListener('close', () => {
  state.editingProductId = null;
});

dialogStock.addEventListener('close', () => {
  state.stockProduct = null;
});

dialogCategory.addEventListener('close', () => {
  resetCategoryForm();
});

formProduct.addEventListener('input', (event) => {
  event.target.closest('.form-field')?.classList.remove('is-invalid');
  event.target.removeAttribute('aria-invalid');
  if (!productError.hidden) clearFormError(productError);
});

formProduct.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (productSubmit.disabled) return;

  clearFormError(productError);
  clearFieldInvalid(formProduct);

  const validation = buildProductPayload();
  if (validation.error) {
    showFieldError(productError, validation.error, validation.field);
    return;
  }

  const isEdit = Boolean(state.editingProductId);
  setSubmitBusy(productSubmit, true, 'Menyimpan...');

  try {
    if (isEdit) {
      await apiFetch(`/api/products/${state.editingProductId}`, {
        method: 'PUT',
        body: JSON.stringify(validation.payload),
      });
    } else {
      await apiFetch('/api/products', {
        method: 'POST',
        body: JSON.stringify(validation.payload),
      });
    }

    if (dialogProduct.open) dialogProduct.close();
    showNotice(
      isEdit
        ? 'Perubahan produk berhasil disimpan.'
        : 'Produk berhasil ditambahkan.'
    );
    await loadProducts();
  } catch (error) {
    if (handleAuthError(error)) return;
    showFormError(
      productError,
      error instanceof ApiError
        ? error.message
        : 'Gagal menyimpan produk. Silakan coba lagi.'
    );
    if (error instanceof ApiError && error.status === 409) {
      productBarcode
        .closest('.form-field')
        ?.classList.add('is-invalid');
      productBarcode.setAttribute('aria-invalid', 'true');
      productBarcode.focus();
      productBarcode.select();
    }
  } finally {
    setSubmitBusy(productSubmit, false, '');
  }
});

formStock.addEventListener('input', () => {
  clearFormError(stockError);
  clearFieldInvalid(formStock);
});

stockQty.addEventListener('input', updateStockPreview);
stockType.addEventListener('change', () => {
  clearFormError(stockError);
  clearFieldInvalid(formStock);
  updateStockFormState();
});

formStock.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (stockSubmit.disabled) return;

  clearFormError(stockError);
  clearFieldInvalid(formStock);

  const validation = buildStockPayload();
  if (validation.error) {
    showFieldError(stockError, validation.error, validation.field);
    return;
  }

  const product = state.stockProduct;
  if (!product) return;

  setSubmitBusy(stockSubmit, true, 'Menyimpan...');

  try {
    await apiFetch(`/api/products/${product.id}/stock`, {
      method: 'POST',
      body: JSON.stringify(validation.payload),
    });
    if (dialogStock.open) dialogStock.close();
    showNotice('Stok produk berhasil diperbarui.');
    await loadProducts();
  } catch (error) {
    if (handleAuthError(error)) return;
    showFormError(
      stockError,
      error instanceof ApiError
        ? error.message
        : 'Gagal memperbarui stok. Silakan coba lagi.'
    );
  } finally {
    setSubmitBusy(stockSubmit, false, '');
  }
});

formCategory.addEventListener('input', (event) => {
  event.target.closest('.form-field')?.classList.remove('is-invalid');
  event.target.removeAttribute('aria-invalid');
  if (!categoryError.hidden) clearFormError(categoryError);
  if (!categoryInfo.hidden) hideCategoryInfo();
});

formCategory.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (categorySubmit.disabled) return;

  clearFormError(categoryError);
  clearFieldInvalid(formCategory);
  hideCategoryInfo();

  const name = categoryNameInput.value.trim().replace(/\s+/g, ' ');
  if (!name) {
    showFieldError(
      categoryError,
      'Nama kategori wajib diisi.',
      categoryNameInput
    );
    return;
  }
  if (name.length > 100) {
    showFieldError(
      categoryError,
      'Nama kategori maksimal 100 karakter.',
      categoryNameInput
    );
    return;
  }

  const isEdit = Boolean(state.editingCategoryId);
  setSubmitBusy(categorySubmit, true, 'Menyimpan...');

  try {
    if (isEdit) {
      await apiFetch(`/api/categories/${state.editingCategoryId}`, {
        method: 'PUT',
        body: JSON.stringify({ name }),
      });
    } else {
      await apiFetch('/api/categories', {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
    }

    resetCategoryForm({ clearMessages: false });
    categoryInfo.textContent = isEdit
      ? `Kategori "${name}" berhasil diperbarui.`
      : `Kategori "${name}" berhasil ditambahkan.`;
    categoryInfo.hidden = false;
    await loadCategoriesForDialog();
    await loadProducts();
  } catch (error) {
    if (handleAuthError(error)) return;
    showFormError(
      categoryError,
      error instanceof ApiError
        ? error.message
        : 'Gagal menyimpan kategori. Silakan coba lagi.'
    );
  } finally {
    setSubmitBusy(categorySubmit, false, '');
  }
});

cancelCategoryButton.addEventListener('click', () => {
  resetCategoryForm({ clearMessages: true });
  categoryNameInput.focus();
});

categoriesList.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-category-action]');
  if (!button || button.disabled) return;

  const category = state.categories.find(
    (item) => item.id === Number(button.dataset.id)
  );
  if (!category) return;

  if (button.dataset.categoryAction === 'edit') {
    clearFormError(categoryError);
    hideCategoryInfo();
    state.editingCategoryId = category.id;
    categoryNameInput.value = category.name;
    categoryFormLabel.textContent = 'Ubah nama kategori';
    categorySubmit.textContent = 'Simpan perubahan';
    cancelCategoryButton.hidden = false;
    categoryNameInput.focus();
    categoryNameInput.select();
    return;
  }

  if (button.dataset.categoryAction === 'delete') {
    clearFormError(categoryError);
    hideCategoryInfo();

    if (category.product_count > 0) {
      showFormError(
        categoryError,
        `Kategori tidak dapat dihapus karena masih digunakan oleh ${formatAngka(category.product_count)} produk.`
      );
      return;
    }

    if (!window.confirm(`Hapus kategori "${category.name}"?`)) return;

    button.disabled = true;
    try {
      await apiFetch(`/api/categories/${category.id}`, {
        method: 'DELETE',
      });
      if (state.editingCategoryId === category.id) {
        resetCategoryForm({ clearMessages: false });
      }
      categoryInfo.textContent = 'Kategori berhasil dihapus.';
      categoryInfo.hidden = false;
      await loadCategoriesForDialog();
      await loadProducts();
    } catch (error) {
      button.disabled = false;
      if (handleAuthError(error)) return;
      showFormError(
        categoryError,
        error instanceof ApiError
          ? error.message
          : 'Gagal menghapus kategori. Silakan coba lagi.'
      );
    }
  }
});

searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.filters.q = searchInput.value.trim();
    loadProducts();
  }, 250);
});

searchInput.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  clearTimeout(searchTimer);
  state.filters.q = searchInput.value.trim();
  loadProducts();
});

filterCategory.addEventListener('change', () => {
  state.filters.category_id = filterCategory.value;
  loadProducts();
});

filterStatus.addEventListener('change', () => {
  state.filters.status = filterStatus.value;
  loadProducts();
});

clearFilterButton.addEventListener('click', () => {
  clearTimeout(searchTimer);
  state.filters = { q: '', category_id: '', status: '' };
  searchInput.value = '';
  filterCategory.value = '';
  filterStatus.value = '';
  loadProducts();
  searchInput.focus();
});

productsBody.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const product = state.products.find(
    (item) => item.id === Number(button.dataset.id)
  );
  if (!product) return;
  if (button.dataset.action === 'edit') {
    openProductDialog(product);
  } else if (button.dataset.action === 'stock') {
    openStockDialog(product);
  }
});

document
  .querySelector('[data-open-product]')
  .addEventListener('click', () => openProductDialog(null));
document
  .querySelector('[data-open-categories]')
  .addEventListener('click', openCategoryDialog);
productsRetry.addEventListener('click', loadProducts);
pageRetryButton.addEventListener('click', init);

for (const button of logoutButtons) {
  button.addEventListener('click', async () => {
    const originalText = button.textContent;
    for (const item of logoutButtons) item.disabled = true;
    button.textContent = 'Keluar...';

    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
      window.location.replace('/');
    } catch (error) {
      if (handleAuthError(error)) return;
      for (const item of logoutButtons) item.disabled = false;
      button.textContent = originalText;
      if (pageStates.content.hidden) {
        pageErrorMessage.textContent =
          error instanceof ApiError
            ? error.message
            : 'Gagal keluar. Silakan coba lagi.';
        showPageState('error');
      } else {
        showNotice(
          error instanceof ApiError
            ? error.message
            : 'Gagal keluar. Silakan coba lagi.',
          'error'
        );
      }
    }
  });
}

function applyQueryPrefill() {
  if (queryPrefillApplied) return;
  queryPrefillApplied = true;

  const params = new URLSearchParams(window.location.search);
  const barcode = (params.get('barcode') || '').trim();
  const keyword = (params.get('q') || '').trim();

  const barcodeValid =
    barcode.length > 0 &&
    barcode.length <= 64 &&
    !/[\u0000-\u001f\u007f]/.test(barcode);

  if (barcodeValid) {
    openProductDialog(null);
    productBarcode.value = barcode;
    productName.focus();
    return;
  }

  const query = keyword || barcode;
  if (!query) return;

  const trimmed = query.slice(0, 100);
  searchInput.value = trimmed;
  state.filters.q = trimmed;
  loadProducts();
}

async function init() {
  showPageState('loading');

  try {
    const me = await apiFetch('/api/auth/me');
    const user = me.user;

    if (user.role !== 'admin') {
      window.location.replace('/pages/kasir.html');
      return;
    }

    state.user = user;
    applyUser(user);

    const [categories, products] = await Promise.all([
      apiFetch('/api/categories'),
      apiFetch('/api/products'),
    ]);
    state.categories = categories;
    state.products = products;
    populateCategorySelects();
    showPageState('content');
    renderProducts();
    applyQueryPrefill();
  } catch (error) {
    if (handleAuthError(error)) return;
    pageErrorMessage.textContent =
      error instanceof ApiError
        ? error.message
        : 'Terjadi kesalahan saat memuat halaman produk.';
    showPageState('error');
  }
}

init();
