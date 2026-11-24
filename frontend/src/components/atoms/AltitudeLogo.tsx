export function AltitudeLogo({
  className = "",
  size = 24,
}: {
  className?: string;
  size?: number;
}) {
  return (
    <img
      src="/altitude.svg?v=altitude-loop-v3"
      alt="Altitude"
      width={size}
      height={size}
      className={`altitude-logo ${className}`.trim()}
      draggable={false}
    />
  );
}
