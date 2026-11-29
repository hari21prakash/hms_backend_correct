import { describe, expect, it } from 'vitest';
import { passwordProblem, readResetToken } from '../utils/passwordReset';

describe('readResetToken', () => {
  it('reads the token from the URL fragment of the e-mailed link', () => {
    expect(readResetToken('#t=abc123_-XYZ')).toBe('abc123_-XYZ');
    expect(readResetToken('t=abc')).toBe('abc');                       // without the leading #
    expect(readResetToken('#t=%20spaced%20')).toBe('spaced');
  });

  it('is null when there is no usable token (an incomplete or copied-wrongly link)', () => {
    expect(readResetToken('')).toBeNull();
    expect(readResetToken('#')).toBeNull();
    expect(readResetToken('#t=')).toBeNull();
    expect(readResetToken('#t=   ')).toBeNull();
    expect(readResetToken('#token=abc')).toBeNull();                   // only "t" counts
  });

  it('ignores other fragment parameters', () => {
    expect(readResetToken('#x=1&t=tok&y=2')).toBe('tok');
  });
});

describe('passwordProblem: the same rules as sign-up', () => {
  const good = 'a-Long-Enough-Password';

  it('accepts a password of 12 to 72 bytes that matches its confirmation', () => {
    expect(passwordProblem(good, good)).toBeNull();
    expect(passwordProblem('x'.repeat(12), 'x'.repeat(12))).toBeNull();
    expect(passwordProblem('x'.repeat(72), 'x'.repeat(72))).toBeNull();
  });

  it('refuses a short password, naming the rule', () => {
    expect(passwordProblem('x'.repeat(11), 'x'.repeat(11))).toMatch(/at least 12/);
    expect(passwordProblem('', '')).toMatch(/at least 12/);
  });

  it('counts bytes, not characters, against the 72-byte limit', () => {
    expect(passwordProblem('x'.repeat(73), 'x'.repeat(73))).toMatch(/72 bytes/);
    const accented = 'é'.repeat(37);                                    // 37 characters but 74 bytes
    expect(accented.length).toBeLessThan(72);
    expect(passwordProblem(accented, accented)).toMatch(/72 bytes/);
  });

  it('refuses a confirmation that differs', () => {
    expect(passwordProblem(good, `${good}!`)).toMatch(/do not match/);
  });
});
