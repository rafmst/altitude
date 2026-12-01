export type TaskSort =
  | "custom"
  | "oldest"
  | "newest"
  | "az"
  | "za"
  | "status"
  | "priority"
  | "due_date";
export type ListViewSettings = {
  view_mode: "list" | "board";
  status_filter: "all" | "open" | "done";
  task_sort: TaskSort;
  sort_descending: boolean;
};
export type Status = "Backlog" | "In progress" | "Done";
export type Priority = "None" | "Low" | "Medium" | "High";
export type TaskList = Partial<ListViewSettings> & {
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
  is_owner?: boolean;
  is_shared?: boolean;
};
export type WorkspaceInvitation = {
  id: number;
  workspace_id: number;
  workspace_name: string;
  workspace_color: string;
  inviter_name: string;
  inviter_avatar: string | null;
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
  invitations?: WorkspaceInvitation[];
  lists: TaskList[];
  tasks: Task[];
};
export const statuses: Status[] = ["Backlog", "In progress", "Done"];
