import { useState, type FormEvent } from 'react';
import {
  Alert, Box, Button, Card, CardContent, CircularProgress, Grid, MenuItem, Paper, Stack, TextField, Typography,
} from '@mui/material';
import { Copy, Navigation, Siren } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { LocationPicker, type PickedLocation } from '../components/LocationPicker';
import { PublicShell } from '../components/PublicShell';
import { ApiError } from '../services/apiClient';
import { ambulanceService } from '../services/ambulanceService';
import { EMERGENCY_TYPE_OPTIONS, type AmbulanceEmergencyType, type PublicBookingResult } from '../types/ambulance';

function describeError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 429) return 'Too many requests from this connection. Please wait a few minutes. If this is urgent, call your local emergency number.';
    if (error.isNetworkError) return 'No connection to the server. Check your internet and try again - or call your local emergency number.';
    return error.errors.length ? `${error.message} ${error.errors.join(' ')}` : error.message;
  }
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

/** Public emergency ambulance booking: no sign-in, no patient registration. */
export function PublicAmbulanceBookingPage() {
  const navigate = useNavigate();
  const [location, setLocation] = useState<PickedLocation | null>(null);
  const [address, setAddress] = useState('');
  const [emergencyType, setEmergencyType] = useState<AmbulanceEmergencyType>('Accident');
  const [injured, setInjured] = useState('1');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PublicBookingResult | null>(null);
  const [copied, setCopied] = useState(false);

  const injuredCount = Number(injured);
  const injuredValid = Number.isInteger(injuredCount) && injuredCount >= 1 && injuredCount <= 100;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;                       // prevents a double booking from a double tap
    if (!location) {
      setError('Choose the accident location first: use "Get my current location" or tap the map.');
      return;
    }
    if (!injuredValid) {
      setError('Enter the number of injured people (1 to 100).');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const booking = await ambulanceService.createBooking({
        latitude: location.latitude,
        longitude: location.longitude,
        // The address is a help for the driver; if it is left empty the pinned coordinates are used so nobody is slowed down.
        address: address.trim() || `Pinned on map: ${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`,
        emergencyType,
        injuredCount,
        requesterName: name.trim() || undefined,
        contactPhone: phone.trim() || undefined,
        description: description.trim() || undefined,
      });
      setResult(booking);
    } catch (requestError) {
      setError(describeError(requestError));
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    const link = `${window.location.origin}${result.trackingPath}`;
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(link);
        setCopied(true);
      } catch {
        setCopied(false);
      }
    };
    return (
      <PublicShell title="Ambulance requested">
        <Card variant="outlined">
          <CardContent>
            <Stack spacing={2}>
              <Alert severity="success">Your request has been sent to the hospital dispatch team.</Alert>
              <Box>
                <Typography variant="body2" color="text.secondary">Your request number</Typography>
                <Typography variant="h4" component="p" sx={{ fontWeight: 700 }} data-testid="request-number">{result.requestNumber}</Typography>
              </Box>
              <Alert severity="info">
                <strong>Save this tracking link.</strong> It is the only way to follow your ambulance - the request number alone cannot open it.
              </Alert>
              <TextField label="Tracking link" value={link} InputProps={{ readOnly: true }} fullWidth multiline minRows={2} />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                <Button variant="contained" color="error" startIcon={<Navigation size={18} />} onClick={() => navigate(result.trackingPath)}>
                  Track my ambulance
                </Button>
                <Button variant="outlined" startIcon={<Copy size={18} />} onClick={() => void copy()}>
                  {copied ? 'Link copied' : 'Copy link'}
                </Button>
              </Stack>
            </Stack>
          </CardContent>
        </Card>
      </PublicShell>
    );
  }

  return (
    <PublicShell title="Emergency ambulance request">
      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
        <Box component="form" onSubmit={submit} noValidate>
          <Stack spacing={2.5}>
            <Typography variant="h5" component="h2">Request an ambulance</Typography>
            <Typography variant="body2" color="text.secondary">
              You do not need to sign in. Tell us where the accident is and what happened - the hospital will send the nearest suitable ambulance.
            </Typography>

            <Typography variant="subtitle1" fontWeight={600}>1. Where is the accident?</Typography>
            <LocationPicker value={location} onChange={setLocation} disabled={submitting} />
            <TextField
              label="Accident address or landmark"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              helperText="Optional but helpful: street, landmark, highway number..."
              inputProps={{ maxLength: 500 }}
              fullWidth
            />

            <Typography variant="subtitle1" fontWeight={600}>2. What happened?</Typography>
            <Grid container spacing={2}>
              <Grid item xs={12} sm={8}>
                <TextField select fullWidth label="Emergency type" value={emergencyType} onChange={(e) => setEmergencyType(e.target.value as AmbulanceEmergencyType)}>
                  {EMERGENCY_TYPE_OPTIONS.map((option) => <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  fullWidth
                  label="Number of injured people"
                  type="number"
                  value={injured}
                  onChange={(e) => setInjured(e.target.value)}
                  error={!injuredValid}
                  helperText={injuredValid ? undefined : '1 to 100'}
                  inputProps={{ min: 1, max: 100 }}
                />
              </Grid>
            </Grid>
            <TextField
              label="Additional details"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              multiline
              minRows={2}
              helperText="Optional: is anyone unconscious, trapped, bleeding heavily...?"
              inputProps={{ maxLength: 1000 }}
              fullWidth
            />

            <Typography variant="subtitle1" fontWeight={600}>3. How can the team reach you? (optional)</Typography>
            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}>
                <TextField fullWidth label="Your name" value={name} onChange={(e) => setName(e.target.value)} inputProps={{ maxLength: 100 }} />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField fullWidth label="Contact number" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} inputProps={{ maxLength: 30 }} />
              </Grid>
            </Grid>

            {error && <Alert severity="error" role="alert">{error}</Alert>}

            <Button
              type="submit"
              variant="contained"
              color="error"
              size="large"
              disabled={submitting}
              startIcon={submitting ? <CircularProgress size={18} color="inherit" /> : <Siren size={20} />}
            >
              {submitting ? 'Sending request...' : 'Submit ambulance request'}
            </Button>
          </Stack>
        </Box>
      </Paper>
    </PublicShell>
  );
}
