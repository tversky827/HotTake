import { profileSchema, signUpSchema } from '@/features/auth/schemas';
import { toAppError } from '@/lib/errors';

describe('validation', () => {
  it('normalizes and validates usernames', () => {
    expect(profileSchema.parse({ username: ' Hot_Takes ', displayName: 'X' }).username).toBe('hot_takes');
    expect(profileSchema.safeParse({ username: 'no spaces', displayName: 'X' }).success).toBe(false);
    expect(profileSchema.safeParse({ username: 'ab', displayName: 'X' }).success).toBe(false);
  });
  it('enforces password strength', () => {
    expect(signUpSchema.safeParse({ email: 'a@b.co', password: 'short1' }).success).toBe(false);
    expect(signUpSchema.safeParse({ email: 'a@b.co', password: 'longenough' }).success).toBe(false);
    expect(signUpSchema.safeParse({ email: 'a@b.co', password: 'longenough1' }).success).toBe(true);
  });
});

describe('error mapping', () => {
  it('maps server hint codes to friendly copy', () => {
    expect(toAppError({ hint: 'self_rating', message: 'x' }).message).toBe("You can't rate your own take.");
    expect(toAppError({ message: 'TypeError: Network request failed' }).code).toBe('network');
    expect(toAppError(null).message).toBe('Something went wrong.');
  });
});
