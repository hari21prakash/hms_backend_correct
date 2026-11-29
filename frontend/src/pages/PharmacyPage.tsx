import { useMemo, useState } from 'react';
import { Box, Paper, Tab, Tabs } from '@mui/material';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { DEFAULT_CURRENCY } from '../utils/formatters';
import { BatchesTab } from './pharmacy/BatchesTab';
import { DispensingTab } from './pharmacy/DispensingTab';
import { LedgerTab } from './pharmacy/LedgerTab';
import { MedicinesTab } from './pharmacy/MedicinesTab';
import { SuppliersTab } from './pharmacy/SuppliersTab';

type TabKey = 'medicines' | 'stock' | 'suppliers' | 'dispensing' | 'ledger';

export function PharmacyPage() {
  const { user } = useAuth();
  const permissions = user?.permissions ?? [];
  const canManage = permissions.includes('pharmacy.manage');
  const canDispense = permissions.includes('pharmacy.dispense') && permissions.includes('prescriptions.read');
  // Currency comes from hospital settings once the settings API exists (billing phase).
  const currency = DEFAULT_CURRENCY;

  const tabs = useMemo(() => {
    const list: { key: TabKey; label: string }[] = [
      { key: 'medicines', label: 'Medicines' },
      { key: 'stock', label: 'Stock & batches' },
      { key: 'suppliers', label: 'Suppliers' },
    ];
    if (canDispense) list.push({ key: 'dispensing', label: 'Dispensing' });
    list.push({ key: 'ledger', label: 'Stock ledger' });
    return list;
  }, [canDispense]);

  const [active, setActive] = useState<TabKey>('medicines');
  const current = tabs.some((tab) => tab.key === active) ? active : tabs[0].key;

  return (
    <Box>
      <PageHeader
        title="Pharmacy"
        subtitle="Manage medicines, receive and adjust stock, and dispense prescriptions."
      />
      <Paper variant="outlined" sx={{ mb: 2 }}>
        <Tabs value={current} onChange={(_event, value: TabKey) => setActive(value)} variant="scrollable" scrollButtons="auto">
          {tabs.map((tab) => <Tab key={tab.key} value={tab.key} label={tab.label} />)}
        </Tabs>
      </Paper>

      {current === 'medicines' && <MedicinesTab canManage={canManage} />}
      {current === 'stock' && <BatchesTab canManage={canManage} currency={currency} />}
      {current === 'suppliers' && <SuppliersTab canManage={canManage} />}
      {current === 'dispensing' && <DispensingTab canDispense={canDispense} currency={currency} />}
      {current === 'ledger' && <LedgerTab />}
    </Box>
  );
}
