import { useDragOrder } from "../../hooks/useDragOrder";
import { moveItem } from "../../lib/taskOrder";
import { useState, type MouseEvent } from "react";
import { ChevronDown, Star, StarFill } from "../atoms/AppIcons";
import { ListIcon } from "../atoms/ListIcon";
import type { TaskList } from "../../types";
function useCollapsed(key: string) {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(key) === "true";
    } catch {
      return false;
    }
  });
  return [
    collapsed,
    () =>
      setCollapsed((value) => {
        try {
          localStorage.setItem(key, String(!value));
        } catch {}
        return !value;
      }),
  ] as const;
}
export function SidebarLists({
  lists,
  onContextMenu,
  activeId,
  navigate,
  favorite,
  onError,
  reorder,
  reordering = false,
}: {
  lists: TaskList[];
  reorder: (ids: number[], favorite: boolean) => Promise<void>;
  reordering?: boolean;
  onContextMenu?: (list: TaskList, event: MouseEvent<HTMLDivElement>) => void;
  activeId: number;
  navigate: (id: number) => void;
  favorite: (id: number, value: boolean) => Promise<void>;
  onError: (error: unknown) => void;
}) {
  const [favoritesCollapsed, toggleFavorites] = useCollapsed(
    "altitude.favoritesCollapsed",
  );
  const [listsCollapsed, toggleLists] = useCollapsed("altitude.listsCollapsed");
  const [pending, setPending] = useState<number[]>([]);
  const ordered = [...lists].sort(
    (a, b) =>
      (a.is_favorite
        ? (a.favorite_position ?? a.position ?? a.id)
        : (a.position ?? a.id)) -
        (b.is_favorite
          ? (b.favorite_position ?? b.position ?? b.id)
          : (b.position ?? b.id)) || a.id - b.id,
  );
  const drag = useDragOrder(
    "list",
    (id, target, after) => {
      const source = lists.find((list) => list.id === id);
      const destination = lists.find((list) => list.id === target.id);
      if (
        !source ||
        !destination ||
        source.is_favorite !== destination.is_favorite
      )
        return;
      void reorder(
        moveItem(
          ordered
            .filter((list) => list.is_favorite === source.is_favorite)
            .map((list) => list.id),
          id,
          target.id,
          after,
        ),
        source.is_favorite,
      ).catch(onError);
    },
    reordering,
  );
  const favorites = ordered.filter((list) => list.is_favorite);
  function row(list: TaskList) {
    const selected = activeId === list.id;
    return (
      <div
        key={list.id}
        {...drag.itemProps(list.id)}
        onContextMenu={(event) => onContextMenu?.(list, event)}
        className={"list-nav " + (selected ? "active" : "")}
        style={
          selected
            ? {
                backgroundColor: list.color + "26",
                color: `color-mix(in srgb, ${list.color} 35%, var(--list-text-base, #111827))`,
              }
            : undefined
        }
      >
        <button
          className="list-navigation"
          aria-current={selected ? "page" : undefined}
          title="Drag to reorder · Alt + ↑/↓ to move"
          onKeyDown={(event) => {
            if (
              !event.altKey ||
              !["ArrowUp", "ArrowDown"].includes(event.key) ||
              reordering
            )
              return;
            event.preventDefault();
            const group = ordered.filter(
              (item) => item.is_favorite === list.is_favorite,
            );
            const direction = event.key === "ArrowUp" ? -1 : 1;
            const target =
              group[group.findIndex((item) => item.id === list.id) + direction];
            if (target)
              void reorder(
                moveItem(
                  group.map((item) => item.id),
                  list.id,
                  target.id,
                  direction === 1,
                ),
                list.is_favorite,
              ).catch(onError);
          }}
          onClick={() => navigate(list.id)}
        >
          <ListIcon icon={list.icon} color={list.color} />
          <span>{list.name}</span>
        </button>
        <button
          className={
            "favorite-toggle " + (list.is_favorite ? "is-favorite" : "")
          }
          aria-label={`${list.is_favorite ? "Remove" : "Add"} ${list.name} ${list.is_favorite ? "from" : "to"} favorites`}
          aria-pressed={list.is_favorite}
          disabled={pending.includes(list.id)}
          onClick={async () => {
            setPending((ids) => [...ids, list.id]);
            try {
              await favorite(list.id, !list.is_favorite);
            } catch (error) {
              onError(error);
            } finally {
              setPending((ids) => ids.filter((id) => id !== list.id));
            }
          }}
        >
          {list.is_favorite ? <StarFill size={14} /> : <Star size={14} />}
        </button>
      </div>
    );
  }
  return (
    <nav className="sidebar-lists">
      {favorites.length > 0 && (
        <section>
          <button
            className="sidebar-section-toggle"
            aria-expanded={!favoritesCollapsed}
            aria-controls="favorite-lists"
            onClick={toggleFavorites}
          >
            <ChevronDown
              size={12}
              className={favoritesCollapsed ? "section-collapsed" : ""}
            />
            Favorites
          </button>
          <div id="favorite-lists" hidden={favoritesCollapsed}>
            {favorites.map(row)}
          </div>
        </section>
      )}
      <section>
        <button
          className="sidebar-section-toggle"
          aria-expanded={!listsCollapsed}
          aria-controls="all-lists"
          onClick={toggleLists}
        >
          <ChevronDown
            size={12}
            className={listsCollapsed ? "section-collapsed" : ""}
          />
          Lists
        </button>
        <div id="all-lists" hidden={listsCollapsed}>
          {ordered.filter((list) => !list.is_favorite).map(row)}
        </div>
      </section>
    </nav>
  );
}
