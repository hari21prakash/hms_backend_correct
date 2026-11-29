import { Box, Typography } from '@mui/material';
import { Check, Circle, CircleDot } from 'lucide-react';
import type { TimelineStep } from '../utils/tripTimeline';

const clock = (iso: string) => {
  const time = new Date(iso);
  return Number.isNaN(time.getTime()) ? '' : time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

/** Read-only trip progress: what has happened, what is next, and whether GPS or a person recorded each step. */
export function TripProgress({ steps, dense = false }: { steps: TimelineStep[]; dense?: boolean }) {
  return (
    <Box component="ol" aria-label="Trip progress" sx={{ listStyle: 'none', m: 0, p: 0 }}>
      {steps.map((step) => {
        const detail = [step.via, step.at ? clock(step.at) : ''].filter(Boolean).join(' - ');
        return (
          <Box
            component="li" key={step.key} data-testid={`trip-step-${step.key}`} data-state={step.state} aria-current={step.state === 'current' ? 'step' : undefined}
            sx={{ display: 'flex', alignItems: 'center', gap: 1.25, py: dense ? 0.4 : 0.75, opacity: step.state === 'todo' ? 0.55 : 1 }}
          >
            {step.state === 'done' ? <Check size={18} color="#2e7d32" aria-hidden /> : step.state === 'current' ? <CircleDot size={18} color="#1565c0" aria-hidden /> : <Circle size={18} aria-hidden />}
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" fontWeight={step.state === 'current' ? 700 : 400}>{step.label}</Typography>
              {detail && <Typography variant="caption" color="text.secondary" data-testid={`trip-step-${step.key}-via`}>{detail}</Typography>}
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}
