import apiClient from "./client";
import type { AuthUser } from "../types";

interface LoginResponse {
  access_token: string;
  token_type: string;
  user: AuthUser;
}

export const loginUser = async (
  email: string,
  password: string
): Promise<LoginResponse> => {
  const response = await apiClient.post<LoginResponse>(
    "/auth/login",
    { email, password }
  );

  localStorage.setItem("shiftcore_token", response.data.access_token);

  return response.data;
};