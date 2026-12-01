import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Workspace } from "./types";
const base =
  (import.meta as unknown as { env: Record<string, string> }).env
    .VITE_API_URL || "/api";
let activeWorkspaceId: number | null = null;
let access: string | null = null;
let refreshPending: Promise<boolean> | null = null;
let connectionGeneration = 0;
let desktopServer: string | null = null;

export function resetConnection() {
  connectionGeneration += 1;
  access = null;
  activeWorkspaceId = null;
  refreshPending = null;
}
export async function getDesktopServer() {
  desktopServer = await invoke<string | null>("get_server_url");
  return desktopServer;
}
export async function connectDesktopServer(url: string) {
  const saved = await invoke<string>("set_server_url", { url });
  resetConnection();
  desktopServer = saved;
  return saved;
}
function workspacePreferenceKey(userId: number | undefined) {
  return desktopServer
    ? `altitude.workspace.${encodeURIComponent(desktopServer)}.${userId}`
    : `altitude.workspace.${userId}`;
}
async function transport(path: string, method: string, body?: unknown) {
  const generation = connectionGeneration;
  if (isTauri()) {
    const result = await invoke<{ status: number; body: string }>(
      "api_request",
      { path, method, body: body ?? null, access },
    );
    if (generation !== connectionGeneration)
      throw new Error("The server connection changed.");
    return new Response(result.status === 204 ? null : result.body, {
      status: result.status,
    });
  }
  return fetch(base + path, {
    method,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(access ? { Authorization: `Bearer ${access}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
async function refresh() {
  if (!refreshPending) {
    const pending = transport("/auth/refresh", "POST")
      .then(async (r) => {
        if (refreshPending !== pending) return false;
        if (!r.ok) {
          access = null;
          return false;
        }
        const data = await r.json();
        if (refreshPending !== pending) return false;
        access = data.access_token;
        return true;
      })
      .finally(() => {
        if (refreshPending === pending) refreshPending = null;
      });
    refreshPending = pending;
  }
  return refreshPending;
}
export async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
  retry = true,
): Promise<T> {
  const generation = connectionGeneration;
  const scopedPath =
    activeWorkspaceId &&
    /^\/(workspace|lists|tasks)(\/|$)/.test(path) &&
    !path.includes("?")
      ? `${path}?workspace_id=${activeWorkspaceId}`
      : path;
  const response = await transport(scopedPath, method, body);
  if (generation !== connectionGeneration)
    throw new Error("The server connection changed.");
  if (response.status === 401 && retry && !path.startsWith("/auth/")) {
    const restored = await refresh();
    if (generation !== connectionGeneration)
      throw new Error("The server connection changed.");
    if (restored) return request(scopedPath, method, body, false);
  }
  if (response.status === 401 && !path.startsWith("/auth/")) {
    access = null;
    window.dispatchEvent(new Event("altitude:session-expired"));
  }
  if (!response.ok) {
    const data = await response
      .json()
      .catch(() => ({ error: "Could not connect to the server." }));
    throw new Error(data.error || "Something went wrong.");
  }
  const data =
    response.status === 204 ? (undefined as T) : await response.json();
  if (generation !== connectionGeneration)
    throw new Error("The server connection changed.");
  return data;
}
export async function signIn(email: string, password: string) {
  const data = await request<{ access_token: string }>("/auth/login", "POST", {
    email,
    password,
  });
  access = data.access_token;
  activeWorkspaceId = null;
}
export async function registerAccount(
  name: string,
  email: string,
  password: string,
  confirm_password: string,
) {
  const data = await request<{ access_token: string }>(
    "/auth/register",
    "POST",
    { name, email, password, confirm_password },
  );
  access = data.access_token;
  activeWorkspaceId = null;
}
export async function restore() {
  return refresh();
}
export async function signOut() {
  await request("/auth/logout", "POST");
  access = null;
  activeWorkspaceId = null;
}
export async function workspace(id?: number) {
  let data = await request<Workspace>(
    id ? `/workspace?workspace_id=${id}` : "/workspace",
  );
  const key = workspacePreferenceKey(data.user?.id);
  let saved = 0;
  if (!id && !activeWorkspaceId) {
    try {
      saved = Number(localStorage.getItem(key));
    } catch {
      /* Optional preference. */
    }
  }
  if (
    saved &&
    data.workspaces?.some((workspace) => workspace.id === saved) &&
    saved !== data.workspace?.id
  )
    data = await request<Workspace>(`/workspace?workspace_id=${saved}`);
  return rememberWorkspace(data);
}
function rememberWorkspace(data: Workspace) {
  activeWorkspaceId = data.workspace?.id || null;
  try {
    const key = workspacePreferenceKey(data.user?.id);
    if (activeWorkspaceId) localStorage.setItem(key, String(activeWorkspaceId));
    else localStorage.removeItem(key);
  } catch {
    /* Optional preference. */
  }
  return data;
}
export async function deleteWorkspace(id: number, confirmationName: string) {
  const scope = activeWorkspaceId ? `?workspace_id=${activeWorkspaceId}` : "";
  const data = await request<Workspace>(`/workspaces/${id}${scope}`, "DELETE", {
    confirmation_name: confirmationName,
  });
  return rememberWorkspace(data);
}

export async function leaveWorkspace(id: number, userId: number) {
  const data = await request<Workspace>(`/workspaces/${id}/members/${userId}`, "DELETE");
  return rememberWorkspace(data);
}
