import { useCallback, useEffect, useRef, useState } from "react";
import { request } from "../../api";
import { Bell, BellDot, CircleCheck, Envelope } from "../atoms/AppIcons";
import { PopupMenu, type PopupItem } from "../molecules/PopupMenu";

type Notification = {
  id: number;
  kind: "task_completed" | "workspace_invited";
  created_at: number;
  read_at: number | null;
  workspace_name: string;
  actor_name: string | null;
  task_title: string | null;
  invitation_pending: boolean;
};

export function Notifications({ onInvitations }: { onInvitations: () => void }) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const mounted = useRef(false);
  const markingRead = useRef(false);

  const reload = useCallback(async () => {
    const current = ++sequence.current;
    try {
      const result = await request<Notification[]>("/notifications");
      if (current !== sequence.current) return;
      setNotifications(result);
      setError("");
    } catch {
      if (current === sequence.current) setError("Could not load notifications.");
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    const refresh = () => {
      if (!document.hidden && !markingRead.current) void reload();
    };
    void reload();
    const interval = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    return () => {
      mounted.current = false;
      sequence.current++;
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [reload]);

  async function select(notification: Notification) {
    if (markingRead.current) return;
    markingRead.current = true;
    sequence.current++;
    try {
      await request(`/notifications/${notification.id}`, "PATCH");
      if (!mounted.current) return;
      setNotifications((current) =>
        current.filter((item) => item.id !== notification.id),
      );
      void reload();
    } catch {
      if (mounted.current) setError("Could not mark the notification as read.");
      return;
    } finally {
      markingRead.current = false;
    }
    if (notification.invitation_pending) onInvitations();
  }

  const unreadNotifications = notifications.filter(({ read_at }) => read_at === null);
  const unread = unreadNotifications.length > 0;
  const items: PopupItem[] = unreadNotifications.map((notification) => {
    const invitation = notification.kind === "workspace_invited";
    const actor = notification.actor_name || "A workspace member";
    const message = invitation
      ? `${actor} invited you to ${notification.workspace_name}`
      : `${actor} completed “${notification.task_title}” in ${notification.workspace_name}`;
    return {
      id: String(notification.id),
      label: message,
      icon: invitation ? <Envelope size={16} /> : <CircleCheck size={16} />,
      content: (
        <span className="notification-message">
          {message}
          <small>
            {new Date(notification.created_at * 1000).toLocaleString()}
            {notification.invitation_pending && " · View invitation"}
          </small>
        </span>
      ),
      hideCheck: true,
      keepOpen: true,
      onSelect: () => void select(notification),
    };
  });

  if (error) {
    items.unshift({
      id: "retry",
      label: `${error} Retry`,
      hideCheck: true,
      keepOpen: true,
      onSelect: () => void reload(),
    });
  } else if (!items.length) {
    items.push({
      id: "status",
      label: loading ? "Loading notifications…" : "No unread notifications",
      disabled: true,
      hideCheck: true,
      onSelect: () => {},
    });
  }

  return (
    <PopupMenu
      label={unread ? "Notifications (unread)" : "Notifications"}
      className="notification-bell"
      trigger={unread ? <BellDot size={18} /> : <Bell size={18} />}
      items={items}
    />
  );
}
