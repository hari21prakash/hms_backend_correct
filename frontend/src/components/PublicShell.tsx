import type { ReactNode } from 'react';
import { Alert, AppBar, Box, Container, Toolbar, Typography } from '@mui/material';
import { Siren } from 'lucide-react';
import { env } from '../constants/env';

/** A minimal page frame for the PUBLIC ambulance pages (no sign-in, no navigation into the hospital system). */
export function PublicShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
      <AppBar position="static" color="error" elevation={0}>
        <Toolbar sx={{ gap: 1.5 }}>
          <Siren size={22} />
          <Typography variant="h6" component="h1" sx={{ flexGrow: 1 }}>{title}</Typography>
          <Typography variant="body2" sx={{ display: { xs: 'none', sm: 'block' } }}>{env.appName}</Typography>
        </Toolbar>
      </AppBar>
      <Container maxWidth="md" sx={{ py: 3 }}>
        <Alert severity="warning" role="note" sx={{ mb: 2 }}>
          If someone&apos;s life is in danger, also call your local emergency number now (112 in India).
        </Alert>
        {children}
      </Container>
    </Box>
  );
}
