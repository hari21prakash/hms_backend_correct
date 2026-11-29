import type { ReactNode } from 'react';
import { Box, Chip, Paper, Stack, Typography } from '@mui/material';

interface AuthShellProps {
  portalLabel: string;
  title: string;
  subtitle: string;
  icon: ReactNode;
  /** Colour of the header strip so the two portals are visually distinct. */
  accent: string;
  children: ReactNode;
}

/** Shared frame for the patient and staff login pages. */
export function AuthShell({ portalLabel, title, subtitle, icon, accent, children }: AuthShellProps) {
  return (
    <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', px: 2, py: 5, bgcolor: 'background.default' }}>
      <Paper variant="outlined" sx={{ width: '100%', maxWidth: 460, borderRadius: 1, overflow: 'hidden' }}>
        <Box sx={{ px: { xs: 3, sm: 4 }, py: 3, bgcolor: accent, color: '#fff' }}>
          <Stack direction="row" spacing={2} alignItems="center">
            <Box sx={{ width: 44, height: 44, display: 'grid', placeItems: 'center', bgcolor: 'rgba(255,255,255,0.18)', borderRadius: 1 }}>
              {icon}
            </Box>
            <Box>
              <Chip label={portalLabel} size="small" sx={{ mb: 0.5, bgcolor: 'rgba(255,255,255,0.22)', color: '#fff', fontWeight: 600 }} />
              <Typography variant="h5" component="h1">{title}</Typography>
            </Box>
          </Stack>
          <Typography sx={{ mt: 1.5, opacity: 0.9 }}>{subtitle}</Typography>
        </Box>
        <Box sx={{ p: { xs: 3, sm: 4 } }}>{children}</Box>
      </Paper>
    </Box>
  );
}
