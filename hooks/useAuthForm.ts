'use client';

import { useState } from 'react';
import { AUTH_ERRORS } from '@/lib/auth-errors';
import { reportClientError } from '@/lib/api/reportClientError';
import type { ClientErrorPage } from '@/lib/validation/clientError';

type UseAuthFormOptions = {
  /** When set, exceptions the form swallows are reported as browser errors for this page. */
  page?: ClientErrorPage;
};

export function useAuthForm({ page }: UseAuthFormOptions = {}) {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setError(null);
    setLoading(true);
    try {
      await action();
    } catch (err) {
      if (page) {
        reportClientError({
          page,
          source: 'login-flow',
          message: err instanceof Error ? err.message : String(err),
          stack: err instanceof Error ? err.stack : undefined,
        });
      }
      setError(AUTH_ERRORS.network);
    } finally {
      setLoading(false);
    }
  };

  return { error, setError, loading, run };
}
