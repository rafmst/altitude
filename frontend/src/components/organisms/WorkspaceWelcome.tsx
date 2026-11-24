import { Button } from "../atoms/Button";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowUpRight } from "../atoms/AppIcons";
import { AltitudeLogo } from "../atoms/AltitudeLogo";
import { playWelcomeSound } from "../../lib/welcomeSound";

export function WorkspaceWelcome({
  name,
  sound,
  onComplete,
}: {
  name: string;
  sound: boolean;
  onComplete: () => void;
}) {
  const [leaving, setLeaving] = useState(false);
  const played = useRef(false);
  const complete = useRef(onComplete);
  complete.current = onComplete;
  useEffect(() => {
    if (!played.current) {
      played.current = true;
      if (sound) playWelcomeSound();
    }
    const timer = window.setTimeout(() => setLeaving(true), 2400);
    return () => clearTimeout(timer);
  }, [sound]);
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => complete.current(), 360);
    return () => clearTimeout(timer);
  }, [leaving]);
  return (
    <div
      className={"workspace-welcome" + (leaving ? " welcome-leaving" : "")}
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to your workspace"
    >
      <div className="welcome-copy" role="status" aria-live="polite">
        <div className="welcome-mark">
          <div className="welcome-confetti" aria-hidden="true">
            {Array.from({ length: 12 }, (_, index) => {
              const angle = (index / 12) * Math.PI * 2;
              const distance = index % 2 ? 78 : 102;
              const style: CSSProperties &
                Record<`--confetti-${string}`, string> = {
                "--confetti-x": `${Math.cos(angle) * distance}px`,
                "--confetti-y": `${Math.sin(angle) * distance - 12}px`,
                "--confetti-turn": `${index % 2 ? 120 : -90}deg`,
                "--confetti-color": ["#b2a0d9", "#8db9a5", "#e2bf7b"][
                  index % 3
                ],
                animationDelay: `${160 + (index % 3) * 45}ms`,
              };
              return <span key={index} style={style} />;
            })}
          </div>
          <AltitudeLogo size={40} />
        </div>
        <h1>Your workspace is ready</h1>
        <p>{name}</p>
        <Button
          variant="default"
          type="button"
          className="welcome-skip"
          autoFocus
          onClick={() => setLeaving(true)}
        >
          Enter workspace <ArrowUpRight size={14} />
        </Button>
      </div>
    </div>
  );
}
