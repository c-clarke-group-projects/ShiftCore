export type UserRole = "admin" | "supervisor" | "staff";

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
}

export interface StaffMember {
  id: number;
  employee_code: string;
  full_name: string;
  email: string;
  role_title: string;
  is_active: boolean;
}

export interface ShiftType {
  id: number;
  name: string;
  start_time: string;
  end_time: string;
  break_minutes: number;
  is_night: boolean;
}

export interface CoverageRequirement {
  id: number;
  shift_type_id: number;
  required_staff: number;
}