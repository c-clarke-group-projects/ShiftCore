import apiClient from "./client";
import type {
  WeeklySchedule,
  LeaveRequestCreate,
  LeaveRequestResponse,
} from "../types";

export const getMySchedule = async (
  weekStart: string
): Promise<WeeklySchedule> => {
  const response = await apiClient.get<WeeklySchedule>(
    "/my-schedule/week",
    {
      params: { week_start: weekStart },
    }
  );

  return response.data;
};

export const submitLeaveRequest = async (
  request: LeaveRequestCreate
): Promise<LeaveRequestResponse> => {
  const response = await apiClient.post<LeaveRequestResponse>(
    "/leaves/",
    request
  );

  return response.data;
};