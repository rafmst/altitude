export type Status = "Backlog" | "In progress" | "Done";
export type Priority = "None" | "Low" | "Medium" | "High";
export type TaskList = {
  position?: number;
  favorite_position?: number;
  id: number;
  name: string;
  description: string;
  color: string;
  icon: string;
  is_favorite: boolean;
};
export type Task = {
  parent_id?: number | null;
  position?: number;
  id: number;
  list_id: number;
  title: string;
  description: string;
  status: Status;
  priority: Priority;
  due_date: string | null;
};
export type WorkspaceInfo = {
  id: number;
  name: string;
  description: string;
  color: string;
};
export type UserProfile = {
  id: number;
  name: string;
  email: string;
  avatar?: string | null;
};
export type Workspace = {
  user?: UserProfile;
  workspace?: WorkspaceInfo | null;
  workspaces?: WorkspaceInfo[];
  lists: TaskList[];
  tasks: Task[];
};
export const statuses: Status[] = ["Backlog", "In progress", "Done"];
