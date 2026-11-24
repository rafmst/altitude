export type AppTheme = "light" | "dark" | "dark-sidebar";
const themes: { id: AppTheme; label: string; description: string }[] = [
  { id: "light", label: "Light", description: "Bright and simple" },
  { id: "dark", label: "Dark", description: "Softer after hours" },
  {
    id: "dark-sidebar",
    label: "Dark sidebar",
    description: "A little contrast",
  },
];
export function AppearanceSelector({
  value,
  onChange,
}: {
  value: AppTheme;
  onChange: (theme: AppTheme) => void;
}) {
  return (
    <div className="appearance-options" role="group" aria-label="Color theme">
      {themes.map((theme) => {
        const dark = theme.id === "dark";
        const darkSidebar = theme.id !== "light";
        return (
          <button
            key={theme.id}
            type="button"
            className="appearance-option"
            aria-pressed={value === theme.id}
            onClick={() => onChange(theme.id)}
          >
            <svg
              viewBox="0 0 240 148"
              aria-hidden="true"
              className="appearance-preview"
            >
              <rect
                width="240"
                height="148"
                rx="8"
                fill={dark ? "#252525" : "#fff"}
              />
              <path
                d="M8 0H68V148H8Q0 148 0 140V8Q0 0 8 0"
                fill={darkSidebar ? "#1c1c1c" : "#f5f5f4"}
              />
              <circle cx="14" cy="15" r="3" fill="#df9b95" />
              <circle cx="24" cy="15" r="3" fill="#d9c17e" />
              <circle cx="34" cy="15" r="3" fill="#96b59a" />
              <rect
                x="10"
                y="32"
                width="48"
                height="13"
                rx="3"
                fill={darkSidebar ? "#313131" : "#e5e5e2"}
              />
              <rect
                x="10"
                y="57"
                width="48"
                height="12"
                rx="3"
                fill={darkSidebar ? "#344a62" : "#e2edf8"}
              />
              {[79, 96, 113].map((y) => (
                <rect
                  key={y}
                  x="15"
                  y={y}
                  width="32"
                  height="3"
                  rx="1.5"
                  fill={darkSidebar ? "#666666" : "#cbcbc7"}
                />
              ))}
              <rect
                x="82"
                y="22"
                width="65"
                height="5"
                rx="2.5"
                fill={dark ? "#dedede" : "#666665"}
              />
              {[50, 74, 98, 122].map((y) => (
                <g key={y}>
                  <rect
                    x="82"
                    y={y}
                    width="7"
                    height="7"
                    rx="2"
                    stroke={dark ? "#666666" : "#dededb"}
                    fill="none"
                  />
                  <rect
                    x="97"
                    y={y + 2}
                    width="65"
                    height="3"
                    rx="1.5"
                    fill={dark ? "#727272" : "#d1d1cd"}
                  />
                  <rect
                    x="189"
                    y={y}
                    width="34"
                    height="8"
                    rx="3"
                    fill={dark ? "#3b3b3b" : "#eeedeb"}
                  />
                </g>
              ))}
            </svg>
            <span className="appearance-option-label">
              <strong>{theme.label}</strong>
              <span className="appearance-selected" aria-hidden="true">
                {value === theme.id ? "✓" : ""}
              </span>
            </span>
            <span className="appearance-description">{theme.description}</span>
          </button>
        );
      })}
    </div>
  );
}
