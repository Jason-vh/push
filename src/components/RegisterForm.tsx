import { Link } from "wouter";
import { useState } from "react";
import { startRegistration } from "@simplewebauthn/browser";
import { isCanceledAuthDialog, postJson } from "@/lib/authRequests";
import { useEngine } from "@/sync/react";

export function RegisterForm() {
  const [name, setName] = useState("");
  const [mode, setMode] = useState<"idle" | "signup">("idle");
  const engine = useEngine();
  const [error, setError] = useState<string | null>(null);

  async function signUp() {
    const trimmed = name.trim();
    if (!trimmed || mode !== "idle") return;
    setError(null);
    setMode("signup");
    try {
      const { challengeId, options } = await postJson("/api/auth/register/options", {
        name: trimmed,
      });
      const response = await startRegistration({ optionsJSON: options });
      const { userId } = await postJson("/api/auth/register/verify", { challengeId, response });
      await engine.switchTo(userId);
      window.location.href = "/";
    } catch (err) {
      if (!isCanceledAuthDialog(err)) {
        setError(err instanceof Error ? err.message : "Could not sign up");
      }
    } finally {
      setMode("idle");
    }
  }

  return (
    <>
      <div className="auth-name-field">
        <label htmlFor="register-name">What we&apos;ll call you</label>
        <input
          id="register-name"
          type="text"
          autoComplete="name"
          autoCapitalize="words"
          autoCorrect="off"
          spellCheck={false}
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") signUp();
          }}
          placeholder="Your name"
        />
      </div>
      <div className="auth-actions">
        {error ? <div className="error auth-error">{error}</div> : null}
        <button
          type="button"
          className="btn dark full"
          onClick={signUp}
          disabled={!name.trim() || mode !== "idle"}
        >
          {mode === "signup" ? "Creating account…" : "Create account"}
        </button>
        <Link className="auth-toggle" href="/login">
          Sign in instead
        </Link>
      </div>
    </>
  );
}
