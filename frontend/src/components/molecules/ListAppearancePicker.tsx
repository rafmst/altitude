import { useState } from "react";
import { Check } from "../atoms/AppIcons";
import { ListIcon } from "../atoms/ListIcon";
import {
  listIcons,
  listColors,
  normalizeIcon,
} from "../../constants/listAppearance";
export function ListAppearancePicker({
  icon: initialIcon,
  color: initialColor,
  randomize = false,
}: {
  icon: string;
  color: string;
  randomize?: boolean;
}) {
  const [icon, setIcon] = useState(() =>
    randomize
      ? listIcons[Math.floor(Math.random() * listIcons.length)][0]
      : normalizeIcon(initialIcon),
  );
  const [color, setColor] = useState(() =>
    randomize
      ? listColors[Math.floor(Math.random() * listColors.length)][1]
      : initialColor,
  );
  return (
    <div className="appearance-picker">
      <input type="hidden" name="icon" value={icon} />
      <input type="hidden" name="color" value={color} />
      <fieldset>
        <legend>Icon</legend>
        <div className="icon-grid">
          {listIcons.map(([id, name]) => (
            <button
              key={id}
              type="button"
              aria-label={name}
              aria-pressed={icon === id}
              title={name}
              onClick={() => setIcon(id)}
              className={icon === id ? "picked" : ""}
              style={
                icon === id
                  ? { backgroundColor: color + "1c", borderColor: color + "80" }
                  : undefined
              }
            >
              <ListIcon icon={id} color={color} size={21} />
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Color</legend>
        <div className="color-grid">
          {listColors.map(([name, hex]) => (
            <button
              key={hex}
              type="button"
              aria-label={name}
              aria-pressed={color.toLowerCase() === hex}
              title={name}
              onClick={() => setColor(hex)}
              className="color-swatch"
              style={{ backgroundColor: hex }}
            >
              {color.toLowerCase() === hex && <Check size={14} />}
            </button>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
