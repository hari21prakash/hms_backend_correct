import { apiClient } from './apiClient';
import type { ApiResponse } from '../types/api';
import type { AuditLogPage, NotificationPage, NotificationReadAllResult, NotificationType } from '../types/notifications';

export const notificationsService = {
  async getPage(
    page: number,
    pageSize: number,
    unreadOnly = false,
    signal?: AbortSignal,
    type?: NotificationType | '',
  ): Promise<NotificationPage> {
    const response = await apiClient.get<ApiResponse<NotificationPage>>('/notifications', {
      params: { page, pageSize, unreadOnly, type: type || undefined },
      signal,
    });
    if (!response.data.data) throw new Error('Notifications were not returned by the server.');
    return response.data.data;
  },

  async getUnreadCount(signal?: AbortSignal): Promise<number> {
    const response = await apiClient.get<ApiResponse<number>>('/notifications/unread-count', { signal });
    if (response.data.data == null) throw new Error('Unread count was not returned by the server.');
    return response.data.data;
  },

  async markAsRead(id: string, signal?: AbortSignal): Promise<unknown> {
    const response = await apiClient.post<ApiResponse<unknown>>(`/notifications/${id}/read`, undefined, { signal });
    if (!response.data.data) throw new Error('The notification could not be updated.');
    return response.data.data;
  },

  async markAllAsRead(signal?: AbortSignal): Promise<NotificationReadAllResult> {
    const response = await apiClient.post<ApiResponse<NotificationReadAllResult>>('/notifications/read-all', undefined, { signal });
    if (!response.data.data) throw new Error('The notifications could not be updated.');
    return response.data.data;
  },

  async getAuditPage(page: number, pageSize: number, search = '', entityName = '', signal?: AbortSignal): Promise<AuditLogPage> {
    const response = await apiClient.get<ApiResponse<AuditLogPage>>('/audit', {
      params: { page, pageSize, search: search || undefined, entityName: entityName || undefined },
      signal,
    });
    if (!response.data.data) throw new Error('Audit logs were not returned by the server.');
    return response.data.data;
  },
};
