"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { requestDashboardOtp, verifyDashboardOtp, type DashboardRole } from "@/lib/api/auth";
import {
  canAccessCommunityDashboard,
  getCommunityAdminNextStep,
  getToken,
  getUser,
  isCommunityAdminUser,
  setSession,
} from "@/lib/auth/session";
import { handleLoginError } from "@/lib/auth/login-error";
import { showDashboardIneligibleAlert, showOtpResendLockAlert } from "@/lib/alert";
import { ApiError } from "@/lib/api/client";
import { AuthBackLink, AuthErrorBanner } from "@/components/auth/auth-form-shell";
import { DashboardAuthCard } from "@/components/auth/dashboard-auth-card";
import { OtpVerifyStep } from "@/components/auth/otp-verify-step";
import { EmailSignInStep } from "@/components/auth/email-sign-in-step";
import { AuthLegalLinks } from "@/components/auth/auth-legal-links";
import { communityAdminOnboardingPath } from "@/lib/admin/community-admin-onboarding";
import { consumeWebHandoffIfPresent } from "@/lib/auth/web-handoff";
import { validateEmailField } from "@/lib/admin/form-validation-utils";
import { useOtpResendLockMessage } from "@/hooks/use-otp-resend-lock-message";
import { isOtpRequestRateLimitError, resolveOtpRequestLockSeconds } from "@/lib/auth/otp-send-errors";
import { setLandlordPortalLoginHint } from "@/lib/landlord-portal";

type OtpStep = "email" | "code";

const DASHBOARD_INELIGIBLE_MESSAGE =
  "You are not a Community Admin or an eligible Landlord. Please log in through the mobile app as a Resident.";
const EMAIL_NOT_FOUND_MESSAGE = "No account found with this email address.";

async function presentDashboardLoginError(
  err: unknown,
  setError: (msg: string | null) => void,
): Promise<void> {
  if (err instanceof ApiError && err.code === "DASHBOARD_NOT_ELIGIBLE") {
    setError(null);
    await showDashboardIneligibleAlert(err.message || DASHBOARD_INELIGIBLE_MESSAGE);
    return;
  }
  if (
    err instanceof ApiError &&
    (err.code === "ACCOUNT_NOT_FOUND" || err.code === "ACCOUNT_NOT_FOUND_USE_SIGNUP")
  ) {
    setError(EMAIL_NOT_FOUND_MESSAGE);
    return;
  }
  if (err instanceof ApiError && err.code === "INVALID_OTP") {
    setError(err.message || "The verification code is incorrect.");
    return;
  }
  await handleLoginError(err, setError);
}

function LoginPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const planHint = searchParams.get("plan");
  const intervalHint = searchParams.get("interval") === "year" ? "year" : "month";
  const planQuery = planHint
    ? `?plan=${encodeURIComponent(planHint)}&interval=${intervalHint}`
    : "";
  const billingReturnPath = planHint
    ? `/admin/billing?plan=${encodeURIComponent(planHint)}&interval=${intervalHint}`
    : "/admin/billing";
  const readyHomePath = (user?: { access?: { billing_exempt?: boolean } } | null) =>
    planHint && !user?.access?.billing_exempt ? billingReturnPath : "/admin";

  const [email, setEmail] = useState("");
  const [emailFocused, setEmailFocused] = useState(false);
  const [otp, setOtp] = useState("");
  const [otpStep, setOtpStep] = useState<OtpStep>("email");
  const [otpSending, setOtpSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [otpRateLimit, setOtpRateLimit] = useState<unknown>(null);
  const [extendOtpResendCooldown, setExtendOtpResendCooldown] = useState(false);
  const [otpExpiresAt, setOtpExpiresAt] = useState<string | null>(null);
  const [otpExpiresInSeconds, setOtpExpiresInSeconds] = useState<number | null>(null);
  const verifyLock = useRef(false);
  const {
    lockMessage,
    startResendLockFromError,
    clearResendLock,
  } = useOtpResendLockMessage();
  const bannerError = lockMessage ?? error;

  const emailFieldError = validateEmailField(email);
  const emailValid = !emailFieldError;
  const inlineEmailError = emailFocused && email.trim().length > 0 ? emailFieldError : null;
  const otpSendingLocked = loading || otpSending;

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const handedOff = await consumeWebHandoffIfPresent();
      if (cancelled) return;

      const token = getToken();
      if (!token) return;

      const user = getUser();
      if (!isCommunityAdminUser(user)) return;

      if (canAccessCommunityDashboard(user)) {
        router.replace(readyHomePath(user));
        return;
      }

      const step = getCommunityAdminNextStep(user);
      if (step === "ready") {
        router.replace(readyHomePath(user));
        return;
      }
      router.replace(
        handedOff && step === "complete_billing_web"
          ? billingReturnPath
          : `${communityAdminOnboardingPath(step)}${planQuery}`,
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [router, planHint, billingReturnPath, planQuery]);

  function destinationFor(role: DashboardRole, user: Parameters<typeof getCommunityAdminNextStep>[0]) {
    if (role === "community_admin") {
      const step = getCommunityAdminNextStep(user);
      if (canAccessCommunityDashboard(user) || step === "ready") return readyHomePath(user);
      return `${communityAdminOnboardingPath(step)}${planQuery}`;
    }
    if (role === "landlord") return "/landlord/dashboard";
    return "/login";
  }

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (otpSending) return;

    const fieldError = validateEmailField(email);
    if (fieldError) {
      setEmailFocused(true);
      setError(fieldError);
      return;
    }

    setError(null);
    clearResendLock();
    setOtp("");
    setOtpSending(true);
    try {
      const { rate_limit, expires_at, expires_in_seconds } = await requestDashboardOtp(email.trim());
      setOtpRateLimit(rate_limit);
      setExtendOtpResendCooldown(false);
      setOtpExpiresAt(expires_at);
      setOtpExpiresInSeconds(expires_in_seconds);
      setOtpStep("code");
    } catch (err) {
      if (isOtpRequestRateLimitError(err)) {
        setOtpRateLimit(err.rateLimit ?? null);
        setError(null);
        startResendLockFromError(err);
        if (err.code === "OTP_RESEND_LOCKED") {
          void showOtpResendLockAlert(resolveOtpRequestLockSeconds(err));
        }
        return;
      }
      clearResendLock();
      setOtpSending(false);
      await presentDashboardLoginError(err, setError);
    } finally {
      setOtpSending(false);
    }
  };

  const verifyOtp = async (code: string) => {
    if (otpSending || loading || verifyLock.current) return;
    if (code.length !== 6) {
      setError("Enter the 6-digit verification code.");
      return;
    }
    verifyLock.current = true;
    setError(null);
    clearResendLock();
    setLoading(true);
    try {
      const res = await verifyDashboardOtp(email.trim(), code);
      if (res.dashboardRole !== "community_admin" && res.dashboardRole !== "landlord") {
        verifyLock.current = false;
        setLoading(false);
        setError(null);
        await showDashboardIneligibleAlert(DASHBOARD_INELIGIBLE_MESSAGE);
        return;
      }
      setSession(res.token, res.user);
      setLandlordPortalLoginHint(res.dashboardRole === "landlord");
      router.replace(destinationFor(res.dashboardRole, res.user));
    } catch (err) {
      verifyLock.current = false;
      setLoading(false);
      if (err instanceof ApiError && err.rateLimit) {
        setOtpRateLimit(err.rateLimit);
        if (err.code === "INVALID_OTP" || err.code === "OTP_VERIFY_LOCKED") {
          setExtendOtpResendCooldown(true);
        }
        if (isOtpRequestRateLimitError(err)) {
          setError(null);
          startResendLockFromError(err);
        } else {
          clearResendLock();
          setError(err.message);
        }
      } else {
        clearResendLock();
        await presentDashboardLoginError(err, setError);
      }
    }
  };

  const resendOtp = async () => {
    if (!emailValid) return;
    setError(null);
    clearResendLock();
    setOtpSending(true);
    try {
      const { rate_limit, expires_at, expires_in_seconds } = await requestDashboardOtp(email.trim());
      setExtendOtpResendCooldown(false);
      setOtpExpiresAt(expires_at);
      setOtpExpiresInSeconds(expires_in_seconds);
      return { rate_limit, expires_at, expires_in_seconds };
    } catch (err) {
      if (isOtpRequestRateLimitError(err)) {
        if (err.rateLimit) setOtpRateLimit(err.rateLimit);
        setError(null);
        startResendLockFromError(err);
        return;
      }
      if (err instanceof ApiError && (err.code?.startsWith("OTP_") ?? false)) {
        if (err.rateLimit) setOtpRateLimit(err.rateLimit);
        clearResendLock();
        setError(err.message);
        return;
      }
      clearResendLock();
      await presentDashboardLoginError(err, setError);
    } finally {
      setOtpSending(false);
    }
  };

  const registerHref = planQuery ? `/register${planQuery}` : "/register";

  return (
    <DashboardAuthCard
      title={otpStep === "code" ? "Enter your code" : "Sign in"}
      subtitle={
        otpStep === "code"
          ? "Enter the six-digit code we emailed you."
          : planHint
            ? `After you verify, we will continue with ${planHint}.`
            : "Use the email on your community admin or landlord account."
      }
      step={otpStep === "email" ? 1 : 2}
      footer={
        otpStep === "email" ? (
          <Link href={registerHref} className="font-semibold text-[#0F766E] hover:text-[#0D655E]">
            Create a community admin account
          </Link>
        ) : null
      }
    >
      {otpStep === "code" ? (
        <div className="mt-4">
          <AuthBackLink
            onClick={() => {
              setOtpStep("email");
              setOtp("");
              setOtpExpiresAt(null);
              setOtpExpiresInSeconds(null);
              setError(null);
              clearResendLock();
            }}
          >
            Back to email
          </AuthBackLink>
        </div>
      ) : null}

      {bannerError ? (
        <div className="mt-4">
          <AuthErrorBanner message={bannerError} />
        </div>
      ) : null}

      {otpStep === "email" ? (
        <EmailSignInStep
          email={email}
          onEmailChange={(value) => {
            setEmail(value);
            setError(null);
            clearResendLock();
          }}
          onFocus={() => setEmailFocused(true)}
          onBlur={() => setEmailFocused(false)}
          onSubmit={handleSendOtp}
          sending={otpSending}
          disabled={otpSendingLocked}
          error={inlineEmailError}
        />
      ) : (
        <OtpVerifyStep
          destination={email.trim()}
          otp={otp}
          onOtpChange={(value) => {
            setOtp(value);
            setError(null);
            clearResendLock();
          }}
          onVerify={verifyOtp}
          onResend={resendOtp}
          sending={otpSending}
          verifying={loading}
          error={Boolean(bannerError)}
          initialRateLimit={otpRateLimit}
          extendResendCooldown={extendOtpResendCooldown}
          expiresAt={otpExpiresAt}
          expiresInSeconds={otpExpiresInSeconds}
          allowShortCode
          onExpired={() => {
            clearResendLock();
            setError("This code has expired. Tap Resend code to get a new one.");
          }}
        />
      )}
      <AuthLegalLinks className="mt-4" />
    </DashboardAuthCard>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#f4f6fb]" />}>
      <LoginPageInner />
    </Suspense>
  );
}
