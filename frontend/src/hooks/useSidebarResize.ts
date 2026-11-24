import { useEffect, useState } from "react";
const key = "altitude.sidebarWidth";
export const sidebarMin = 180,
  sidebarMax = 480;
export function useSidebarResize() {
  const [preferred, setPreferred] = useState(() => {
    try {
      const n = Number(localStorage.getItem(key));
      return Number.isFinite(n) && n >= sidebarMin
        ? Math.min(n, sidebarMax)
        : 225;
    } catch {
      return 225;
    }
  });
  const [viewport, setViewport] = useState(window.innerWidth);
  const [resizing, setResizing] = useState(false);
  const max = Math.min(sidebarMax, Math.max(sidebarMin, viewport - 320));
  const width = Math.min(preferred, max);
  useEffect(() => {
    try {
      localStorage.setItem(key, String(preferred));
    } catch {
      /* Storage can be unavailable in private webviews. */
    }
  }, [preferred]);
  useEffect(() => {
    const resize = () => setViewport(window.innerWidth);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  return {
    width,
    max,
    resizing,
    setResizing,
    setWidth: (n: number) =>
      setPreferred(Math.round(Math.max(sidebarMin, Math.min(max, n)))),
  };
}
