import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { Avatar } from "@/components/Avatar";
import { useEngine } from "@/sync/react";

export function AvatarMenu({ userId, name }: { userId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const engine = useEngine();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  async function logOut() {
    setError(null);
    try {
      // Logging out clears this device, so anything still waiting has to reach the server first.
      if (!(await engine.sync())) throw new Error("Couldn't reach the server");
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Couldn't log out");
      await engine.switchTo(null);
      window.location.href = "/";
    } catch {
      setError("Couldn't log out. Check your connection.");
    }
  }

  return (
    <div className="avatar-menu" ref={ref}>
      <button
        type="button"
        className="avatar-menu-button"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
      >
        <Avatar name={name} size={36} />
      </button>
      {open ? (
        <div className="avatar-dropdown" role="menu">
          <Link href={`/players/${userId}`} onClick={() => setOpen(false)}>
            My profile
          </Link>
          <Link href="/settings" onClick={() => setOpen(false)}>
            Settings
          </Link>
          <button type="button" onClick={logOut}>
            Log out
          </button>
          {error ? <div className="error">{error}</div> : null}
        </div>
      ) : null}
    </div>
  );
}
