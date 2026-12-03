/** Match backend CommunityStaffService duplicate-staff copy. */
export const STAFF_ALREADY_ON_LIST_MESSAGE = "This person is already on your staff list.";

/** Normalize for case/space-insensitive duplicate email comparisons. */
export function normalizeStaffEmail(email: string): string {
  return email.trim().toLowerCase();
}

function messageLooksLikeDuplicateStaff(message: string | null | undefined): boolean {
  return /already on your staff list/i.test(message ?? "");
}

export function isDuplicateStaffEmailError(
  fields: Record<string, string>,
  err?: unknown,
): boolean {
  if (messageLooksLikeDuplicateStaff(fields.email)) return true;

  const data = (err as { response?: { data?: { message?: string; errors?: Record<string, string[]> } } })
    ?.response?.data;
  if (messageLooksLikeDuplicateStaff(data?.message)) return true;
  const emailMsgs = data?.errors?.email;
  if (Array.isArray(emailMsgs) && messageLooksLikeDuplicateStaff(emailMsgs[0])) return true;

  return false;
}

/**
 * Keep the duplicate-email block while the typed value still matches the rejected
 * address after trim + lowercasing (capitalization / padding alone does not clear it).
 */
export function staffDuplicateEmailError(
  email: string,
  blockedEmail: string | null | undefined,
): string | null {
  if (!blockedEmail) return null;
  return normalizeStaffEmail(email) === blockedEmail ? STAFF_ALREADY_ON_LIST_MESSAGE : null;
}

/** Clear the blocked email only when the normalized address actually changes. */
export function nextBlockedStaffEmail(
  email: string,
  blockedEmail: string | null | undefined,
): string | null {
  if (!blockedEmail) return null;
  return normalizeStaffEmail(email) === blockedEmail ? blockedEmail : null;
}

/** Submit stays locked while the blocked duplicate email is still entered. */
export function canSubmitStaffForm(options: {
  hasLiveFieldErrors: boolean;
  email: string;
  blockedEmail: string | null | undefined;
}): boolean {
  if (options.hasLiveFieldErrors) return false;
  return staffDuplicateEmailError(options.email, options.blockedEmail) === null;
}
