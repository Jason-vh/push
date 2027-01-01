import { Link } from "wouter";
import { EmailSettings } from "@/components/EmailSettings";
import { useData } from "@/sync/react";

export function SettingsScreen() {
  const { me } = useData();
  return (
    <main className="shell">
      <div className="keen-title-row">
        <Link className="keen-back" href="/" aria-label="Back to dashboard">
          ‹
        </Link>
        <h1 className="keen-title">Settings</h1>
      </div>
      <EmailSettings email={me.email} />
    </main>
  );
}
