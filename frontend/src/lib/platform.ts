export type AppPlatform = "android" | "ios" | "macos" | "windows" | "linux" | "other";

type PlatformInfo = {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  userAgentData?: { platform: string };
};

export function detectPlatform(info: PlatformInfo): AppPlatform {
  const agent = info.userAgent;
  const platform = info.userAgentData?.platform || info.platform;
  if (/Android/i.test(`${agent} ${platform}`)) return "android";
  if (
    /iPhone|iPad|iPod/i.test(`${agent} ${platform}`) ||
    (/Mac/i.test(platform) && info.maxTouchPoints > 1)
  ) return "ios";
  if (/Mac/i.test(`${agent} ${platform}`)) return "macos";
  if (/Win/i.test(platform) || /Windows/i.test(agent)) return "windows";
  if (/Linux/i.test(`${agent} ${platform}`)) return "linux";
  return "other";
}
