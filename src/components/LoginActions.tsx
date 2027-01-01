import { Link } from "wouter";
import { useState } from "react";
import { startAuthentication } from "@simplewebauthn/browser";
import { isCanceledAuthDialog, postJson } from "@/lib/authRequests";
import { useEngine } from "@/sync/react";

export function LoginActions() {
  const [mode, setMode] = useState<"idle" | "signin">("idle");
  const engine = useEngine();
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    setError(null);
    setMode("signin");
    try {
      const { challengeId, options } = await postJson("/api/auth/login/options", {});
      const response = await startAuthentication({ optionsJSON: options });
      const { userId } = await postJson("/api/auth/login/verify", { challengeId, response });
      await engine.switchTo(userId);
      window.location.href = "/";
    } catch (err) {
      if (!isCanceledAuthDialog(err)) {
        setError(err instanceof Error ? err.message : "Could not sign in");
      }
    } finally {
      setMode("idle");
    }
  }

  return (
    <div className="auth-actions">
      {error ? <div className="error auth-error">{error}</div> : null}
      <button type="button" className="btn dark full" onClick={signIn} disabled={mode !== "idle"}>
        {mode === "signin" ? <span className="button-spinner" aria-hidden="true" /> : null}
        {mode === "signin" ? "Logging in…" : "Log in"}
      </button>
      <Link className="auth-toggle" href="/register">
        Create an account
      </Link>
    </div>
  );
}
