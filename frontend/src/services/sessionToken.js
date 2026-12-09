const key = "token";

export function readSessionToken() {
  return window.sessionStorage.getItem(key);
}

export function restoreSessionToken() {
  const current = readSessionToken();
  const legacy = window.localStorage.getItem(key);
  if (legacy) {
    if (!current) window.sessionStorage.setItem(key, legacy);
    window.localStorage.removeItem(key);
  }
  return current || legacy;
}

export function writeSessionToken(token) {
  if (token) window.sessionStorage.setItem(key, token);
  else window.sessionStorage.removeItem(key);
}
