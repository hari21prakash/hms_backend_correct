import { Box, Chip, Stack, Step, StepLabel, Stepper, Typography } from '@mui/material';
import { REQUEST_FLOW, REQUEST_STATUS_LABELS, type AmbulanceRequestStatus } from '../types/ambulance';

interface Props {
  status: AmbulanceRequestStatus;
  events: { status: AmbulanceRequestStatus; at: string }[];
}

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** The journey of a request. Cancelled / Rejected end the journey with a clear marker instead of a green tick. */
export function RequestStatusTimeline({ status, events }: Props) {
  const closedEarly = status === 'Cancelled' || status === 'Rejected';
  const reachedIndex = REQUEST_FLOW.indexOf(status);
  const lastReached = closedEarly
    ? Math.max(...events.map((event) => REQUEST_FLOW.indexOf(event.status)), 0)
    : reachedIndex;
  const timeOf = (step: AmbulanceRequestStatus) => {
    const event = [...events].reverse().find((item) => item.status === step);
    return event ? timeFormat.format(new Date(event.at)) : null;
  };

  return (
    <Box>
      <Stepper activeStep={closedEarly ? -1 : reachedIndex} orientation="vertical" aria-label="Request progress">
        {REQUEST_FLOW.map((step, index) => (
          <Step key={step} completed={index <= lastReached && !(closedEarly && index === lastReached + 1)}>
            <StepLabel>
              <Stack direction="row" spacing={1} alignItems="baseline">
                <Typography variant="body2" fontWeight={step === status ? 700 : 400}>{REQUEST_STATUS_LABELS[step]}</Typography>
                {timeOf(step) && <Typography variant="caption" color="text.secondary">{timeOf(step)}</Typography>}
              </Stack>
            </StepLabel>
          </Step>
        ))}
      </Stepper>
      {closedEarly && (
        <Chip sx={{ mt: 1.5 }} color={status === 'Cancelled' ? 'warning' : 'error'} label={REQUEST_STATUS_LABELS[status]} />
      )}
    </Box>
  );
}
