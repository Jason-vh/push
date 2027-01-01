import { useState, type FormEvent } from "react";
import { useEngine } from "@/sync/react";

export function EmailSettings({ email }: { email: string | null }) {
  const engine = useEngine();
  const [value, setValue] = useState(email ?? "");
  const [saved, setSaved] = useState(email ?? "");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasChanged = value.trim().toLowerCase() !== saved;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!hasChanged || isSaving) return;
    setError(null);
    setIsSaving(true);
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: value }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not save");
      void engine.sync();
      setSaved(data.email ?? "");
      setValue(data.email ?? "");
    } catch (err) {
      setError(
        err instanceof Error && !(err instanceof TypeError)
          ? err.message
          : "Could not save. Check your connection.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="card-panel">
      <div className="panel-head">
        <h2>Email</h2>
      </div>
      <p className="help email-settings-help">Add your email to get calendar invites.</p>
      <form className="email-settings-form" onSubmit={save}>
        <input
          className="input"
          type="email"
          autoComplete="email"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="you@example.com"
          aria-label="Email"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <button type="submit" className="btn" disabled={!hasChanged || isSaving}>
          {isSaving ? "Saving…" : "Save"}
        </button>
      </form>
      {error ? <div className="error email-settings-error">{error}</div> : null}
    </section>
  );
}
