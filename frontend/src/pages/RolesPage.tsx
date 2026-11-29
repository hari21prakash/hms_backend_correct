import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Divider,
  FormControlLabel,
  FormGroup,
  Grid,
  List,
  ListItemButton,
  ListItemText,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import { Save } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../services/apiClient';
import { roleService, type PermissionRecord, type RoleRecord } from '../services/roleService';

export function RolesPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [permissions, setPermissions] = useState<PermissionRecord[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [draftCodes, setDraftCodes] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const canManage = user?.permissions.includes('roles.manage') ?? false;
  const selectedRole = roles.find((role) => role.id === selectedRoleId);
  const permissionGroups = permissions.reduce<Record<string, PermissionRecord[]>>((groups, permission) => {
    (groups[permission.module] ??= []).push(permission);
    return groups;
  }, {});

  useEffect(() => {
    let active = true;
    Promise.all([roleService.getRoles(), roleService.getPermissions()])
      .then(([roleResults, permissionResults]) => {
        if (!active) return;
        setRoles(roleResults);
        setPermissions(permissionResults);
        setSelectedRoleId(roleResults[0]?.id ?? '');
        setError('');
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Unable to load role settings.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    setDraftCodes(selectedRole?.permissionCodes ?? []);
  }, [selectedRole]);

  const togglePermission = (code: string) => {
    setDraftCodes((current) => current.includes(code)
      ? current.filter((value) => value !== code)
      : [...current, code]);
  };

  const handleSave = async () => {
    if (!selectedRole) return;
    setSaving(true);
    try {
      const updated = await roleService.setPermissions(selectedRole.id, draftCodes);
      setRoles((current) => current.map((role) => role.id === updated.id ? updated : role));
      notify('Role permissions saved.', 'success');
    } catch (requestError) {
      const message = requestError instanceof ApiError
        ? `${requestError.message} ${requestError.errors.join(' ')}`.trim()
        : 'Unable to save role permissions.';
      notify(message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Roles & permissions"
        subtitle="Review access grants by role"
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Roles & permissions' }]}
      />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {loading ? (
        <Box sx={{ minHeight: 280, display: 'grid', placeItems: 'center' }}><CircularProgress /></Box>
      ) : (
        <Grid container spacing={2}>
          <Grid item xs={12} md={4}>
            <Paper variant="outlined" sx={{ borderRadius: 1 }}>
              <Box sx={{ px: 2, py: 1.5 }}><Typography variant="subtitle1" fontWeight={600}>System roles</Typography></Box>
              <Divider />
              <List disablePadding>
                {roles.map((role) => (
                  <ListItemButton key={role.id} selected={selectedRoleId === role.id} onClick={() => setSelectedRoleId(role.id)} divider>
                    <ListItemText primary={role.name} secondary={role.description} />
                  </ListItemButton>
                ))}
              </List>
            </Paper>
          </Grid>
          <Grid item xs={12} md={8}>
            <Paper variant="outlined" sx={{ borderRadius: 1 }}>
              <Box sx={{ p: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
                <Box>
                  <Typography variant="subtitle1" fontWeight={600}>{selectedRole?.name ?? 'Select a role'}</Typography>
                  <Typography variant="body2" color="text.secondary">{selectedRole?.description}</Typography>
                </Box>
                {canManage && (
                  <Button
                    variant="contained"
                    startIcon={<Save size={17} />}
                    disabled={saving || !selectedRole || draftCodes.length === 0 && selectedRole.name === 'Super Admin'}
                    onClick={handleSave}
                  >
                    {saving ? 'Saving…' : 'Save permissions'}
                  </Button>
                )}
              </Box>
              <Divider />
              {!canManage && <Alert severity="info" square>Read-only access. A Super Admin must change role permissions.</Alert>}
              <Stack divider={<Divider flexItem />}>
                {Object.entries(permissionGroups).map(([module, modulePermissions]) => (
                  <Box key={module} sx={{ p: 2 }}>
                    <Typography variant="overline" color="text.secondary">{module.replace(/-/g, ' ')}</Typography>
                    <FormGroup>
                      {modulePermissions.map((permission) => (
                        <FormControlLabel
                          key={permission.code}
                          control={
                            <Checkbox
                              size="small"
                              checked={draftCodes.includes(permission.code)}
                              disabled={!canManage || saving}
                              onChange={() => togglePermission(permission.code)}
                            />
                          }
                          label={<Box><Typography variant="body2">{permission.description}</Typography><Typography variant="caption" color="text.secondary">{permission.code}</Typography></Box>}
                          sx={{ alignItems: 'flex-start', py: 0.35, ml: 0, '& .MuiCheckbox-root': { pt: 0.2 } }}
                        />
                      ))}
                    </FormGroup>
                  </Box>
                ))}
              </Stack>
            </Paper>
          </Grid>
        </Grid>
      )}
    </>
  );
}