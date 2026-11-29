import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Menu,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { BedDouble, DoorOpen, Plus } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../services/apiClient';
import { facilityService } from '../services/facilityService';
import { WARD_TYPES, type BedOverview, type BedStatus, type WardOverview, type WardType } from '../types/facilities';

type Dialogs =
  | { kind: 'ward' }
  | { kind: 'room'; ward: WardOverview }
  | { kind: 'beds'; roomId: string; roomNumber: string }
  | null;

const STATUS_COLOR: Record<BedStatus, 'success' | 'error' | 'warning' | 'default'> = {
  Available: 'success',
  Occupied: 'error',
  Reserved: 'warning',
  Maintenance: 'default',
};

const SETTABLE_STATUSES: BedStatus[] = ['Available', 'Reserved', 'Maintenance'];

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError) return error.errors.length ? `${error.message} ${error.errors.join(' ')}` : error.message;
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function WardsBedsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const canManage = Boolean(user?.permissions?.includes('inpatient.manage'));

  const [wards, setWards] = useState<WardOverview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [saving, setSaving] = useState(false);

  const [wardForm, setWardForm] = useState({ name: '', code: '', type: 'General' as WardType, description: '' });
  const [roomForm, setRoomForm] = useState({ roomNumber: '', floor: '', dailyRate: '0' });
  const [bedForm, setBedForm] = useState({ count: '1', bedNumber: '' });

  const [menu, setMenu] = useState<{ anchor: HTMLElement; bed: BedOverview } | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      setWards(await facilityService.getWards(signal));
      setError('');
    } catch (requestError) {
      if (!signal?.aborted) setError(getErrorMessage(requestError));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const run = async (action: () => Promise<unknown>, success: string) => {
    setSaving(true);
    try {
      await action();
      setDialog(null);
      notify(success, 'success');
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  const submitWard = (event: FormEvent) => {
    event.preventDefault();
    void run(
      () => facilityService.createWard({
        name: wardForm.name.trim(),
        code: wardForm.code.trim(),
        type: wardForm.type,
        description: wardForm.description.trim() || undefined,
      }).then(() => setWardForm({ name: '', code: '', type: 'General', description: '' })),
      'Ward created.',
    );
  };

  const submitRoom = (event: FormEvent) => {
    event.preventDefault();
    if (dialog?.kind !== 'room') return;
    const wardId = dialog.ward.id;
    void run(
      () => facilityService.createRoom({
        wardId,
        roomNumber: roomForm.roomNumber.trim(),
        floor: roomForm.floor === '' ? null : Number(roomForm.floor),
        dailyRate: Number(roomForm.dailyRate || 0),
      }).then(() => setRoomForm({ roomNumber: '', floor: '', dailyRate: '0' })),
      'Room created.',
    );
  };

  const submitBeds = (event: FormEvent) => {
    event.preventDefault();
    if (dialog?.kind !== 'beds') return;
    const roomId = dialog.roomId;
    const count = Math.max(1, Math.min(50, Number(bedForm.count) || 1));
    void run(
      () => facilityService.createBeds({
        roomId,
        count,
        bedNumber: count === 1 && bedForm.bedNumber.trim() ? bedForm.bedNumber.trim() : undefined,
      }).then(() => setBedForm({ count: '1', bedNumber: '' })),
      count === 1 ? 'Bed added.' : `${count} beds added.`,
    );
  };

  const changeStatus = async (bed: BedOverview, status: BedStatus) => {
    setMenu(null);
    if (bed.status === status) return;
    try {
      await facilityService.updateBedStatus(bed.id, status);
      notify(`Bed ${bed.bedNumber} set to ${status}.`, 'success');
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    }
  };

  const totalBeds = wards.reduce((sum, ward) => sum + ward.rooms.reduce((n, room) => n + room.beds.length, 0), 0);
  const availableBeds = wards.reduce(
    (sum, ward) => sum + ward.rooms.reduce((n, room) => n + room.beds.filter((bed) => bed.status === 'Available').length, 0),
    0,
  );

  return (
    <>
      <PageHeader
        title="Wards & Beds"
        subtitle={`${wards.length} wards · ${availableBeds} of ${totalBeds} beds available`}
        actions={canManage ? (
          <Button variant="contained" startIcon={<Plus size={18} />} onClick={() => setDialog({ kind: 'ward' })}>
            Add ward
          </Button>
        ) : undefined}
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress /></Box>
      ) : wards.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 6, textAlign: 'center' }}>
          <Typography variant="h6" gutterBottom>No wards yet</Typography>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            Create a ward, then add rooms to it, then add beds to each room. Beds appear in the Admissions form once they exist.
          </Typography>
          {canManage && <Button variant="contained" onClick={() => setDialog({ kind: 'ward' })}>Add your first ward</Button>}
        </Paper>
      ) : (
        <Stack spacing={2}>
          {wards.map((ward) => (
            <Paper key={ward.id} variant="outlined" sx={{ p: 2.5 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                <Box>
                  <Typography variant="h6">{ward.name} <Chip size="small" label={ward.type} sx={{ ml: 1 }} /></Typography>
                  <Typography variant="body2" color="text.secondary">
                    {ward.code}{ward.description ? ` · ${ward.description}` : ''}
                  </Typography>
                </Box>
                {canManage && (
                  <Button size="small" startIcon={<DoorOpen size={16} />} onClick={() => setDialog({ kind: 'room', ward })}>
                    Add room
                  </Button>
                )}
              </Stack>

              {ward.rooms.length === 0 ? (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>No rooms in this ward yet.</Typography>
              ) : (
                <Stack spacing={1.5} sx={{ mt: 2 }}>
                  {ward.rooms.map((room) => (
                    <Box key={room.id} sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 1.5 }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                        <Typography fontWeight={600}>
                          Room {room.roomNumber}
                          <Typography component="span" variant="body2" color="text.secondary" sx={{ ml: 1 }}>
                            {room.floor != null ? `Floor ${room.floor} · ` : ''}{room.dailyRate.toFixed(2)} / day
                          </Typography>
                        </Typography>
                        {canManage && (
                          <Button
                            size="small"
                            startIcon={<BedDouble size={16} />}
                            onClick={() => setDialog({ kind: 'beds', roomId: room.id, roomNumber: room.roomNumber })}
                          >
                            Add beds
                          </Button>
                        )}
                      </Stack>
                      <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 1.5 }}>
                        {room.beds.length === 0 && (
                          <Typography variant="body2" color="text.secondary">No beds in this room yet.</Typography>
                        )}
                        {room.beds.map((bed) => (
                          <Chip
                            key={bed.id}
                            label={`${bed.bedNumber} · ${bed.status}`}
                            color={STATUS_COLOR[bed.status]}
                            variant={bed.status === 'Available' ? 'filled' : 'outlined'}
                            onClick={canManage && bed.status !== 'Occupied'
                              ? (event) => setMenu({ anchor: event.currentTarget, bed })
                              : undefined}
                          />
                        ))}
                      </Stack>
                    </Box>
                  ))}
                </Stack>
              )}
            </Paper>
          ))}
        </Stack>
      )}

      <Menu anchorEl={menu?.anchor} open={Boolean(menu)} onClose={() => setMenu(null)}>
        {menu && SETTABLE_STATUSES.map((status) => (
          <MenuItem key={status} selected={menu.bed.status === status} onClick={() => void changeStatus(menu.bed, status)}>
            Mark as {status}
          </MenuItem>
        ))}
      </Menu>

      <Dialog open={dialog?.kind === 'ward'} onClose={() => setDialog(null)} fullWidth maxWidth="sm">
        <DialogTitle>Add ward</DialogTitle>
        <Box component="form" onSubmit={submitWard}>
          <DialogContent dividers>
            <Stack spacing={2}>
              <TextField label="Ward name" required value={wardForm.name} onChange={(e) => setWardForm({ ...wardForm, name: e.target.value })} />
              <TextField label="Code (e.g. GEN-WARD)" required value={wardForm.code} onChange={(e) => setWardForm({ ...wardForm, code: e.target.value })} />
              <TextField select label="Type" value={wardForm.type} onChange={(e) => setWardForm({ ...wardForm, type: e.target.value as WardType })}>
                {WARD_TYPES.map((type) => <MenuItem key={type} value={type}>{type}</MenuItem>)}
              </TextField>
              <TextField label="Description" value={wardForm.description} onChange={(e) => setWardForm({ ...wardForm, description: e.target.value })} />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setDialog(null)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving || !wardForm.name.trim() || !wardForm.code.trim()}>
              {saving ? 'Saving...' : 'Create ward'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Dialog open={dialog?.kind === 'room'} onClose={() => setDialog(null)} fullWidth maxWidth="sm">
        <DialogTitle>Add room{dialog?.kind === 'room' ? ` to ${dialog.ward.name}` : ''}</DialogTitle>
        <Box component="form" onSubmit={submitRoom}>
          <DialogContent dividers>
            <Stack spacing={2}>
              <TextField label="Room number (e.g. A-101)" required value={roomForm.roomNumber} onChange={(e) => setRoomForm({ ...roomForm, roomNumber: e.target.value })} />
              <TextField label="Floor" type="number" value={roomForm.floor} onChange={(e) => setRoomForm({ ...roomForm, floor: e.target.value })} />
              <TextField label="Daily rate" type="number" required inputProps={{ min: 0, step: '0.01' }} value={roomForm.dailyRate} onChange={(e) => setRoomForm({ ...roomForm, dailyRate: e.target.value })} />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setDialog(null)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving || !roomForm.roomNumber.trim()}>
              {saving ? 'Saving...' : 'Create room'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Dialog open={dialog?.kind === 'beds'} onClose={() => setDialog(null)} fullWidth maxWidth="sm">
        <DialogTitle>Add beds{dialog?.kind === 'beds' ? ` to room ${dialog.roomNumber}` : ''}</DialogTitle>
        <Box component="form" onSubmit={submitBeds}>
          <DialogContent dividers>
            <Stack spacing={2}>
              <TextField
                label="How many beds?"
                type="number"
                inputProps={{ min: 1, max: 50 }}
                value={bedForm.count}
                onChange={(e) => setBedForm({ ...bedForm, count: e.target.value })}
                helperText="Numbers are generated automatically, e.g. A-101-1, A-101-2."
              />
              {Number(bedForm.count) === 1 && (
                <TextField
                  label="Custom bed number (optional)"
                  value={bedForm.bedNumber}
                  onChange={(e) => setBedForm({ ...bedForm, bedNumber: e.target.value })}
                  helperText="Must be unique across the whole hospital."
                />
              )}
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setDialog(null)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving}>{saving ? 'Saving...' : 'Add beds'}</Button>
          </DialogActions>
        </Box>
      </Dialog>
    </>
  );
}
