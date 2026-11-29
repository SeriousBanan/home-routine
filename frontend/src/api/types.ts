// Types mirroring the backend API contract exactly.
// IDs are string | number because the backend may use either representation.
export type Id = string | number;

export interface User {
  id: Id;
  email: string;
  display_name: string;
}

export interface AuthPayload {
  access_token: string;
  user: User;
  household: { id: Id; name: string } | null;
}

export interface RefreshResponse {
  access_token: string;
}

export interface HouseholdInfo {
  id: Id;
  name: string;
  role: string;
}

export interface Member {
  id: Id;
  display_name: string;
  role: string;
}

export interface MemberWithJoined extends Member {
  joined_at: string;
}

export interface TaskState {
  id: Id;
  room_id: Id;
  name: string;
  period_days: number;
  assigned_to: Id | null;
  assigned_name: string | null;
  active: boolean;
  last_completed_at: string | null;
  created_at: string;
  due_at: string | null;
  days_overdue: number;
  status: 'ok' | 'due';
}

export interface Room {
  id: Id;
  name: string;
  sort_order: number;
  parent_room_id: Id | null;
  tasks: TaskState[];
}

export interface BoardResponse {
  household: { id: Id; name: string };
  members: Member[];
  rooms: Room[];
}

export interface InviteInfo {
  household_id: Id;
  household_name: string;
  valid: boolean;
}

export interface CreateInviteResponse {
  id: Id;
  token: string;
  url: string;
  expires_at: string;
}

export interface InviteItem {
  id: Id;
  token: string;
  url: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
}

export interface Completion {
  id: Id;
  user_id: Id;
  user_name: string;
  completed_at: string;
}

export interface TaskDetailResponse {
  task: TaskState;
  completions: Completion[];
}

export interface AppConfig {
  vapid_public_key: string;
  app_name: string;
}

export interface NotificationSettings {
  notify_time: string;
  push_enabled: boolean;
  last_notified_date: string | null;
}

export interface JoinResponse {
  household_id: Id;
  household_name: string;
}
