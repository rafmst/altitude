import { useEffect, useState } from "react";

export function UserAvatar({
  email = "",
  name,
  avatar,
}: {
  email?: string;
  name: string;
  avatar?: string | null;
}) {
  const [source, setSource] = useState("");
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setSource(avatar || "");
    setLoaded(false);
    async function findAvatar() {
      if (avatar || !email.trim() || !crypto.subtle) return;
      try {
        const digest = await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(email.trim().toLowerCase()),
        );
        const hash = Array.from(new Uint8Array(digest), (byte) =>
          byte.toString(16).padStart(2, "0"),
        ).join("");
        if (!cancelled)
          setSource(`https://www.gravatar.com/avatar/${hash}?s=64&d=404&r=g`);
      } catch {
        // Keep initials when hashing is unavailable in the webview.
      }
    }
    void findAvatar();
    return () => {
      cancelled = true;
    };
  }, [email, avatar]);
  return (
    <span className="avatar user-avatar" aria-hidden="true">
      {!loaded && (name.trim().charAt(0).toUpperCase() || "M")}
      {source && (
        <img
          src={source}
          alt=""
          referrerPolicy="no-referrer"
          className={loaded ? "loaded" : ""}
          onLoad={() => setLoaded(true)}
          onError={() => {
            setSource("");
            setLoaded(false);
          }}
        />
      )}
    </span>
  );
}
