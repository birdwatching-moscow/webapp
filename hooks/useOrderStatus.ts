'use client';

import { useCallback, useEffect, useState } from 'react';
import { ORDER_STATUS_POLL_INTERVAL_MS } from '@/lib/constants';
import { API_ROUTES } from '@/utils/routes';
import type { OrderStatus } from '@/generated/prisma/client';

export type { OrderStatus };

interface OrderStatusResponse {
  status: OrderStatus;
}

const TERMINAL_STATUSES: readonly OrderStatus[] = ['PAID', 'FAILED', 'EXPIRED'];

interface UseOrderStatusOptions {
  /**
   * Stop polling after this long without a terminal status and set `timedOut`.
   * With it, a failed request is retried at the next interval; without it, polling stops on the first failure.
   */
  maxPollMs?: number;
}

interface UseOrderStatusResult {
  status: OrderStatus | null;
  error: boolean;
  timedOut: boolean;
  /** Starts a new polling window after a timeout. */
  retry: () => void;
}

// Polls GET /api/orders/[id] until the order reaches a terminal status.
// Never infers success from the payment page or its redirect — only from this poll.
export function useOrderStatus(orderId: string | null, options: UseOrderStatusOptions = {}): UseOrderStatusResult {
  const { maxPollMs } = options;
  const [status, setStatus] = useState<OrderStatus | null>(null);
  const [error, setError] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // A different order (or none) starts from scratch: reset during render, not in an effect.
  const [prevOrderId, setPrevOrderId] = useState(orderId);
  if (orderId !== prevOrderId) {
    setPrevOrderId(orderId);
    setStatus(null);
    setError(false);
    setTimedOut(false);
  }

  useEffect(() => {
    if (!orderId) return;

    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout>;
    const deadline = maxPollMs === undefined ? undefined : Date.now() + maxPollMs;

    const scheduleNext = () => {
      if (deadline !== undefined && Date.now() + ORDER_STATUS_POLL_INTERVAL_MS > deadline) {
        setTimedOut(true);
        return;
      }
      timeoutId = setTimeout(poll, ORDER_STATUS_POLL_INTERVAL_MS);
    };

    async function poll() {
      try {
        const res = await fetch(API_ROUTES.orders(orderId!));
        if (!res.ok) throw new Error('order status request failed');

        const data = (await res.json()) as OrderStatusResponse;
        if (cancelled) return;

        setStatus(data.status);
        setError(false);

        if (!TERMINAL_STATUSES.includes(data.status)) scheduleNext();
      } catch {
        if (cancelled) return;
        setError(true);
        if (deadline !== undefined) scheduleNext();
      }
    }

    poll();

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
  }, [orderId, maxPollMs, attempt]);

  const retry = useCallback(() => {
    setTimedOut(false);
    setAttempt(n => n + 1);
  }, []);

  return { status, error, timedOut, retry };
}
