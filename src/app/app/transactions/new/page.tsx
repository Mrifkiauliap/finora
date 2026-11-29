'use client';

import * as React from 'react';
import { TransactionForm } from '@/components/transactions/TransactionForm';
import { useAppContext } from '@/components/providers/AppProviders';
import { Card } from '@/components/ui/Card';

export default function NewTransactionPage() {
  const { bootstrapReady } = useAppContext();
  const [defaultAccountId, setDefaultAccountId] = React.useState<string | undefined>(
    undefined
  );

  React.useEffect(() => {
    const param = new URLSearchParams(window.location.search).get('accountId');
    if (param) {
      setDefaultAccountId(param);
    }
  }, []);

  if (!bootstrapReady) {
    return (
      <Card className="max-w-xl mx-auto h-96 animate-pulse bg-[var(--bg-surface)]" />
    );
  }

  return <TransactionForm mode="create" defaultAccountId={defaultAccountId} />;
}
