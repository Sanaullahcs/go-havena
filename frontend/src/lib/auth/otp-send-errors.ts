import { ApiError } from "@/lib/api/client";
import {
  OTP_RESEND_LOCK_SECONDS,
  OTP_RESEND_SECONDS,
  type OtpLockBannerKind,
} from "@/lib/auth/otp-config";
import { normalizeOtpRateLimit } from "@/lib/auth/otp-rate-limit";

export function otpRequestLockKind(code: string | undefined): OtpLockBannerKind {
  if (code === "OTP_RESEND_LOCKED") return "resend_limit";
  if (code === "OTP_VERIFY_LOCKED") return "security";
  return "cooldown";
}

export function resolveOtpRequestLockSeconds(err: ApiError): number {
  const limits = normalizeOtpRateLimit(err.rateLimit);
  if (limits.retryAfterSeconds > 0) return Math.ceil(limits.retryAfterSeconds);
  const topLevel = Number(err.retryAfterSeconds ?? 0);
  if (topLevel > 0) return Math.ceil(topLevel);
  if (err.code === "OTP_COOLDOWN") return OTP_RESEND_SECONDS;
  if (err.code === "OTP_RESEND_LOCKED" || err.code === "OTP_VERIFY_LOCKED") {
    return OTP_RESEND_LOCK_SECONDS;
  }
  return OTP_RESEND_SECONDS;
}

export function isOtpRequestRateLimitError(err: unknown): err is ApiError {
  if (!(err instanceof ApiError)) return false;
  return (
    err.code === "OTP_COOLDOWN" ||
    err.code === "OTP_RESEND_LOCKED" ||
    err.code === "OTP_VERIFY_LOCKED"
  );
}