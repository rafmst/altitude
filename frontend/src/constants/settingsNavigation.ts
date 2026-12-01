import {
  Gear,
  Palette,
  Keyboard,
  Person,
  Persons,
  Envelope,
  Lock,
  LayoutCells,
  LayoutList,
  ChartColumn,
  Info,
} from "../components/atoms/AppIcons";
export function settingsMenus(workspaceName?: string, canShare = true) {
  return [
    { id: "general", label: "General", group: "Application", icon: Gear },
    {
      id: "appearance",
      label: "Appearance",
      group: "Application",
      icon: Palette,
    },
    {
      id: "shortcuts",
      label: "Keyboard shortcuts",
      group: "Application",
      icon: Keyboard,
    },
    { id: "about", label: "About the app", group: "Application", icon: Info },
    {
      id: "account",
      label: "Profile",
      group: "Account",
      icon: Person,
    },
    { id: "security", label: "Security", group: "Account", icon: Lock },
    ...(workspaceName
      ? [
          {
            id: "workspace-general",
            label: "Workspace details",
            group: "Workspace",
            icon: LayoutCells,
          },
          {
            id: "workspace-lists",
            label: "Lists",
            group: "Workspace",
            icon: LayoutList,
          },
          {
            id: "workspace-overview",
            label: "Overview",
            group: "Workspace",
            icon: ChartColumn,
          },
          {
            id: "workspace-members",
            label: "Members",
            group: "Workspace",
            icon: Persons,
          },
          ...(canShare
            ? [
                {
                  id: "workspace-sharing",
                  label: "Sharing",
                  group: "Workspace",
                  icon: Envelope,
                },
              ]
            : []),
        ]
      : []),
  ];
}
