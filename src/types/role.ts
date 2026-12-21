export interface Role {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  /** When true, users of this role can only log in during their work hours */
  workHoursEnabled?: boolean;
  users?: UserSchema[];
}

/**
 * A work hours window (Asia/Jakarta). dayOfWeek is ISO: 1 = Senin ... 7 = Minggu.
 * When endTime <= startTime the window runs past midnight into the next day.
 */
export interface RoleWorkHourWindow {
  id?: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface RoleWorkHours {
  enabled: boolean;
  windows: RoleWorkHourWindow[];
}

import { UserSchema } from "./user";
