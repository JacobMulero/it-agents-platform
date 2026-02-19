export type UserRole = 'admin' | 'operator' | 'viewer';

export interface User {
  id: string;
  tenant_id: string;
  entra_id: string;
  email: string;
  display_name: string;
  role: UserRole;
  created_at: string;
}

export interface InviteUserRequest {
  email: string;
  role: UserRole;
}

export interface ChangeUserRoleRequest {
  role: UserRole;
}
