export const listIcons = [
  ["orbit", "Orbit"],
  ["grid", "Four circles"],
  ["stack", "Stack"],
  ["diamond", "Diamond"],
  ["flower", "Flower"],
  ["spark", "Spark"],
  ["waves", "Waves"],
  ["rings", "Rings"],
  ["offset", "Three circles"],
  ["hexagon", "Hexagon"],
  ["asterisk", "Asterisk"],
  ["spline", "Four squares diamond"],
  ["sun", "Sunburst"],
  ["prism", "Prism"],
  ["split", "Crescent moon"],
  ["facets", "Inverted triangle"],
  ["bud", "Semicircle"],
  ["lightning", "Lightning"],
  ["triangle", "Triangle"],
  ["columns", "Three vertical rectangles"],
  ["leaf", "Chevron"],
  ["smartphone", "Nested squares"],
  ["laptop", "X"],
  ["cog", "Bullet point"],
] as const;
export const listColors = [
  ["Violet", "#9271df"],
  ["Lime", "#9cbd45"],
  ["Blue", "#659bd3"],
  ["Coral", "#de7882"],
  ["Pink", "#cb61b0"],
  ["Gold", "#d4ad48"],
  ["Orange", "#e5a15f"],
  ["Teal", "#69a68d"],
  ["Cyan", "#59afbc"],
  ["Slate", "#8593a6"],
] as const;
export function normalizeIcon(icon: string) {
  return (
    (
      {
        "✳": "asterisk",
        tiles: "offset",
        petals: "offset",
        loop: "spline",
        arcs: "split",
        spiral: "split",
        cross: "facets",
        hourglass: "facets",
        "◈": "diamond",
        "❋": "flower",
        "◉": "orbit",
        "✦": "spark",
        "☀": "sun",
        "♡": "spline",
        "⚑": "prism",
      } as Record<string, string>
    )[icon] || icon
  );
}
