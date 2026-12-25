import 'dotenv/config';
import session from 'express-session';

export const SESSION_COOKIE_NAME = 'kasirku.sid';

const DEFAULT_MAX_AGE_HOURS = 8;
const MAX_ALLOWED_HOURS = 24 * 30;

function getSessionTtlHours() {
  const parsed = Number(process.env.SESSION_MAX_AGE_HOURS);
  if (Number.isFinite(parsed) && parsed > 0 && parsed <= MAX_ALLOWED_HOURS) {
    return parsed;
  }
  return DEFAULT_MAX_AGE_HOURS;
}

function isSecureCookie() {
  return (
    process.env.COOKIE_SECURE === 'true' ||
    process.env.NODE_ENV === 'production'
  );
}

export function getSessionSecret() {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new Error(
      'SESSION_SECRET wajib diisi di .env dengan string acak minimal 32 karakter. ' +
        'Buat dengan: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"'
    );
  }
  return secret;
}

export function getCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureCookie(),
    path: '/',
  };
}

export function getSessionOptions() {
  return {
    name: SESSION_COOKIE_NAME,
    secret: getSessionSecret(),
    resave: false,
    saveUninitialized: false,
    cookie: {
      ...getCookieOptions(),
      maxAge: getSessionTtlHours() * 60 * 60 * 1000,
    },
  };
}

export function createSessionMiddleware() {
  return session(getSessionOptions());
}
