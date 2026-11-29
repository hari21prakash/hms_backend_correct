import { Route, Routes } from 'react-router-dom';
import { ROUTES } from '../constants/routes';
import { MainLayout } from '../layouts/MainLayout';
import { AdmissionsPage } from '../pages/AdmissionsPage';
import { WardsBedsPage } from '../pages/WardsBedsPage';
import { EmergencyDashboardPage } from '../pages/EmergencyDashboardPage';
import { DepartmentsPage } from '../pages/DepartmentsPage';
import { StaffPage } from '../pages/StaffPage';
import { LabTestsPage } from '../pages/LabTestsPage';
import { AppointmentsPage } from '../pages/AppointmentsPage';
import { AuditPage } from '../pages/AuditPage';
import { BillingPage } from '../pages/BillingPage';
import { ConsultationsPage } from '../pages/ConsultationsPage';
import { DashboardPage } from '../pages/DashboardPage';
import { LoginPage } from '../pages/LoginPage';
import { StaffLoginPage } from '../pages/StaffLoginPage';
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage';
import { ResetPasswordPage } from '../pages/ResetPasswordPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { LaboratoryPage } from '../pages/LaboratoryPage';
import { NotificationsPage } from '../pages/NotificationsPage';
import { NursingPage } from '../pages/NursingPage';
import { PatientsPage } from '../pages/PatientsPage';
import { MyProfilePage } from '../pages/MyProfilePage';
import { PharmacyPage } from '../pages/PharmacyPage';
import { PrescriptionsPage } from '../pages/PrescriptionsPage';
import { RegisterPage } from '../pages/RegisterPage';
import { ReportsPage } from '../pages/ReportsPage';
import { RolesPage } from '../pages/RolesPage';
import { SystemStatusPage } from '../pages/SystemStatusPage';
import { UsersPage } from '../pages/UsersPage';
import { PublicAmbulanceBookingPage } from '../pages/PublicAmbulanceBookingPage';
import { PublicAmbulanceTrackingPage } from '../pages/PublicAmbulanceTrackingPage';
import { AmbulancesPage } from '../pages/AmbulancesPage';
import { AmbulanceProvidersPage } from '../pages/AmbulanceProvidersPage';
import { AmbulanceDispatchPage } from '../pages/AmbulanceDispatchPage';
import { AmbulanceDriverPage } from '../pages/AmbulanceDriverPage';
import { DashboardGate } from '../components/DashboardGate';
import { GuestRoute, PatientOnlyRoute, PermissionRoute, ProtectedRoute } from '../components/RouteGuards';

export function AppRoutes() {
  return (
    <Routes>
      {/* PUBLIC: no sign-in. Anyone at an accident can request and follow an ambulance. */}
      <Route path={ROUTES.ambulanceRequest} element={<PublicAmbulanceBookingPage />} />
      <Route path={`${ROUTES.ambulanceTrack}/:requestNumber`} element={<PublicAmbulanceTrackingPage />} />
      {/* PUBLIC: the link in the reset e-mail must open whoever (if anyone) is signed in on this browser. */}
      <Route path={ROUTES.resetPassword} element={<ResetPasswordPage />} />
      <Route element={<GuestRoute />}>
        <Route path={ROUTES.login} element={<LoginPage />} />
        <Route path={ROUTES.staffLogin} element={<StaffLoginPage />} />
        <Route path={ROUTES.forgotPassword} element={<ForgotPasswordPage />} />
        <Route path={ROUTES.register} element={<RegisterPage />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        {/* The driver's mobile page has its own light frame (no side menu, no notifications). */}
        <Route path={ROUTES.driverAmbulance} element={<PermissionRoute permission="ambulances.driver.status"><AmbulanceDriverPage /></PermissionRoute>} />
        <Route element={<MainLayout />}>
          <Route path={ROUTES.dashboard} element={<DashboardGate><DashboardPage /></DashboardGate>} />
          <Route path={ROUTES.patients} element={<PermissionRoute permission="patients.read"><PatientsPage /></PermissionRoute>} />
          <Route path={ROUTES.profile} element={<PatientOnlyRoute><MyProfilePage /></PatientOnlyRoute>} />
          <Route path={ROUTES.appointments} element={<PermissionRoute permission="appointments.read"><AppointmentsPage /></PermissionRoute>} />
          <Route path={ROUTES.consultations} element={<PermissionRoute permission="consultations.read"><ConsultationsPage /></PermissionRoute>} />
          <Route path={ROUTES.prescriptions} element={<PermissionRoute permission="prescriptions.read"><PrescriptionsPage /></PermissionRoute>} />
          <Route path={ROUTES.pharmacy} element={<PermissionRoute permission="pharmacy.read"><PharmacyPage /></PermissionRoute>} />
          <Route path={ROUTES.laboratory} element={<PermissionRoute permission="laboratory.read"><LaboratoryPage /></PermissionRoute>} />
          <Route path={ROUTES.admissions} element={<PermissionRoute permission="inpatient.read"><AdmissionsPage /></PermissionRoute>} />
          <Route path={`${ROUTES.emergency}/:patientId`} element={<PermissionRoute permission={['emergency.manage', 'patients.read']}><EmergencyDashboardPage /></PermissionRoute>} />
          <Route path={ROUTES.ambulanceDispatch} element={<PermissionRoute permission="ambulances.requests.read"><AmbulanceDispatchPage /></PermissionRoute>} />
          <Route path={ROUTES.ambulances} element={<PermissionRoute permission="ambulances.read"><AmbulancesPage /></PermissionRoute>} />
          <Route path={ROUTES.ambulanceProviders} element={<PermissionRoute permission="ambulances.manage"><AmbulanceProvidersPage /></PermissionRoute>} />
          <Route path={ROUTES.wardsBeds} element={<PermissionRoute permission="inpatient.read"><WardsBedsPage /></PermissionRoute>} />
          <Route path={ROUTES.departments} element={<PermissionRoute permission="departments.read"><DepartmentsPage /></PermissionRoute>} />
          <Route path={ROUTES.staff} element={<PermissionRoute permission="staff.read"><StaffPage /></PermissionRoute>} />
          <Route path={ROUTES.labTests} element={<PermissionRoute permission="laboratory.manage"><LabTestsPage /></PermissionRoute>} />
          <Route path={ROUTES.nursing} element={<PermissionRoute permission="nursing.read"><NursingPage /></PermissionRoute>} />
          <Route path={ROUTES.billing} element={<PermissionRoute permission="billing.read"><BillingPage /></PermissionRoute>} />
          <Route path={ROUTES.notifications} element={<PermissionRoute permission="dashboard.read"><NotificationsPage /></PermissionRoute>} />
          <Route path={ROUTES.audit} element={<PermissionRoute permission="audit.read"><AuditPage /></PermissionRoute>} />
          <Route path={ROUTES.reports} element={<PermissionRoute permission="reports.read"><ReportsPage /></PermissionRoute>} />
          <Route path={ROUTES.roles} element={<PermissionRoute permission="roles.read"><RolesPage /></PermissionRoute>} />
          <Route path={ROUTES.users} element={<PermissionRoute permission="users.manage"><UsersPage /></PermissionRoute>} />
          <Route path={ROUTES.systemStatus} element={<SystemStatusPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
