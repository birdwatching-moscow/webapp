'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { CheckoutReturnStatus } from '@/components/checkout/CheckoutReturnStatus';

function CheckoutReturnContent() {
  const searchParams = useSearchParams();
  // Robokassa's SuccessURL/FailURL carry the order as Shp_orderId (they are configured in its cabinet).
  const orderId = searchParams.get('orderId') ?? searchParams.get('Shp_orderId');

  return <CheckoutReturnStatus orderId={orderId} />;
}

export default function CheckoutReturnPage() {
  return (
    <Suspense>
      <CheckoutReturnContent />
    </Suspense>
  );
}
