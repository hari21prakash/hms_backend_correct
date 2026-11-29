import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';
import type {
  AdjustStockRequest,
  Batch,
  DispenseRequest,
  DispenseWorksheet,
  MedicineDetail,
  MedicineListItem,
  MedicineRequest,
  MedicineStatus,
  Paged,
  PharmacyLookup,
  PharmacyTransaction,
  PharmacyTransactionType,
  ReceiveStockRequest,
  Supplier,
  SupplierRequest,
  UpdateBatchRequest,
} from '../types/pharmacy';

function unwrap<T>(response: { data: ApiResponse<T> }, what: string): T {
  if (response.data.data === undefined || response.data.data === null) throw new Error(`${what} was not returned by the server.`);
  return response.data.data;
}

export interface MedicineQuery {
  search?: string;
  status?: MedicineStatus | '';
  category?: string;
  stock?: '' | 'low' | 'out' | 'expired';
  page: number;
  pageSize: number;
}

export const pharmacyService = {
  async getLookup(signal?: AbortSignal): Promise<PharmacyLookup> {
    return unwrap(await apiClient.get<ApiResponse<PharmacyLookup>>('/pharmacy/lookup', { signal }), 'Pharmacy lookup');
  },

  // ---- medicines
  async getMedicines(query: MedicineQuery, signal?: AbortSignal): Promise<Paged<MedicineListItem>> {
    const response = await apiClient.get<ApiResponse<Paged<MedicineListItem>>>('/pharmacy/medicines', {
      params: {
        search: query.search || undefined,
        status: query.status || undefined,
        category: query.category || undefined,
        stock: query.stock || undefined,
        page: query.page,
        pageSize: query.pageSize,
      },
      signal,
    });
    return unwrap(response, 'Medicine list');
  },

  async getMedicine(id: string, signal?: AbortSignal): Promise<MedicineDetail> {
    return unwrap(await apiClient.get<ApiResponse<MedicineDetail>>(`/pharmacy/medicines/${id}`, { signal }), 'Medicine');
  },

  async createMedicine(request: MedicineRequest): Promise<MedicineDetail> {
    return unwrap(await apiClient.post<ApiResponse<MedicineDetail>>('/pharmacy/medicines', request), 'Medicine');
  },

  async updateMedicine(id: string, request: MedicineRequest): Promise<MedicineDetail> {
    return unwrap(await apiClient.put<ApiResponse<MedicineDetail>>(`/pharmacy/medicines/${id}`, request), 'Medicine');
  },

  async setMedicineStatus(id: string, status: MedicineStatus): Promise<MedicineDetail> {
    return unwrap(await apiClient.patch<ApiResponse<MedicineDetail>>(`/pharmacy/medicines/${id}/status`, { status }), 'Medicine');
  },

  // ---- suppliers
  async getSuppliers(search: string, isActive: boolean | undefined, page: number, pageSize: number, signal?: AbortSignal): Promise<Paged<Supplier>> {
    const response = await apiClient.get<ApiResponse<Paged<Supplier>>>('/pharmacy/suppliers', {
      params: { search: search || undefined, isActive, page, pageSize },
      signal,
    });
    return unwrap(response, 'Supplier list');
  },

  async createSupplier(request: SupplierRequest): Promise<Supplier> {
    return unwrap(await apiClient.post<ApiResponse<Supplier>>('/pharmacy/suppliers', request), 'Supplier');
  },

  async updateSupplier(id: string, request: SupplierRequest): Promise<Supplier> {
    return unwrap(await apiClient.put<ApiResponse<Supplier>>(`/pharmacy/suppliers/${id}`, request), 'Supplier');
  },

  async setSupplierStatus(id: string, isActive: boolean): Promise<Supplier> {
    return unwrap(await apiClient.patch<ApiResponse<Supplier>>(`/pharmacy/suppliers/${id}/status`, { isActive }), 'Supplier');
  },

  async deleteSupplier(id: string): Promise<void> {
    await apiClient.delete(`/pharmacy/suppliers/${id}`);
  },

  // ---- batches / stock
  async getBatches(
    params: { search?: string; medicineId?: string; status?: string; page: number; pageSize: number },
    signal?: AbortSignal,
  ): Promise<Paged<Batch>> {
    const response = await apiClient.get<ApiResponse<Paged<Batch>>>('/pharmacy/batches', {
      params: {
        search: params.search || undefined,
        medicineId: params.medicineId || undefined,
        status: params.status || undefined,
        page: params.page,
        pageSize: params.pageSize,
      },
      signal,
    });
    return unwrap(response, 'Batch list');
  },

  async receiveStock(request: ReceiveStockRequest): Promise<Batch> {
    return unwrap(await apiClient.post<ApiResponse<Batch>>('/pharmacy/batches', request), 'Batch');
  },

  async updateBatch(id: string, request: UpdateBatchRequest): Promise<Batch> {
    return unwrap(await apiClient.put<ApiResponse<Batch>>(`/pharmacy/batches/${id}`, request), 'Batch');
  },

  async adjustStock(id: string, request: AdjustStockRequest): Promise<Batch> {
    return unwrap(await apiClient.post<ApiResponse<Batch>>(`/pharmacy/batches/${id}/adjustments`, request), 'Batch');
  },

  async getTransactions(
    params: { search?: string; type?: PharmacyTransactionType | ''; page: number; pageSize: number },
    signal?: AbortSignal,
  ): Promise<Paged<PharmacyTransaction>> {
    const response = await apiClient.get<ApiResponse<Paged<PharmacyTransaction>>>('/pharmacy/transactions', {
      params: { search: params.search || undefined, type: params.type || undefined, page: params.page, pageSize: params.pageSize },
      signal,
    });
    return unwrap(response, 'Ledger');
  },

  // ---- dispensing
  async getDispenseWorksheet(prescriptionId: string, signal?: AbortSignal): Promise<DispenseWorksheet> {
    return unwrap(await apiClient.get<ApiResponse<DispenseWorksheet>>(`/pharmacy/dispensing/${prescriptionId}`, { signal }), 'Dispense worksheet');
  },

  async dispense(request: DispenseRequest): Promise<DispenseWorksheet> {
    return unwrap(await apiClient.post<ApiResponse<DispenseWorksheet>>('/pharmacy/dispensing', request), 'Dispense result');
  },
};
