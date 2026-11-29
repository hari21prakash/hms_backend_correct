import { BrowserRouter } from 'react-router-dom';
import { Box, Typography } from '@mui/material';
import { ToastProvider } from './contexts/ToastContext';
import { AuthProvider } from './contexts/AuthContext';
import { env } from './constants/env';
import { AppRoutes } from './routes/AppRoutes';

function MissingConfigScreen() {
  return (
    <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 3, textAlign: 'center' }}>
      <Box>
        <Typography variant="h5" gutterBottom>
          Frontend is not configured
        </Typography>
        <Typography color="text.secondary">
          <code>VITE_API_URL</code> is missing. Copy <code>.env.example</code> to <code>.env.local</code>, then
          restart the dev server.
        </Typography>
      </Box>
    </Box>
  );
}

export default function App() {
  if (!env.isApiUrlConfigured) return <MissingConfigScreen />;

  return (
    <ToastProvider>
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </BrowserRouter>
    </ToastProvider>
  );
}
