import { useState, type FormEvent } from "react";
import { ApiError, ssoApi } from "../lib/api";
import { SsoAuthLayout } from "../components/SsoAuthLayout";
import { Button, ErrorBanner, Input } from "../components/ui";

interface SsoSignUpPageProps {
  clientId: string;
  state?: string;
  onSwitchToLogin: () => void;
}

export function SsoSignUpPage({
  clientId,
  state,
  onSwitchToLogin,
}: SsoSignUpPageProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const { redirectUrl } = await ssoApi.signUp({
        clientId,
        name: name.trim(),
        email: email.trim(),
        password,
        ...(state ? { state } : {}),
      });
      const parsedRedirect = new URL(redirectUrl);
      if (
        parsedRedirect.protocol !== "https:" &&
        parsedRedirect.protocol !== "http:"
      ) {
        setError("Refused redirect to an unsafe URL scheme.");
        setSubmitting(false);
        return;
      }
      window.location.assign(parsedRedirect.toString());
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to create account. Please try again.",
      );
      setSubmitting(false);
    }
  };

  return (
    <SsoAuthLayout
      clientId={clientId}
      title="Create your account"
      subtitle={(appName) => `Sign up for an SSO account to continue to ${appName}.`}
      footer={
        <>
          Already have an account?{" "}
          <button
            type="button"
            onClick={onSwitchToLogin}
            className="font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
          >
            Sign in
          </button>
        </>
      }
    >
      {error && (
        <div className="mb-5">
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Full name"
          name="name"
          type="text"
          required
          minLength={3}
          maxLength={255}
          placeholder="Jane Doe"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
        />

        <Input
          label="Email address"
          name="email"
          type="email"
          required
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
        />

        <Input
          label="Password"
          name="password"
          type="password"
          required
          minLength={8}
          maxLength={30}
          placeholder="At least 8 characters"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
        />

        <Button type="submit" loading={submitting} className="mt-2 w-full">
          Create account &amp; continue
        </Button>
      </form>
    </SsoAuthLayout>
  );
}
