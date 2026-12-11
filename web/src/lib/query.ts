import { QueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';

/**
 * Retry policy for every query and mutation.
 *
 * A 4xx is the server's final answer, so retrying it only multiplies the noise:
 * a missing route or a stale server build used to fire the same 404 three times
 * per mounted pane. Only network failures and 5xx are worth a second attempt.
 */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 1;
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 5_000, retry: shouldRetry, refetchOnWindowFocus: true },
    // Writes are not retried: a capture, a save or a patch that timed out has
    // probably already happened, and firing it again doubles the page.
    mutations: { retry: 0 },
  },
});
