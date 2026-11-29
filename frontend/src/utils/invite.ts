/**
 * Accepts either a raw invite token or a full invite URL
 * (e.g. "https://host/join/<token>") and returns the token part.
 */
export function extractInviteToken(input: string): string {
  const trimmed = input.trim().replace(/\/+$/, '');
  const lastSlash = trimmed.lastIndexOf('/');
  if (lastSlash !== -1) return trimmed.slice(lastSlash + 1);
  return trimmed;
}
