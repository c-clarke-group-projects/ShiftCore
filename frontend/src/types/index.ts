feature/SC-304-employee-self-service


 develop
export type UserRole = "admin" | "supervisor" | "staff";

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
}

export interface StaffMember {
  id: number;
feature/SC-304-employee-self-service
  full_name: string;
  email: string;
  role: UserRole;
  employee_code: string;
  role_title: string;
  is_active?: boolean;

  employee_code: string;
  full_name: string;
  email: string;
  role_title: string;
  is_active: boolean;
 develop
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
feature/SC-304-employee-self-service
  work_date?: string;
}

export interface ScheduleShift {
  work_date: string;
  shift_type_id: number;
  net_minutes: number;
  is_night: boolean;
}

export interface WeeklySchedule {
  week_start: string;
  week_end: string;
  weekly_hours: number;
  shifts: ScheduleShift[];
}

export interface LeaveRequestCreate {
  start_date: string;
  end_date: string;
  request_type: "LEAVE" | "UNAVAILABILITY";
  reason: string;
}

export interface LeaveRequestResponse {
  id: number;
  staff_id: number;
  start_date: string;
  end_date: string;
  request_type: "LEAVE" | "UNAVAILABILITY";
  reason: string;
  status: string;
}

}
develop
