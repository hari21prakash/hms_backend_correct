import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';
import type { BillingLookup, BillingPage, CreateInvoiceRequest, CreatePaymentRequest, InvoiceDetail, Payment } from '../types/billing';

export const billingService = {
  async getPage(search: string, page: number, pageSize: number, signal?: AbortSignal): Promise<BillingPage> {
    const response = await apiClient.get<ApiResponse<BillingPage>>('/billing', {
      params: { search: search || undefined, page, pageSize },
      signal,
    });
    if (!response.data.data) throw new Error('Billing records were empty.');
    return response.data.data;
  },

  async getLookup(signal?: AbortSignal): Promise<BillingLookup> {
    const response = await apiClient.get<ApiResponse<BillingLookup>>('/billing/lookup', { signal });
    if (!response.data.data) throw new Error('Lookup data was not returned by the server.');
    return response.data.data;
  },

  async createInvoice(request: CreateInvoiceRequest): Promise<InvoiceDetail> {
    const response = await apiClient.post<ApiResponse<InvoiceDetail>>('/billing/invoices', request);
    if (!response.data.data) throw new Error('The invoice was not created.');
    return response.data.data;
  },

  async recordPayment(request: CreatePaymentRequest): Promise<Payment> {
    const response = await apiClient.post<ApiResponse<Payment>>('/billing/payments', request);
    if (!response.data.data) throw new Error('The payment was not recorded.');
    return response.data.data;
  },
};
