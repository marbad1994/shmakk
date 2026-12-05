import { describe, expect, it } from 'vitest';
import { ApiError } from './api';
import { shouldRetry } from './query';

describe('shouldRetry', () => {
  it('never retries a 4xx: the server already decided', () => {
    for (const status of [400, 401, 403, 404, 409, 422]) {
      expect(shouldRetry(0, new ApiError(status, 'nope')), String(status)).toBe(false);
      expect(shouldRetry(3, new ApiError(status, 'nope')), String(status)).toBe(false);
    }
  });

  it('allows one retry for a 5xx or a network failure', () => {
    expect(shouldRetry(0, new ApiError(500, 'boom'))).toBe(true);
    expect(shouldRetry(1, new ApiError(502, 'bad gateway'))).toBe(false);
    expect(shouldRetry(0, new TypeError('Failed to fetch'))).toBe(true);
    expect(shouldRetry(1, new TypeError('Failed to fetch'))).toBe(false);
  });
});
