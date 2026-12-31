import { useState, type FormEvent } from "react";
import { ApiError, ssoApi } from "../lib/api";
import { SsoAuthLayout } from "../components/SsoAuthLayout";
import { Button, ErrorBanner, Input } from "../components/ui";

interface SsoLoginPageProps {
  clientId: string;
  state?: string;
  onSwitchToSignUp: () => void;
}

export function SsoLoginPage({
  clientId,
  state,
  onSwitchToSignUp,
}: SsoLoginPageProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const { redirectUrl } = await ssoApi.login({
        clientId,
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
          : "Unable to sign in. Please try again.",
      );
      setSubmitting(false);
    }
  };

  return (
    <SsoAuthLayout
      clientId={clientId}
      title="Sign in"
      subtitle={(appName) => `Continue to ${appName} with your SSO account.`}
      footer={
        <>
          Don&apos;t have an account?{" "}
          <button
            type="button"
            onClick={onSwitchToSignUp}
            className="font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
          >
            Create one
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
          minLength={1}
          maxLength={128}
          placeholder="••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />

        <Button type="submit" loading={submitting} className="mt-2 w-full">
          Sign in &amp; continue
        </Button>
      </form>
    </SsoAuthLayout>
  );
}
