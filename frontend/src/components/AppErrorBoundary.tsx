import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Box, Button, Typography } from '@mui/material';

interface Props {
  children: ReactNode;
  /** When this value changes (e.g. the route path) a previously caught error is cleared. */
  resetKey?: string;
  /** Render a compact in-page message instead of a full-screen one, so navigation stays usable. */
  inline?: boolean;
}

interface State {
  hasError: boolean;
  message: string;
}

/** Catches render-time errors so users never see a blank screen or a stack trace. */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): State {
    return { hasError: true, message: error instanceof Error ? error.message : '' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled UI error', error, info.componentStack);
  }

  componentDidUpdate(previous: Props) {
    if (this.state.hasError && previous.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, message: '' });
    }
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    const { inline } = this.props;

    return (
      <Box sx={{ minHeight: inline ? 320 : '100vh', display: 'grid', placeItems: 'center', p: 3, textAlign: 'center' }}>
        <Box>
          <Typography variant="h5" gutterBottom>
            Something went wrong
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 1 }}>
            {inline ? 'This page could not be displayed. You can try again or use the menu to open another page.' : 'An unexpected error occurred. Reloading the page usually fixes it.'}
          </Typography>
          {import.meta.env.DEV && this.state.message && (
            <Typography variant="caption" color="error" sx={{ display: 'block', mb: 2 }}>{this.state.message}</Typography>
          )}
          <Button variant="contained" onClick={() => (inline ? this.setState({ hasError: false, message: '' }) : window.location.reload())}>
            {inline ? 'Try again' : 'Reload page'}
          </Button>
        </Box>
      </Box>
    );
  }
}
