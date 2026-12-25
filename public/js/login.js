import { ApiError, apiFetch } from './api.js';

const form = document.querySelector('#form-login');
const usernameInput = document.querySelector('#username');
const passwordInput = document.querySelector('#password');
const submitButton = document.querySelector('#tombol-masuk');
const errorBox = document.querySelector('#galat-login');
const infoBox = document.querySelector('#pesan-info');
const toggleButton = document.querySelector('#toggle-password');

const params = new URLSearchParams(window.location.search);
if (params.get('perlu') === 'masuk') {
  infoBox.textContent =
    'Silakan masuk terlebih dahulu untuk membuka halaman tersebut.';
  infoBox.hidden = false;
}

function setLoading(loading) {
  submitButton.disabled = loading;
  submitButton.textContent = loading ? 'Memproses...' : 'Masuk';
  usernameInput.disabled = loading;
  passwordInput.disabled = loading;
  toggleButton.disabled = loading;
  form.setAttribute('aria-busy', String(loading));
}

function tandaiGalat(invalid) {
  for (const input of [usernameInput, passwordInput]) {
    const field = input.closest('.form-field');
    field?.classList.toggle('is-invalid', invalid);
    if (invalid) {
      input.setAttribute('aria-invalid', 'true');
    } else {
      input.removeAttribute('aria-invalid');
    }
  }
}

function showError(message) {
  errorBox.textContent = message;
  errorBox.hidden = false;
  tandaiGalat(true);
}

function clearError() {
  errorBox.textContent = '';
  errorBox.hidden = true;
  tandaiGalat(false);
}

toggleButton.addEventListener('click', () => {
  const show = passwordInput.type === 'password';
  passwordInput.type = show ? 'text' : 'password';
  toggleButton.textContent = show ? 'Sembunyikan' : 'Tampilkan';
  toggleButton.setAttribute(
    'aria-label',
    show ? 'Sembunyikan password' : 'Tampilkan password'
  );
  toggleButton.setAttribute('aria-pressed', String(show));
});

for (const input of [usernameInput, passwordInput]) {
  input.addEventListener('input', () => {
    if (!errorBox.hidden) clearError();
  });
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (submitButton.disabled) return;

  clearError();
  const username = usernameInput.value.trim();
  const password = passwordInput.value;

  if (!username || !password) {
    showError('Username dan password wajib diisi.');
    if (!username) {
      usernameInput.focus();
    } else {
      passwordInput.focus();
    }
    return;
  }

  setLoading(true);

  try {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });

    const tujuan =
      data.user.role === 'admin'
        ? '/pages/dashboard.html'
        : '/pages/kasir.html';
    window.location.replace(tujuan);
  } catch (error) {
    setLoading(false);
    showError(
      error instanceof ApiError
        ? error.message
        : 'Terjadi kesalahan. Silakan coba lagi.'
    );
    passwordInput.focus();
    passwordInput.select();
  }
});
