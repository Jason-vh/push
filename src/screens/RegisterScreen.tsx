import { RegisterForm } from "@/components/RegisterForm";

export function RegisterScreen() {
  return (
    <>
      <h1 className="auth-display">
        Your.
        <br />
        <em>Name.</em>
      </h1>
      <RegisterForm />
    </>
  );
}
