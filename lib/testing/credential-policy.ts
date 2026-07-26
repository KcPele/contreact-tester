const credentialHeaderNames = new Set([
  "authorization",
  "proxy-authorization",
  "x-api-key",
  "api-key",
  "x-auth-token",
  "x-access-token",
]);

const credentialQueryNames = new Set([
  "access_token",
  "refresh_token",
  "api_key",
  "apikey",
  "token",
  "key",
  "signature",
]);

export function isCredentialHeaderName(name: string): boolean {
  return credentialHeaderNames.has(name.toLowerCase());
}

export function isCredentialQueryName(name: string): boolean {
  return credentialQueryNames.has(name.toLowerCase());
}

export function isCredentialBodyKey(name: string): boolean {
  return /^(?:password|passwd|secret|token|access[_-]?token|refresh[_-]?token|api[_-]?key|private[_-]?key|client[_-]?secret|authorization|credential|session(?:id|token)?)$/i.test(name);
}

export function isCredentialCookieName(name: string): boolean {
  return /(?:^|[-_])(session|token|auth|key|signature|credential)(?:$|[-_])/i.test(name);
}
