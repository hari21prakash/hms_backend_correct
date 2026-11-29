export type BedStatus = 'Available' | 'Occupied' | 'Reserved' | 'Maintenance';
export type WardType = 'General' | 'Icu' | 'Private' | 'Emergency' | 'Maternity' | 'Pediatric';

export const WARD_TYPES: WardType[] = ['General', 'Icu', 'Private', 'Emergency', 'Maternity', 'Pediatric'];

export interface BedOverview {
  id: string;
  bedNumber: string;
  status: BedStatus;
}

export interface RoomOverview {
  id: string;
  roomNumber: string;
  floor: number | null;
  dailyRate: number;
  beds: BedOverview[];
}

export interface WardOverview {
  id: string;
  name: string;
  code: string;
  type: WardType;
  description: string | null;
  rooms: RoomOverview[];
}

export interface CreateWardRequest {
  name: string;
  code: string;
  type: WardType;
  description?: string;
}

export interface CreateRoomRequest {
  wardId: string;
  roomNumber: string;
  floor?: number | null;
  dailyRate: number;
}

export interface CreateBedsRequest {
  roomId: string;
  bedNumber?: string;
  count: number;
}
