export interface ReportsSummary {
  totalRevenue: number;
  averageInvoiceValue: number;
  paidInvoices: number;
  pendingInvoices: number;
  partiallyPaidInvoices: number;
  totalPatients: number;
  activePatients: number;
  totalAppointments: number;
  appointmentsToday: number;
  totalAdmissions: number;
  openLabOrders: number;
  unreadNotifications: number;
  totalUsers: number;
  generatedAtUtc: string;
}
