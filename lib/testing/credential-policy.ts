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
