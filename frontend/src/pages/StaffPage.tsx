import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Grid,
  MenuItem, Paper, Tab, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tabs, TextField, Typography,
} from '@mui/material';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../services/apiClient';
import { facilityService } from '../services/facilityService';
import { setupService } from '../services/setupService';
import {
  NURSE_SHIFTS,
  STAFF_STATUSES,
  type Department,
  type DoctorStaff,
  type NurseShift,
  type NurseStaff,
  type StaffStatus,
} from '../types/setup';
import type { WardOverview } from '../types/facilities';

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError) return error.errors.length ? `${error.message} ${error.errors.join(' ')}` : error.message;
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

const statusColor = (status: StaffStatus) => (status === 'Active' ? 'success' : status === 'OnLeave' ? 'warning' : 'default');

export function StaffPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const canManage = Boolean(user?.permissions?.includes('staff.manage'));
  const [tab, setTab] = useState(0);
  const [doctors, setDoctors] = useState<DoctorStaff[]>([]);
  const [nurses, setNurses] = useState<NurseStaff[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [wards, setWards] = useState<WardOverview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [doctorEdit, setDoctorEdit] = useState<DoctorStaff | null>(null);
  const [doctorForm, setDoctorForm] = useState({
    specialization: '', qualification: '', yearsOfExperience: '0', consultationFee: '0', status: 'Active' as StaffStatus, departmentId: '',
  });
  const [nurseEdit, setNurseEdit] = useState<NurseStaff | null>(null);
  const [nurseForm, setNurseForm] = useState({
    qualification: '', shift: 'Morning' as NurseShift, status: 'Active' as StaffStatus, departmentId: '', wardId: '',
  });

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const [doctorList, nurseList] = await Promise.all([setupService.getDoctors(signal), setupService.getNurses(signal)]);
      setDoctors(doctorList);
      setNurses(nurseList);
      setError('');
      // Dropdown sources are optional: a role without these permissions can still view/edit the rest.
      setDepartments(await setupService.getDepartments(signal).catch(() => []));
      setWards(await facilityService.getWards(signal).catch(() => []));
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

  const openDoctor = (doctor: DoctorStaff) => {
    setDoctorEdit(doctor);
    setDoctorForm({
      specialization: doctor.specialization,
      qualification: doctor.qualification,
      yearsOfExperience: String(doctor.yearsOfExperience),
      consultationFee: String(doctor.consultationFee),
      status: doctor.status,
      departmentId: doctor.departmentId ?? '',
    });
  };

  const openNurse = (nurse: NurseStaff) => {
    setNurseEdit(nurse);
    setNurseForm({
      qualification: nurse.qualification,
      shift: nurse.shift,
      status: nurse.status,
      departmentId: nurse.departmentId ?? '',
      wardId: nurse.wardId ?? '',
    });
  };

  const saveDoctor = async (event: FormEvent) => {
    event.preventDefault();
    if (!doctorEdit) return;
    setSaving(true);
    try {
      await setupService.updateDoctor(doctorEdit.id, {
        specialization: doctorForm.specialization.trim(),
        qualification: doctorForm.qualification.trim(),
        yearsOfExperience: Number(doctorForm.yearsOfExperience || 0),
        consultationFee: Number(doctorForm.consultationFee || 0),
        status: doctorForm.status,
        departmentId: doctorForm.departmentId || null,
      });
      setDoctorEdit(null);
      notify('Doctor profile updated.', 'success');
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveNurse = async (event: FormEvent) => {
    event.preventDefault();
    if (!nurseEdit) return;
    setSaving(true);
    try {
      await setupService.updateNurse(nurseEdit.id, {
        qualification: nurseForm.qualification.trim(),
        shift: nurseForm.shift,
        status: nurseForm.status,
        departmentId: nurseForm.departmentId || null,
        wardId: nurseForm.wardId || null,
      });
      setNurseEdit(null);
      notify('Nurse profile updated.', 'success');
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
        title="Staff"
        subtitle="Doctor and nurse profiles. Accounts are created under User accounts."
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Staff' }]}
      />

      <Paper variant="outlined" sx={{ overflow: 'hidden', borderRadius: 1 }}>
        <Tabs value={tab} onChange={(_, value: number) => setTab(value)} sx={{ px: 2, borderBottom: 1, borderColor: 'divider' }}>
          <Tab label={`Doctors (${doctors.length})`} />
          <Tab label={`Nurses (${nurses.length})`} />
        </Tabs>

        {error ? (
          <Alert severity="error" sx={{ m: 2 }}>{error}</Alert>
        ) : loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress size={28} /></Box>
        ) : tab === 0 ? (
          <TableContainer>
            <Table aria-label="Doctor list">
              <TableHead>
                <TableRow>
                  <TableCell>Doctor</TableCell>
                  <TableCell>Employee ID</TableCell>
                  <TableCell>Specialization</TableCell>
                  <TableCell>Department</TableCell>
                  <TableCell align="right">Fee</TableCell>
                  <TableCell>Status</TableCell>
                  {canManage && <TableCell align="right">Actions</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {doctors.length ? doctors.map((doctor) => (
                  <TableRow key={doctor.id} hover>
                    <TableCell>
                      <Typography variant="body2" fontWeight={600}>{doctor.fullName}</Typography>
                      <Typography variant="caption" color="text.secondary">{doctor.email}</Typography>
                    </TableCell>
                    <TableCell>{doctor.employeeId}</TableCell>
                    <TableCell>{doctor.specialization}<br /><Typography variant="caption" color="text.secondary">{doctor.qualification}</Typography></TableCell>
                    <TableCell>{doctor.departmentName ?? '—'}</TableCell>
                    <TableCell align="right">{doctor.consultationFee.toFixed(2)}</TableCell>
                    <TableCell><Chip size="small" variant="outlined" label={doctor.status} color={statusColor(doctor.status)} /></TableCell>
                    {canManage && <TableCell align="right"><Button size="small" onClick={() => openDoctor(doctor)}>Edit</Button></TableCell>}
                  </TableRow>
                )) : (
                  <TableRow>
                    <TableCell colSpan={7} align="center" sx={{ height: 180 }}>
                      <Typography color="text.secondary">No doctors yet. Create a user with the Doctor role first.</Typography>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        ) : (
          <TableContainer>
            <Table aria-label="Nurse list">
              <TableHead>
                <TableRow>
                  <TableCell>Nurse</TableCell>
                  <TableCell>Employee ID</TableCell>
                  <TableCell>Shift</TableCell>
                  <TableCell>Department / Ward</TableCell>
                  <TableCell>Status</TableCell>
                  {canManage && <TableCell align="right">Actions</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {nurses.length ? nurses.map((nurse) => (
                  <TableRow key={nurse.id} hover>
                    <TableCell>
                      <Typography variant="body2" fontWeight={600}>{nurse.fullName}</Typography>
                      <Typography variant="caption" color="text.secondary">{nurse.email}</Typography>
                    </TableCell>
                    <TableCell>{nurse.employeeId}</TableCell>
                    <TableCell>{nurse.shift}</TableCell>
                    <TableCell>{nurse.departmentName ?? '—'}<br /><Typography variant="caption" color="text.secondary">{nurse.wardName ?? 'No ward'}</Typography></TableCell>
                    <TableCell><Chip size="small" variant="outlined" label={nurse.status} color={statusColor(nurse.status)} /></TableCell>
                    {canManage && <TableCell align="right"><Button size="small" onClick={() => openNurse(nurse)}>Edit</Button></TableCell>}
                  </TableRow>
                )) : (
                  <TableRow>
                    <TableCell colSpan={6} align="center" sx={{ height: 180 }}>
                      <Typography color="text.secondary">No nurses yet. Create a user with the Nurse role first.</Typography>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      <Dialog open={Boolean(doctorEdit)} onClose={() => !saving && setDoctorEdit(null)} fullWidth maxWidth="md">
        <DialogTitle>Edit doctor — {doctorEdit?.fullName}</DialogTitle>
        <Box component="form" onSubmit={saveDoctor}>
          <DialogContent dividers>
            <Grid container spacing={2}>
              <Grid item xs={12} md={6}><TextField fullWidth required label="Specialization" value={doctorForm.specialization} onChange={(e) => setDoctorForm({ ...doctorForm, specialization: e.target.value })} /></Grid>
              <Grid item xs={12} md={6}><TextField fullWidth required label="Qualification" value={doctorForm.qualification} onChange={(e) => setDoctorForm({ ...doctorForm, qualification: e.target.value })} /></Grid>
              <Grid item xs={12} md={4}><TextField fullWidth type="number" label="Years of experience" inputProps={{ min: 0, max: 70 }} value={doctorForm.yearsOfExperience} onChange={(e) => setDoctorForm({ ...doctorForm, yearsOfExperience: e.target.value })} /></Grid>
              <Grid item xs={12} md={4}><TextField fullWidth type="number" label="Consultation fee" inputProps={{ min: 0, step: '0.01' }} value={doctorForm.consultationFee} onChange={(e) => setDoctorForm({ ...doctorForm, consultationFee: e.target.value })} /></Grid>
              <Grid item xs={12} md={4}>
                <TextField select fullWidth label="Status" value={doctorForm.status} onChange={(e) => setDoctorForm({ ...doctorForm, status: e.target.value as StaffStatus })}>
                  {STAFF_STATUSES.map((status) => <MenuItem key={status} value={status}>{status}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid item xs={12}>
                <TextField select fullWidth label="Primary department" value={doctorForm.departmentId} onChange={(e) => setDoctorForm({ ...doctorForm, departmentId: e.target.value })}
                  helperText={doctorForm.status === 'Inactive' ? 'Inactive doctors cannot sign in or be booked.' : undefined}>
                  <MenuItem value="">Keep current</MenuItem>
                  {departments.filter((d) => d.isActive).map((d) => <MenuItem key={d.id} value={d.id}>{d.name}</MenuItem>)}
                </TextField>
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setDoctorEdit(null)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving || !doctorForm.specialization.trim() || !doctorForm.qualification.trim()}>{saving ? 'Saving...' : 'Save'}</Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Dialog open={Boolean(nurseEdit)} onClose={() => !saving && setNurseEdit(null)} fullWidth maxWidth="md">
        <DialogTitle>Edit nurse — {nurseEdit?.fullName}</DialogTitle>
        <Box component="form" onSubmit={saveNurse}>
          <DialogContent dividers>
            <Grid container spacing={2}>
              <Grid item xs={12} md={6}><TextField fullWidth required label="Qualification" value={nurseForm.qualification} onChange={(e) => setNurseForm({ ...nurseForm, qualification: e.target.value })} /></Grid>
              <Grid item xs={12} md={3}>
                <TextField select fullWidth label="Shift" value={nurseForm.shift} onChange={(e) => setNurseForm({ ...nurseForm, shift: e.target.value as NurseShift })}>
                  {NURSE_SHIFTS.map((shift) => <MenuItem key={shift} value={shift}>{shift}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid item xs={12} md={3}>
                <TextField select fullWidth label="Status" value={nurseForm.status} onChange={(e) => setNurseForm({ ...nurseForm, status: e.target.value as StaffStatus })}>
                  {STAFF_STATUSES.map((status) => <MenuItem key={status} value={status}>{status}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField select fullWidth label="Department" value={nurseForm.departmentId} onChange={(e) => setNurseForm({ ...nurseForm, departmentId: e.target.value })}>
                  <MenuItem value="">None</MenuItem>
                  {departments.filter((d) => d.isActive).map((d) => <MenuItem key={d.id} value={d.id}>{d.name}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField select fullWidth label="Assigned ward" value={nurseForm.wardId} onChange={(e) => setNurseForm({ ...nurseForm, wardId: e.target.value })}>
                  <MenuItem value="">None</MenuItem>
                  {wards.map((w) => <MenuItem key={w.id} value={w.id}>{w.name}</MenuItem>)}
                </TextField>
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setNurseEdit(null)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving || !nurseForm.qualification.trim()}>{saving ? 'Saving...' : 'Save'}</Button>
          </DialogActions>
        </Box>
      </Dialog>
    </>
  );
}
