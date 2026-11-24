import {
  useEffect,
  useRef,
  type ReactNode,
  type ComponentType,
  type CSSProperties,
  Fragment,
} from "react";
import { ArrowRight } from "../atoms/AppIcons";
import { Button } from "../atoms/Button";

export function SettingsLayout({
  sidebarWidth,
  title,
  subtitle,
  menus,
  section,
  onSection,
  onBack,
  footer,
  children,
}: {
  sidebarWidth: number;
  title: string;
  subtitle: string;
  menus: {
    id: string;
    label: string;
    group?: string;
    icon?: ComponentType<{ size?: number }>;
  }[];
  section: string;
  onSection: (id: string) => void;
  onBack: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const previousScroll = window.scrollY;
    window.scrollTo(0, 0);
    return () => window.scrollTo(0, previousScroll);
  }, []);
  useEffect(() => {
    heading.current?.focus();
  }, [section]);
  return (
    <div
      className="settings-screen"
      style={{ "--sidebar-width": `${sidebarWidth}px` } as CSSProperties}
    >
      <aside className="settings-sidebar">
        <Button variant="ghost" className="settings-back" onClick={onBack}>
          <ArrowRight size={14} className="settings-back-arrow" />
          Back
        </Button>
        <div className="settings-identity">
          <div>
            <strong>{title}</strong>
            <span>{subtitle}</span>
          </div>
        </div>
        <nav aria-label={`${title} sections`}>
          {menus.map((menu, index) => (
            <Fragment key={menu.id}>
              {menu.group && menu.group !== menus[index - 1]?.group && (
                <div className="settings-nav-group">{menu.group}</div>
              )}
              <button
                key={menu.id}
                type="button"
                className={
                  section === menu.id ? "settings-nav active" : "settings-nav"
                }
                aria-current={section === menu.id ? "page" : undefined}
                onClick={() => onSection(menu.id)}
              >
                {menu.icon && <menu.icon size={16} />}
                {menu.label}
              </button>
            </Fragment>
          ))}
        </nav>
        {footer && <div className="settings-sidebar-footer">{footer}</div>}
      </aside>
      <main className="settings-main">
        <header className="settings-heading">
          <span>{title}</span>
          <h1 ref={heading} tabIndex={-1}>
            {menus.find((menu) => menu.id === section)?.label}
          </h1>
        </header>
        <div className="settings-content">{children}</div>
      </main>
    </div>
  );
}
