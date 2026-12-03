"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  OTP_RESEND_LOCK_SECONDS,
  otpCooldownUserMessage,
  otpResendLockUserMessage,
  otpVerifyLockUserMessage,
  type OtpLockBannerKind,
} from "@/lib/auth/otp-config";
import { ApiError } from "@/lib/api/client";
import {
  otpRequestLockKind,
  resolveOtpRequestLockSeconds,
} from "@/lib/auth/otp-send-errors";

/** @deprecated use resolveOtpRequestLockSeconds */
export function resolveOtpResendLockSeconds(err: unknown): number {
  if (err instanceof ApiError) return resolveOtpRequestLockSeconds(err);
  return OTP_RESEND_LOCK_SECONDS;
}

/**
 * Live banner countdown for OTP rate limits (cooldown / resend lock / verify lock).
 * `lockMessage` updates every second while locked; null when not locked.
 */
export function useOtpResendLockMessage() {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [lockKind, setLockKind] = useState<OtpLockBannerKind | null>(null);

  useEffect(() => {
    if (secondsLeft <= 0) return undefined;
    const timer = window.setTimeout(() => {
      setSecondsLeft((current) => (current > 0 ? current - 1 : 0));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [secondsLeft]);

  const startResendLock = useCallback(
    (seconds?: number | null, kind: OtpLockBannerKind = "resend_limit") => {
      const next = Math.max(
        0,
        Math.ceil(Number(seconds) > 0 ? Number(seconds) : OTP_RESEND_LOCK_SECONDS),
      );
      setLockKind(kind);
      setSecondsLeft(next);
    },
    [],
  );

  const clearResendLock = useCallback(() => {
    setSecondsLeft(0);
    setLockKind(null);
  }, []);

  const startResendLockFromError = useCallback(
    (err: unknown) => {
      if (!(err instanceof ApiError)) return;
      const kind = otpRequestLockKind(err.code);
      startResendLock(resolveOtpRequestLockSeconds(err), kind);
    },
    [startResendLock],
  );

  const lockMessage = useMemo(() => {
    if (secondsLeft <= 0) return null;
    const kind = lockKind ?? "cooldown";
    if (kind === "resend_limit") return otpResendLockUserMessage(secondsLeft);
    if (kind === "security") return otpVerifyLockUserMessage(secondsLeft);
    return otpCooldownUserMessage(secondsLeft);
  }, [secondsLeft, lockKind]);

  return {
    secondsLeft,
    isResendLocked: secondsLeft > 0,
    lockMessage,
    startResendLock,
    startResendLockFromError,
    clearResendLock,
  };
}
