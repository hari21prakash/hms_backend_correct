import { Alert, AlertTitle, Box, Button } from '@mui/material';

interface ErrorStateProps {
  title?: string;
  message: string;
  details?: string[];
  onRetry?: () => void;
}

export function ErrorState({ title = 'Something went wrong', message, details, onRetry }: ErrorStateProps) {
  return (
    <Alert
      severity="error"
      action={
        onRetry ? (
          <Button color="inherit" size="small" onClick={onRetry}>
            Retry
          </Button>
        ) : undefined
      }
    >
      <AlertTitle>{title}</AlertTitle>
      {message}
      {details && details.length > 0 && (
        <Box component="ul" sx={{ m: 0, mt: 1, pl: 2 }}>
          {details.map((detail) => (
            <li key={detail}>{detail}</li>
          ))}
        </Box>
      )}
    </Alert>
  );
}
