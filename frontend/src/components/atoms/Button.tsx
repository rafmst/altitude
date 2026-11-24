import type { ComponentPropsWithRef, CSSProperties } from "react";
import { listColors } from "../../constants/listAppearance";

export type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant?:
    | "default"
    | "ghost"
    | "branded"
    | "branded-ghost"
    | "danger"
    | "danger-ghost";
  size?: "default" | "small";
  listColor?: string;
  busy?: boolean;
};

/** Action button; form submissions must explicitly use type="submit". */
export function Button({
  variant = "default",
  size = "default",
  listColor = listColors[0][1],
  busy = false,
  disabled,
  type = "button",
  className = "",
  style,
  ...props
}: ButtonProps) {
  const buttonStyle: CSSProperties & { "--button-accent": string } = {
    "--button-accent": listColor,
    ...style,
  };
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || props["aria-busy"]}
      className={`button button-${variant} button-${size} ${className}`.trim()}
      style={buttonStyle}
    />
  );
}
