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
  const [autoOpenScanner, setAutoOpenScanner] = React.useState(false);

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const param = params.get('accountId');
    if (param) {
      setDefaultAccountId(param);
    }
    if (params.get('scan') === '1') {
      setAutoOpenScanner(true);
    }
  }, []);

  if (!bootstrapReady) {
    return (
      <Card className="max-w-xl mx-auto h-96 animate-pulse bg-[var(--bg-surface)]" />
    );
  }

  return (
    <TransactionForm
      mode="create"
      defaultAccountId={defaultAccountId}
      autoOpenScanner={autoOpenScanner}
    />
  );
}
