import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  FormControlLabel, Paper, Stack, Switch, Table, TableBody, TableCell, TableContainer, TableHead,
  TableRow, TextField, Typography,
} from '@mui/material';
import { Building, Plus } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../services/apiClient';
import { setupService } from '../services/setupService';
import type { Department } from '../types/setup';

const emptyForm = { name: '', code: '', description: '', isActive: true };

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError) return error.errors.length ? `${error.message} ${error.errors.join(' ')}` : error.message;
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function DepartmentsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const canManage = Boolean(user?.permissions?.includes('departments.manage'));
  const [items, setItems] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Department | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      setItems(await setupService.getDepartments(signal));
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

  const openCreate = () => { setEditing(null); setForm(emptyForm); setDialogOpen(true); };
  const openEdit = (item: Department) => {
    setEditing(item);
    setForm({ name: item.name, code: item.code, description: item.description ?? '', isActive: item.isActive });
    setDialogOpen(true);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const request = {
        name: form.name.trim(),
        code: form.code.trim(),
        description: form.description.trim() || undefined,
        isActive: form.isActive,
      };
      if (editing) await setupService.updateDepartment(editing.id, request);
      else await setupService.createDepartment(request);
      setDialogOpen(false);
      notify(editing ? 'Department updated.' : 'Department created.', 'success');
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Departments"
        subtitle="Clinical departments used by doctors, appointments and admissions"
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Departments' }]}
        actions={canManage ? (
          <Button variant="contained" startIcon={<Plus size={18} />} onClick={openCreate}>Add department</Button>
        ) : undefined}
      />

      <Paper variant="outlined" sx={{ overflow: 'hidden', borderRadius: 1 }}>
        {error ? (
          <Alert severity="error" sx={{ m: 2 }}>{error}</Alert>
        ) : (
          <TableContainer sx={{ minHeight: 240 }}>
            <Table aria-label="Department list">
              <TableHead>
                <TableRow>
                  <TableCell>Department</TableCell>
                  <TableCell>Code</TableCell>
                  <TableCell>Description</TableCell>
                  <TableCell align="right">Doctors</TableCell>
                  <TableCell>Status</TableCell>
                  {canManage && <TableCell align="right">Actions</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <TableRow><TableCell colSpan={6} align="center" sx={{ height: 200 }}><CircularProgress size={28} /></TableCell></TableRow>
                ) : items.length ? items.map((item) => (
                  <TableRow key={item.id} hover>
                    <TableCell><Typography variant="body2" fontWeight={600}>{item.name}</Typography></TableCell>
                    <TableCell>{item.code}</TableCell>
                    <TableCell>{item.description ?? '—'}</TableCell>
                    <TableCell align="right">{item.doctorCount}</TableCell>
                    <TableCell>
                      <Chip size="small" variant="outlined" label={item.isActive ? 'Active' : 'Inactive'} color={item.isActive ? 'success' : 'default'} />
                    </TableCell>
                    {canManage && <TableCell align="right"><Button size="small" onClick={() => openEdit(item)}>Edit</Button></TableCell>}
                  </TableRow>
                )) : (
                  <TableRow>
                    <TableCell colSpan={6} align="center" sx={{ height: 200 }}>
                      <Typography color="text.secondary">No departments yet. Add your first department.</Typography>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      <Dialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><Building size={20} />{editing ? 'Edit department' : 'Add department'}</DialogTitle>
        <Box component="form" onSubmit={submit}>
          <DialogContent dividers>
            <Stack spacing={2}>
              <TextField label="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <TextField label="Code (e.g. CARD)" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
              <TextField label="Description" multiline minRows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              <FormControlLabel
                control={<Switch checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />}
                label="Active (inactive departments are hidden from admissions)"
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving || !form.name.trim() || !form.code.trim()}>
              {saving ? 'Saving...' : 'Save'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </>
  );
}
