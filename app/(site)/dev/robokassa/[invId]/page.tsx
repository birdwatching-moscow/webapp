import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { env } from '@/lib/env';
import { DevRobokassaStub } from '@/components/checkout/DevRobokassaStub';

type DevRobokassaStubPageProps = {
  params: Promise<{ invId: string }>;
};

export const dynamic = 'force-dynamic';

/** Shown inside the checkout iframe in ROBOKASSA_MODE=stub, in place of the Robokassa payment form. */
export default async function DevRobokassaStubPage({ params }: DevRobokassaStubPageProps) {
  if (env.ROBOKASSA_MODE !== 'stub') {
    notFound();
  }

  const { invId } = await params;

  return (
    <Suspense>
      <DevRobokassaStub invId={invId} />
    </Suspense>
  );
}
