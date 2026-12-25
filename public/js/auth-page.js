import { ApiError, apiFetch } from './api.js';

const page = document.body.dataset.page;
const states = {
  loading: document.querySelector('[data-state="loading"]'),
  error: document.querySelector('[data-state="error"]'),
  content: document.querySelector('[data-state="content"]'),
};
const errorMessage = document.querySelector('[data-error-message]');
const retryButton = document.querySelector('[data-retry]');
const logoutButtons = document.querySelectorAll('[data-logout]');
const userNameElements = document.querySelectorAll('[data-user-name]');
const userRoleElements = document.querySelectorAll('[data-user-role]');
const adminOnlyElements = document.querySelectorAll('[data-admin-only]');

const ROLE_LABELS = {
  admin: 'Admin',
  cashier: 'Kasir',
};

function showState(name) {
  for (const [key, element] of Object.entries(states)) {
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

async function loadPage() {
  showState('loading');

  try {
    const data = await apiFetch('/api/auth/me');
    const user = data.user;

    if (page === 'dashboard' && user.role !== 'admin') {
      window.location.replace('/pages/kasir.html');
      return;
    }

    applyUser(user);
    showState('content');
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      window.location.replace('/?perlu=masuk');
      return;
    }
    if (errorMessage) {
      errorMessage.textContent =
        error instanceof ApiError
          ? error.message
          : 'Terjadi kesalahan saat memuat data pengguna.';
    }
    showState('error');
  }
}

for (const button of logoutButtons) {
  button.addEventListener('click', async () => {
    const originalLabel = button.textContent;
    for (const item of logoutButtons) item.disabled = true;
    button.textContent = 'Keluar...';

    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
      window.location.replace('/');
    } catch (error) {
      for (const item of logoutButtons) item.disabled = false;
      button.textContent = originalLabel;
      if (errorMessage) {
        errorMessage.textContent =
          error instanceof ApiError
            ? error.message
            : 'Gagal keluar. Silakan coba lagi.';
      }
      showState('error');
    }
  });
}

if (retryButton) {
  retryButton.addEventListener('click', loadPage);
}

loadPage();
