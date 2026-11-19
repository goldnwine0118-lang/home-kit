/** crypto.randomUUID is undefined on plain-http LAN origins (insecure context), so fall back. */
export function uid(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c?.randomUUID) return c.randomUUID();
  return "i" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}
