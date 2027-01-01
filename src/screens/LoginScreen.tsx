import { LoginActions } from "@/components/LoginActions";

export function LoginScreen() {
  return (
    <>
      <h1 className="auth-display">
        Push.
        <br />
        <em>Padel.</em>
      </h1>
      <LoginActions />
    </>
  );
}
