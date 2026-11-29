/** The reset link carries its one-time token in the URL fragment (#t=...), which browsers never send to a server. */
export function readResetToken(hash: string): string | null {
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  const token = params.get('t')?.trim();
  return token ? token : null;
}

/** The same password rules as sign-up (12 to 72 bytes, and the two entries must match). Null when the password is acceptable. */
export function passwordProblem(password: string, confirmation: string): string | null {
  if (password.length < 12) return 'Use at least 12 characters.';
  if (new TextEncoder().encode(password).length > 72) return 'Password must be no more than 72 bytes (about 72 characters).';
  if (password !== confirmation) return 'The two passwords do not match.';
  return null;
}
