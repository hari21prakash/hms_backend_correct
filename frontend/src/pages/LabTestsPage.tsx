import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  FormControlLabel, Grid, Paper, Switch, Table, TableBody, TableCell, TableContainer, TableHead,
  TableRow, TextField, Typography,
} from '@mui/material';
import { FlaskConical, Plus } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../services/apiClient';
import { setupService } from '../services/setupService';
import type { LabTest } from '../types/setup';

const emptyForm = { code: '', name: '', category: '', description: '', price: '0', normalRange: '', unit: '', isActive: true };

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError) return error.errors.length ? `${error.message} ${error.errors.join(' ')}` : error.message;
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function LabTestsPage() {
  const { notify } = useToast();
  const [items, setItems] = useState<LabTest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<LabTest | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      setItems(await setupService.getLabTests(signal));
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
  const openEdit = (item: LabTest) => {
    setEditing(item);
    setForm({
      code: item.code, name: item.name, category: item.category, description: item.description ?? '',
      price: String(item.price), normalRange: item.normalRange ?? '', unit: item.unit ?? '', isActive: item.isActive,
    });
    setDialogOpen(true);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const request = {
        code: form.code.trim(),
        name: form.name.trim(),
        category: form.category.trim(),
        description: form.description.trim() || undefined,
        price: Number(form.price || 0),
        normalRange: form.normalRange.trim() || undefined,
        unit: form.unit.trim() || undefined,
        isActive: form.isActive,
      };
      if (editing) await setupService.updateLabTest(editing.id, request);
      else await setupService.createLabTest(request);
      setDialogOpen(false);
      notify(editing ? 'Lab test updated.' : 'Lab test created.', 'success');
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  const set = (field: keyof typeof emptyForm, value: string | boolean) => setForm((current) => ({ ...current, [field]: value }));

  return (
    <>
      <PageHeader
        title="Lab test catalog"
        subtitle="Tests that doctors can order. Prices are used when billing."
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Lab test catalog' }]}
        actions={<Button variant="contained" startIcon={<Plus size={18} />} onClick={openCreate}>Add test</Button>}
      />

      <Paper variant="outlined" sx={{ overflow: 'hidden', borderRadius: 1 }}>
        {error ? (
          <Alert severity="error" sx={{ m: 2 }}>{error}</Alert>
        ) : (
          <TableContainer sx={{ minHeight: 240 }}>
            <Table aria-label="Lab test list">
              <TableHead>
                <TableRow>
                  <TableCell>Test</TableCell>
                  <TableCell>Code</TableCell>
                  <TableCell>Category</TableCell>
                  <TableCell>Normal range</TableCell>
                  <TableCell align="right">Price</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <TableRow><TableCell colSpan={7} align="center" sx={{ height: 200 }}><CircularProgress size={28} /></TableCell></TableRow>
                ) : items.length ? items.map((item) => (
                  <TableRow key={item.id} hover>
                    <TableCell><Typography variant="body2" fontWeight={600}>{item.name}</Typography></TableCell>
                    <TableCell>{item.code}</TableCell>
                    <TableCell>{item.category}</TableCell>
                    <TableCell>{item.normalRange ?? '—'}{item.unit ? ` (${item.unit})` : ''}</TableCell>
                    <TableCell align="right">{item.price.toFixed(2)}</TableCell>
                    <TableCell><Chip size="small" variant="outlined" label={item.isActive ? 'Active' : 'Inactive'} color={item.isActive ? 'success' : 'default'} /></TableCell>
                    <TableCell align="right"><Button size="small" onClick={() => openEdit(item)}>Edit</Button></TableCell>
                  </TableRow>
                )) : (
                  <TableRow>
                    <TableCell colSpan={7} align="center" sx={{ height: 200 }}>
                      <Typography color="text.secondary">No lab tests yet. Add tests so doctors can order them.</Typography>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      <Dialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)} fullWidth maxWidth="md">
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><FlaskConical size={20} />{editing ? 'Edit lab test' : 'Add lab test'}</DialogTitle>
        <Box component="form" onSubmit={submit}>
          <DialogContent dividers>
            <Grid container spacing={2}>
              <Grid item xs={12} md={6}><TextField fullWidth required label="Test name" value={form.name} onChange={(e) => set('name', e.target.value)} /></Grid>
              <Grid item xs={12} md={3}><TextField fullWidth required label="Code (e.g. CBC)" value={form.code} onChange={(e) => set('code', e.target.value)} /></Grid>
              <Grid item xs={12} md={3}><TextField fullWidth required label="Category" value={form.category} onChange={(e) => set('category', e.target.value)} /></Grid>
              <Grid item xs={12} md={4}><TextField fullWidth required type="number" label="Price" inputProps={{ min: 0, step: '0.01' }} value={form.price} onChange={(e) => set('price', e.target.value)} /></Grid>
              <Grid item xs={12} md={4}><TextField fullWidth label="Normal range" value={form.normalRange} onChange={(e) => set('normalRange', e.target.value)} /></Grid>
              <Grid item xs={12} md={4}><TextField fullWidth label="Unit" value={form.unit} onChange={(e) => set('unit', e.target.value)} /></Grid>
              <Grid item xs={12}><TextField fullWidth multiline minRows={2} label="Description" value={form.description} onChange={(e) => set('description', e.target.value)} /></Grid>
              <Grid item xs={12}>
                <FormControlLabel control={<Switch checked={form.isActive} onChange={(e) => set('isActive', e.target.checked)} />} label="Active (orderable)" />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving || !form.name.trim() || !form.code.trim() || !form.category.trim()}>
              {saving ? 'Saving...' : 'Save'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </>
  );
}
