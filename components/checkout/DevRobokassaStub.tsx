'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/buttons/Button';
import { CHECKOUT_LABELS } from '@/lib/checkout-labels';
import { API_ROUTES } from '@/utils/routes';
import { HTTP_METHOD, JSON_HEADERS } from '@/lib/constants';
import styles from './DevRobokassaStub.module.css';

const L = CHECKOUT_LABELS.devStub;

type StubAction = 'pay' | 'cancel';

const ACTION_ROUTE: Record<StubAction, string> = {
  pay: API_ROUTES.dev.robokassaPay,
  cancel: API_ROUTES.dev.robokassaCancel,
};

type DevRobokassaStubProps = {
  invId: string;
};

export const DevRobokassaStub = ({ invId }: DevRobokassaStubProps) => {
  const searchParams = useSearchParams();
  const orderId = searchParams.get('orderId') ?? '';
  const amount = searchParams.get('amount') ?? '0.00';

  const [pending, setPending] = useState<StubAction | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function send(action: StubAction) {
    setPending(action);
    setMessage(null);
    try {
      const res = await fetch(ACTION_ROUTE[action], {
        method: HTTP_METHOD.POST,
        headers: JSON_HEADERS,
        body: JSON.stringify(action === 'pay' ? { invId, orderId, amount } : { invId, orderId }),
      });
      setMessage(res.ok ? L.result : L.error);
    } catch {
      setMessage(L.error);
    } finally {
      setPending(null);
    }
  }

  return (
    <main className={styles.wrapper}>
      <h1>{L.title}</h1>
      <p>{L.description}</p>
      <div className={styles.actions}>
        <Button onClick={() => send('pay')} loading={pending === 'pay'} disabled={pending !== null}>
          {L.pay}
        </Button>
        <Button
          variant="secondary"
          onClick={() => send('cancel')}
          loading={pending === 'cancel'}
          disabled={pending !== null}
        >
          {L.cancel}
        </Button>
      </div>
      {message && <p role="status">{message}</p>}
    </main>
  );
};
