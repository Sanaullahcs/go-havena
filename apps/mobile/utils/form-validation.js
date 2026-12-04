/**
 * Mobile form validation — aligned with frontend dashboard validators
 * (frontend/src/lib/admin/*-validation.ts) and backend Laravel rules.
 */

import { RULE_SEVERITY_KEYS } from "../constants/community-rule-categories";
import { getPhoneValidationError } from "./phone";
import { normalizeGuestPermissions } from "../constants/guest-permissions";
import i18n from "../i18n";
import { noticePlainTextError } from "./notice-text-validation";
import { composePersonName, splitPersonName } from "./person-name";
import { isScheduleEndBeforeStart, resolveEffectiveEndDate } from "./notice-schedule-window";

export const LIMITS = {
  noticeTitle: 200,
  eventTitle: 80,
  noticeBody: 5000,
  /** Resident notice & event create (mobile). */
  noticeDescription: 1000,
  noticeBodyMin: 10,
  noticeTitleMin: 3,
  location: 255,
  profileName: 50,
  guestName: 25,
  profileUnit: 50,
  communityAdminUnit: 20,
  officeAddress: 255,
  profileEmail: 255,
  profileBio: 500,
  feedPost: 2000,
  feedComment: 1000,
  businessName: 200,
  businessCategory: 60,
  businessDescription: 2000,
  listingLocation: 160,
  businessAddress: 255,
  businessPhone: 40,
  businessHours: 120,
  listingTitle: 200,
  listingTitleMin: 3,
  listingCategory: 60,
  dealTitle: 200,
  dealDiscount: 60,
  dealCategory: 60,
  dealDescription: 2000,
  dealMenuItemName: 120,
  dealMenuItemDescription: 500,
  dealMenuItemPrice: 40,
  dealMenuItemsMax: 50,
  communityName: 150,
  communityAddress: 255,
  communityDescription: 1000,
  inviteCode: 64,
  inviteUnit: 50,
  ruleTitle: 200,
  ruleCategory: 100,
  documentTitle: 200,
  documentCategory: 100,
  utilityBillMaxBytes: 10 * 1024 * 1024,
  /** Feed post image uploads — matches Laravel `image|max:5120` (KB). */
  postImageMaxBytes: 5 * 1024 * 1024,
};

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PLACEHOLDER_EMAIL_SUFFIX = "@phone.havena.local";

export function isPlaceholderEmail(email) {
  const value = String(email ?? "").trim().toLowerCase();
  return (
    !value ||
    value.endsWith(PLACEHOLDER_EMAIL_SUFFIX) ||
    value.endsWith("@guest.havena.local")
  );
}

export function formatDisplayEmail(email) {
  if (isPlaceholderEmail(email)) return null;
  return String(email ?? "").trim();
}

export function validateUserEmail(email) {
  const value = String(email ?? "").trim();
  if (!value) return i18n.t("validation.emailRequired");
  if (value.length > LIMITS.profileEmail) {
    return i18n.t("validation.maxChars", { field: i18n.t("validation.fields.email"), max: LIMITS.profileEmail });
  }
  if (!EMAIL_RE.test(value)) return i18n.t("validation.emailInvalid");
  if (isPlaceholderEmail(value)) return i18n.t("validation.emailPersonal");
  return null;
}

export function hasFieldErrors(errors) {
  return Object.values(errors).some(Boolean);
}

export function applyCharacterLimit(current, next, max) {
  const value = String(next ?? "");
  const previous = String(current ?? "");
  if (value.length <= max) return value;
  if (value.length < previous.length) return value;
  if (previous.length >= max) return previous;
  return value.slice(0, max);
}

function exceedsCharacterLimit(value, max) {
  const text = String(value ?? "");
  return text.length > max || text.trim().length > max;
}

function requiredText(value, labelKey, { min, max } = {}) {
  const trimmed = String(value ?? "").trim();
  const label = i18n.t(labelKey);
  if (!trimmed) return i18n.t("validation.required", { field: label });
  if (min != null && trimmed.length < min) {
    return i18n.t("validation.minChars", { field: label, min });
  }
  if (max != null && trimmed.length > max) {
    return i18n.t("validation.maxChars", { field: label, max });
  }
  return null;
}

/** @param {string} timeStr HH:mm */
function parseTimeMinutes(timeStr) {
  const trimmed = String(timeStr ?? "").trim();
  if (!trimmed) return null;
  const parts = trimmed.split(":");
  if (parts.length < 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

/** @param {string} dateStr YYYY-MM-DD */
/** @param {string} timeStr HH:mm */
export function compareTimes(timeStart, timeEnd) {
  if (!timeStart?.trim() || !timeEnd?.trim()) return 0;
  const startMin = parseTimeMinutes(timeStart);
  const endMin = parseTimeMinutes(timeEnd);
  if (startMin == null || endMin == null) {
    return timeStart.trim().localeCompare(timeEnd.trim());
  }
  return startMin - endMin;
}

/**
 * True when datetime A is on or after datetime B (A must be strictly before B).
 */
export function isDateTimeOnOrAfter(aDate, aTime, bDate, bTime) {
  const dayA = String(aDate ?? "").trim().slice(0, 10);
  const dayB = String(bDate ?? "").trim().slice(0, 10);
  if (!dayA || !dayB) return false;

  const timeA = String(aTime ?? "").trim().slice(0, 5);
  if (!timeA || parseTimeMinutes(timeA) == null) return false;

  const timeBRaw = String(bTime ?? "").trim();
  if (!timeBRaw) {
    return dayA >= dayB;
  }

  const timeB = timeBRaw.slice(0, 5);
  if (parseTimeMinutes(timeB) == null) return false;

  return `${dayA}T${timeA}` >= `${dayB}T${timeB}`;
}

/**
 * True when scheduled publish is on or after the notice/alert/event start
 * (publish must be strictly before start).
 */
export function isSchedulePublishAfterStart(scheduledDate, scheduledTime, startDate, startTime) {
  return isDateTimeOnOrAfter(scheduledDate, scheduledTime, startDate, startTime);
}

/**
 * @param {{ title: string, body: string, location?: string, event_date?: string, event_time?: string, event_time_end?: string }} form
 * @param {{ kind?: 'notice'|'event'|'alert', publishNow?: boolean, requireSchedule?: boolean, requireLocation?: boolean }} opts
 */
export function validateNoticeForm(form, opts = {}) {
  const errors = {};
  const kind = opts.kind ?? "notice";

  const titleErr = requiredText(
    form.title,
    kind === "event" ? "validation.fields.eventName" : "validation.fields.title",
    {
      min: LIMITS.noticeTitleMin,
      max: kind === "event" ? LIMITS.eventTitle : LIMITS.noticeTitle,
    },
  );
  if (titleErr) errors.title = titleErr;
  else if (kind === "event") {
    const plain = noticePlainTextError(form.title, i18n.t("validation.fields.eventName"), { i18n });
    if (plain) errors.title = plain;
  }

  const bodyMax = kind === "alert" ? LIMITS.noticeBody : LIMITS.noticeDescription;
  const bodyErr = requiredText(form.body, "validation.fields.description", {
    min: LIMITS.noticeBodyMin,
    max: bodyMax,
  });
  if (bodyErr) errors.body = bodyErr;

  const location = String(form.location ?? "").trim();
  if (location.length > LIMITS.location) {
    errors.location = i18n.t("validation.maxChars", { field: i18n.t("validation.fields.location"), max: LIMITS.location });
  }
  if (opts.requireLocation && !location) {
    errors.location = i18n.t("validation.locationRequired");
  } else if (kind === "event" && location) {
    const plain = noticePlainTextError(location, i18n.t("validation.fields.location"), { i18n });
    if (plain) errors.location = plain;
  }

  if (kind === "notice") {
    const allowed = new Set(["general", "maintenance", "security", "finance"]);
    const category = String(form.category ?? "").trim();
    if (!category || !allowed.has(category)) {
      errors.category = i18n.t("validation.categoryRequired");
    }
  }

  if (opts.requireSchedule) {
    if (!String(form.event_date ?? "").trim()) {
      errors.event_date = i18n.t("validation.dateRequiredSchedule");
    }
    if (kind === "event") {
      if (!resolveEffectiveEndDate(form.event_date, form.event_end_date).trim()) {
        errors.event_end_date = i18n.t("validation.endDateRequired");
      }
      if (!String(form.event_time ?? "").trim()) {
        errors.event_time = i18n.t("validation.startTimeRequiredSchedule");
      }
      if (!String(form.event_time_end ?? "").trim()) {
        errors.event_time_end = i18n.t("validation.endTimeRequiredSchedule");
      }
    } else if (kind === "notice" || kind === "alert") {
      if (!String(form.event_time ?? "").trim()) {
        errors.event_time = i18n.t("validation.startTimeRequiredSchedule");
      }
    }
  }

  const scheduledDate = String(form.scheduled_date ?? "").trim();
  const scheduledTime = String(form.scheduled_time ?? "").trim();

  if (opts.requirePublishSchedule) {
    if (!scheduledDate) {
      errors.scheduled_date = i18n.t("validation.publishDateRequired");
    }
    if (!scheduledTime) {
      errors.scheduled_time = i18n.t("validation.publishTimeRequired");
    }
  }

  if (scheduledDate && scheduledTime && !errors.scheduled_date && !errors.scheduled_time) {
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    if (scheduledDate < today) {
      errors.scheduled_date = i18n.t("validation.publishMustBeFuture");
    } else if (scheduledDate === today) {
      const schedMin = parseTimeMinutes(scheduledTime);
      const nowMin = now.getHours() * 60 + now.getMinutes();
      if (schedMin != null && schedMin < nowMin) {
        errors.scheduled_time = i18n.t("validation.publishMustBeFuture");
      }
    }

    if (
      !errors.scheduled_date &&
      !errors.scheduled_time &&
      String(form.event_date ?? "").trim() &&
      isSchedulePublishAfterStart(scheduledDate, scheduledTime, form.event_date, form.event_time)
    ) {
      errors.scheduled_time = i18n.t("validation.publishScheduleAfterStart");
    }

    const regDate = String(form.registration_deadline_date ?? "").trim();
    const regTime = String(form.registration_deadline_time ?? "").trim();
    const rsvpOn = Boolean(form.requires_rsvp ?? form.requireRsvp);
    if (
      kind === "event" &&
      rsvpOn &&
      !errors.scheduled_date &&
      !errors.scheduled_time &&
      regDate &&
      regTime &&
      isDateTimeOnOrAfter(scheduledDate, scheduledTime, regDate, regTime)
    ) {
      errors.scheduled_time = i18n.t("validation.publishScheduleAfterRegistration");
    }
  }

  const scheduleKinds = ["notice", "event", "alert"];
  if (opts.publishNow && scheduleKinds.includes(kind)) {
    const dateLabelKey =
      kind === "event"
        ? "validation.fields.startDate"
        : kind === "alert"
          ? "validation.fields.alertDate"
          : "validation.fields.startDate";
    if (!String(form.event_date ?? "").trim()) {
      errors.event_date = i18n.t("validation.required", { field: i18n.t(dateLabelKey) });
    }
    if (kind === "event") {
      if (!resolveEffectiveEndDate(form.event_date, form.event_end_date).trim()) {
        errors.event_end_date = i18n.t("validation.endDateRequired");
      }
      if (!String(form.event_time ?? "").trim()) {
        errors.event_time = i18n.t("validation.startTimeRequired");
      }
      if (!String(form.event_time_end ?? "").trim()) {
        errors.event_time_end = i18n.t("validation.endTimeRequired");
      }
    } else if (kind === "notice" || kind === "alert") {
      if (!String(form.event_time ?? "").trim()) {
        errors.event_time = i18n.t("validation.startTimeRequired");
      }
    }
  }

  const effectiveEndDate = resolveEffectiveEndDate(form.event_date, form.event_end_date);
  if (
    form.event_date?.trim() &&
    effectiveEndDate &&
    effectiveEndDate < String(form.event_date).trim().slice(0, 10)
  ) {
    errors.event_end_date = i18n.t("validation.endDateBeforeStart");
  }

  if (
    form.event_time?.trim() &&
    form.event_time_end?.trim() &&
    isScheduleEndBeforeStart(form.event_date, form.event_time, form.event_end_date, form.event_time_end)
  ) {
    errors.event_time_end = i18n.t("validation.endAfterStart");
  }

  if (
    (kind === "event" || kind === "notice" || kind === "alert") &&
    effectiveEndDate &&
    String(form.event_time_end ?? "").trim()
  ) {
    const endMin = parseTimeMinutes(form.event_time_end);
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    if (effectiveEndDate === today && endMin != null) {
      const nowMin = now.getHours() * 60 + now.getMinutes();
      if (endMin <= nowMin) {
        errors.event_time_end = i18n.t("validation.endAfterNow");
      }
    }
  }

  const registrationDate = String(form.registration_deadline_date ?? "").trim();
  const registrationTime = String(form.registration_deadline_time ?? "").trim();
  const requiresRsvp = Boolean(form.requires_rsvp ?? form.requireRsvp);

  // Registration deadline is required only when RSVP / join is enabled.
  if (kind === "event" && opts.publishNow && requiresRsvp) {
    if (!registrationDate) {
      errors.registration_deadline_date = i18n.t("validation.registrationDateRequired");
    }
    if (!registrationTime) {
      errors.registration_deadline_time = i18n.t("validation.registrationTimeRequired");
    }
  }

  if (kind === "event" && requiresRsvp && registrationDate) {
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    if (registrationDate < today) {
      errors.registration_deadline_date = i18n.t("validation.publishMustBeFuture");
    } else if (registrationDate === today && registrationTime) {
      const regMin = parseTimeMinutes(registrationTime);
      const nowMin = now.getHours() * 60 + now.getMinutes();
      if (regMin != null && regMin <= nowMin) {
        errors.registration_deadline_time = i18n.t("validation.publishMustBeFuture");
      }
    }

    if (
      !errors.registration_deadline_date &&
      !errors.registration_deadline_time &&
      registrationTime &&
      String(form.event_date ?? "").trim() &&
      String(form.event_time ?? "").trim() &&
      isDateTimeOnOrAfter(registrationDate, registrationTime, form.event_date, form.event_time)
    ) {
      errors.registration_deadline_time = i18n.t("validation.registrationBeforeStart");
    }
  }

  if (kind === "notice" && form.audience_type === "selected" && (form.recipient_user_ids?.length ?? 0) === 0) {
    errors.recipient_user_ids = i18n.t("validation.selectResident");
  }

  return errors;
}

/** Default end time to 1 hour after start (keeps publish button enableable). */
export function defaultEndTimeFromStart(startDate) {
  if (!(startDate instanceof Date) || Number.isNaN(startDate.getTime())) return null;
  return new Date(startDate.getTime() + 60 * 60 * 1000);
}

export function validateCompleteProfileForm({
  firstName: firstNameInput,
  lastName: lastNameInput,
  /** @deprecated Legacy single full-name field */
  name,
  email,
  phoneDigits,
  phoneCountry,
  bio,
  unitNumber,
  residenceType,
  officeAddress = "",
  utilityFile,
  requireUtilityFile = true,
  requireResidenceType = true,
  requireUnitNumber,
  requireOfficeAddress,
  guestMode = false,
  communityAdmin = false,
}) {
  const errors = {};
  const nameMax = LIMITS.profileName;
  const unitMax = communityAdmin ? LIMITS.communityAdminUnit : LIMITS.profileUnit;
  const officeMax = LIMITS.officeAddress;
  const unitIsRequired = requireUnitNumber ?? (!guestMode && !communityAdmin);
  const officeIsRequired = requireOfficeAddress ?? communityAdmin;

  const legacyName = String(name ?? "").trim();
  const firstName =
    String(firstNameInput ?? "").trim()
    || (legacyName ? splitPersonName(legacyName).firstName : "");
  const lastName =
    String(lastNameInput ?? "").trim()
    || (legacyName ? splitPersonName(legacyName).lastName : "");

  const firstErr = requiredText(firstName, "validation.fields.firstName", { min: 1, max: nameMax });
  if (firstErr) {
    errors.firstName =
      communityAdmin && exceedsCharacterLimit(firstName, nameMax)
        ? i18n.t("validation.communityAdminNameMax")
        : firstErr;
  }

  const lastErr = requiredText(lastName, "validation.fields.lastName", { min: 1, max: nameMax });
  if (lastErr) {
    errors.lastName =
      communityAdmin && exceedsCharacterLimit(lastName, nameMax)
        ? i18n.t("validation.communityAdminNameMax")
        : lastErr;
  }

  const combinedName = composePersonName(firstName, lastName);
  if (combinedName && communityAdmin && combinedName.length > nameMax) {
    errors.lastName = i18n.t("validation.communityAdminNameMax");
  } else if (combinedName && !communityAdmin && combinedName.length > nameMax) {
    errors.lastName = i18n.t("validation.profileNameCombinedMax", { max: nameMax });
  }

  const emailErr = validateUserEmail(email);
  if (emailErr) errors.email = emailErr;

  const digits = String(phoneDigits ?? "").trim();
  if (!digits) {
    errors.phone = i18n.t("validation.phoneRequired");
  } else {
    const phoneErr = getPhoneValidationError(digits, phoneCountry);
    if (phoneErr) errors.phone = phoneErr;
  }

  const bioText = String(bio ?? "").trim();
  if (bioText.length > LIMITS.profileBio) {
    errors.bio = i18n.t("validation.maxChars", { field: i18n.t("validation.fields.bio"), max: LIMITS.profileBio });
  }

  if (guestMode) {
    const unitText = String(unitNumber ?? "").trim();
    if (String(unitNumber ?? "").length > unitMax || unitText.length > unitMax) {
      errors.unitNumber = i18n.t("validation.maxChars", { field: i18n.t("validation.fields.unitNumber"), max: unitMax });
    }
    return errors;
  }

  if (officeIsRequired) {
    const officeErr = requiredText(officeAddress, "validation.fields.officeAddress", { max: officeMax });
    if (officeErr) {
      errors.officeAddress = exceedsCharacterLimit(officeAddress, officeMax)
        ? i18n.t("validation.communityAdminOfficeMax")
        : officeErr;
    }
  } else if (String(officeAddress ?? "").trim().length > officeMax) {
    errors.officeAddress = i18n.t("validation.communityAdminOfficeMax");
  }

  if (unitIsRequired) {
  const unitErr = requiredText(unitNumber, "validation.fields.unitNumber", { max: unitMax });
  if (unitErr) {
    errors.unitNumber = communityAdmin && exceedsCharacterLimit(unitNumber, unitMax)
      ? i18n.t("validation.communityAdminUnitMax")
      : unitErr;
  }
  }

  if (requireResidenceType && !communityAdmin) {
    if (!residenceType) {
      errors.residenceType = i18n.t("validation.residenceTypeRequired");
    } else if (!["homeowner", "tenant"].includes(residenceType)) {
      errors.residenceType = i18n.t("validation.selectResidenceType");
    }
  }

  if (requireUtilityFile) {
    if (!utilityFile?.uri) {
      errors.utilityFile = i18n.t("validation.utilityRequired");
    } else if (utilityFile.fileSize && utilityFile.fileSize > LIMITS.utilityBillMaxBytes) {
      errors.utilityFile = i18n.t("validation.fileTooBig");
    }
  } else if (utilityFile?.uri && utilityFile.fileSize && utilityFile.fileSize > LIMITS.utilityBillMaxBytes) {
    errors.utilityFile = i18n.t("validation.fileTooBig");
  }

  return errors;
}

export function validateFeedPostForm({ body, hasImage, metadataOverhead = 0 }) {
  const errors = {};
  const text = String(body ?? "").trim();
  const overhead = Math.max(0, Number(metadataOverhead) || 0);
  const maxBody = Math.max(0, LIMITS.feedPost - overhead);

  if (!text && !hasImage) {
    errors.body = i18n.t("validation.postEmpty");
  }
  if (text.length > maxBody) {
    errors.body = i18n.t("validation.maxChars", { field: i18n.t("validation.fields.post"), max: maxBody });
  }
  return errors;
}

export function validateFeedCommentForm(body) {
  const errors = {};
  const text = String(body ?? "").trim();
  if (!text) errors.body = i18n.t("validation.commentEmpty");
  else if (text.length > LIMITS.feedComment) {
    errors.body = i18n.t("validation.maxChars", { field: i18n.t("validation.fields.comment"), max: LIMITS.feedComment });
  }
  return errors;
}

export function validateBusinessForm(form, { phoneDigits, phoneCountry, isValidPhoneFn }) {
  const errors = {};

  const nameErr = requiredText(form.business, "validation.fields.businessName", { max: LIMITS.businessName });
  if (nameErr) errors.business = nameErr;

  const catErr = requiredText(form.category, "validation.fields.category", { max: LIMITS.businessCategory });
  if (catErr) errors.category = catErr;

  const addrErr = requiredText(form.address, "validation.fields.address", { max: LIMITS.businessAddress });
  if (addrErr) errors.address = addrErr;

  if (!String(phoneDigits ?? "").trim()) {
    errors.phone = i18n.t("validation.phoneRequired");
  } else if (isValidPhoneFn && !isValidPhoneFn(phoneDigits, phoneCountry)) {
    errors.phone = i18n.t("validation.phoneInvalid");
  }

  const hoursErr = requiredText(form.hours, "validation.fields.businessHours", { max: LIMITS.businessHours });
  if (hoursErr) errors.hours = hoursErr;

  const descErr = requiredText(form.description, "validation.fields.description", { max: LIMITS.businessDescription });
  if (descErr) errors.description = descErr;

  return errors;
}

/**
 * Marketplace listing titles must look like real product/service names.
 * Keep in sync with backend ListingTitle and admin listing-form-validation.
 */
export function isMeaningfulListingTitle(raw) {
  const title = String(raw ?? "").trim();
  if (!title) return false;

  const allowedPunct = new Set([
    "'",
    '"',
    "‘",
    "’",
    "“",
    "”",
    ".",
    ",",
    "(",
    ")",
    "/",
    "\\",
    "-",
    "&",
    "+",
    ":",
    "#",
    "°",
    "%",
    "×",
  ]);

  let letters = 0;
  let digits = 0;
  let noise = 0;
  let total = 0;

  for (const ch of title) {
    if (/\s/u.test(ch)) continue;
    total += 1;
    if (/\p{L}/u.test(ch)) letters += 1;
    else if (/\p{N}/u.test(ch)) digits += 1;
    else if (!allowedPunct.has(ch)) noise += 1;
  }

  if (total === 0 || letters < 1) return false;

  const alnum = letters + digits;
  if (alnum / total < 0.5) return false;
  if (noise > letters) return false;

  return true;
}

export function validateListingForm(form, { listingType }) {
  const errors = {};

  const titleRaw = String(form.title ?? "");
  const titleTrimmed = titleRaw.trim();
  if (!titleTrimmed) {
    errors.title = i18n.t("validation.required", { field: i18n.t("validation.fields.title") });
  } else if (titleTrimmed.length < LIMITS.listingTitleMin) {
    errors.title = i18n.t("validation.titleMinLength");
  } else if (
    titleRaw.length > LIMITS.listingTitle
    || titleTrimmed.length > LIMITS.listingTitle
  ) {
    errors.title = i18n.t("validation.maxChars", {
      field: i18n.t("validation.fields.title"),
      max: LIMITS.listingTitle,
    });
  } else if (!isMeaningfulListingTitle(form.title)) {
    errors.title = i18n.t("validation.titleMeaningful");
  }

  const descErr = requiredText(form.description, "validation.fields.description");
  if (descErr) errors.description = descErr;

  const priceRaw = String(form.price ?? "").trim();
  if (!priceRaw) {
    errors.price = i18n.t("validation.priceRequired");
  } else if (Number.isNaN(Number(priceRaw)) || Number(priceRaw) < 0) {
    errors.price = i18n.t("validation.priceInvalid");
  }

  const catErr = requiredText(form.category, "validation.fields.category", { max: LIMITS.listingCategory });
  if (catErr) errors.category = catErr;

  if (listingType === "item" && !form.condition) {
    errors.condition = i18n.t("validation.conditionRequired");
  }

  const loc = String(form.location ?? "").trim();
  if (loc.length > LIMITS.listingLocation) {
    errors.location = i18n.t("validation.maxChars", { field: i18n.t("validation.fields.location"), max: LIMITS.listingLocation });
  }

  if ((form.photos?.length ?? 0) > 6) {
    errors.photos = i18n.t("validation.maxPhotos");
  }

  return errors;
}

export function validateDealForm(form, { businessStatus, isAdmin = false } = {}) {
  const errors = {};

  if (!isAdmin) {
    if (businessStatus === "rejected") {
      errors.business = i18n.t("validation.businessRejected");
    } else if (businessStatus === "pending") {
      errors.business = i18n.t("validation.businessPending");
    } else if (!form.hasBusiness) {
      errors.business = i18n.t("validation.businessRequired");
    }
  } else if (!form.hasBusiness) {
    errors.business = i18n.t("validation.businessRequired");
  }

  const titleErr = requiredText(form.dealTitle, "validation.fields.dealTitle", { max: LIMITS.dealTitle });
  if (titleErr) errors.dealTitle = titleErr;

  const discountErr = requiredText(form.discountLabel, "validation.fields.discountLabel", { max: LIMITS.dealDiscount });
  if (discountErr) errors.discountLabel = discountErr;

  const categoryErr = requiredText(form.category, "validation.fields.category", { max: LIMITS.dealCategory });
  if (categoryErr) errors.category = categoryErr;

  const descErr = requiredText(form.description, "validation.fields.description", { max: LIMITS.dealDescription });
  if (descErr) errors.description = descErr;

  if (!form.hasImage) {
    errors.image = i18n.t("validation.dealImageRequired");
  }

  return errors;
}

export function validateDealMenuItem(form = {}) {
  const errors = {};

  const nameErr = requiredText(form.name, "validation.fields.menuItemName", {
    max: LIMITS.dealMenuItemName,
  });
  if (nameErr) errors.name = nameErr;

  const description = String(form.description ?? "").trim();
  if (description.length > LIMITS.dealMenuItemDescription) {
    errors.description = i18n.t("validation.maxChars", {
      field: i18n.t("validation.fields.description"),
      max: LIMITS.dealMenuItemDescription,
    });
  }

  const price = String(form.price ?? "").trim();
  if (price.length > LIMITS.dealMenuItemPrice) {
    errors.price = i18n.t("validation.maxChars", {
      field: i18n.t("validation.fields.price"),
      max: LIMITS.dealMenuItemPrice,
    });
  }

  return errors;
}

export function validateCommunityRequestForm({ communityName, address, regionId, description }) {
  const errors = {};

  const nameErr = requiredText(communityName, "validation.fields.communityName", { min: 2, max: LIMITS.communityName });
  if (nameErr) errors.communityName = nameErr;

  const addrErr = requiredText(address, "validation.fields.address", { min: 5, max: LIMITS.communityAddress });
  if (addrErr) errors.address = addrErr;

  const notes = String(description ?? "").trim();
  if (notes.length > LIMITS.communityDescription) {
    errors.description = i18n.t("validation.maxChars", {
      field: i18n.t("guests.descriptionLabel"),
      max: LIMITS.communityDescription,
    });
  }

  if (!regionId) errors.regionId = i18n.t("validation.regionRequired");

  return errors;
}

export function validateInviteCodeForm(inviteCode) {
  const errors = {};

  const codeErr = requiredText(inviteCode, "validation.fields.inviteCode", { min: 6, max: LIMITS.inviteCode });
  if (codeErr) errors.inviteCode = codeErr;

  return errors;
}

/** Guest host codes look like GST-XXXX-1234 (spaces/dashes optional while typing). */
export function validateGuestInviteCodeForm(inviteCode) {
  const errors = {};
  const raw = String(inviteCode ?? "").trim();

  if (!raw) {
    errors.inviteCode = i18n.t("validation.inviteCodeRequired");
    return errors;
  }

  if (raw.length > LIMITS.inviteCode) {
    errors.inviteCode = i18n.t("validation.maxChars", {
      field: i18n.t("validation.fields.inviteCode"),
      max: LIMITS.inviteCode,
    });
    return errors;
  }

  const compact = raw.toUpperCase().replace(/[\s-]+/g, "");
  const match = compact.match(/^GST([A-Z0-9]{4})(\d{4})$/);
  if (match) return errors;

  if (compact.startsWith("GST")) {
    errors.inviteCode = i18n.t("validation.guestInviteCodeInvalid");
    return errors;
  }

  if (compact.length < 6) {
    errors.inviteCode = i18n.t("validation.minChars", {
      field: i18n.t("validation.fields.inviteCode"),
      min: 6,
    });
  }

  return errors;
}

const INVITE_UNIT_RE = /^[A-Za-z0-9 /\\-]{1,20}$/;

export function validateInviteMemberForm({ name, email, unit, units, phoneDigits, phoneCountry }) {
  const errors = {};

  const nameErr = requiredText(name, "validation.fields.fullName", { min: 2, max: 100 });
  if (nameErr) errors.name = nameErr;

  const emailValue = String(email ?? "").trim();
  if (!emailValue) errors.email = i18n.t("validation.emailRequired");
  else if (emailValue.length > 255) errors.email = i18n.t("validation.maxChars", { field: i18n.t("validation.fields.email"), max: 255 });
  else if (!EMAIL_RE.test(emailValue)) errors.email = i18n.t("validation.emailInvalid");

  const digits = String(phoneDigits ?? "").trim();
  if (!digits) {
    errors.phone = i18n.t("validation.phoneRequired");
  } else {
    const phoneErr = getPhoneValidationError(digits, phoneCountry);
    if (phoneErr) errors.phone = phoneErr;
  }

  const unitList = (Array.isArray(units) && units.length > 0 ? units : [unit])
    .map((value) => String(value ?? "").trim())
    .filter(Boolean);
  if (unitList.length === 0) {
    errors.unit = i18n.t("validation.unitRequired");
  } else if (unitList.length > 20) {
    errors.unit = i18n.t("validation.maxUnits", { max: 20 });
  } else {
    for (const unitValue of unitList) {
      if (unitValue.length > LIMITS.inviteUnit || !INVITE_UNIT_RE.test(unitValue)) {
        errors.unit = i18n.t("validation.unitInvalid");
        break;
      }
    }
  }

  return errors;
}

export function validateCommunityRuleForm(form) {
  const errors = {};

  const titleErr = requiredText(form.title, "validation.fields.title", { max: LIMITS.ruleTitle });
  if (titleErr) errors.title = titleErr;

  const catErr = requiredText(form.category, "validation.fields.category", { max: LIMITS.ruleCategory });
  if (catErr) errors.category = catErr;

  const descErr = requiredText(form.description, "validation.fields.description");
  if (descErr) errors.description = descErr;

  if (form.severity && !RULE_SEVERITY_KEYS.includes(form.severity)) {
    errors.severity = i18n.t("validation.severityInvalid");
  }

  return errors;
}

export function validateDocumentForm(form, { hasFile }) {
  const errors = {};

  const titleErr = requiredText(form.title, "validation.fields.title", { max: LIMITS.documentTitle });
  if (titleErr) errors.title = titleErr;

  const catErr = requiredText(form.category, "validation.fields.category", { max: LIMITS.documentCategory });
  if (catErr) errors.category = catErr;

  if (!hasFile) errors.file = i18n.t("validation.fileRequired");

  return errors;
}

export const GUEST_ACCESS_MAX_YEARS = 1;

export function addCalendarYears(date, years) {
  const next = new Date(date.getTime());
  const month = next.getMonth();
  next.setFullYear(next.getFullYear() + years);
  if (next.getMonth() !== month) {
    next.setDate(0);
  }
  return next;
}

export function validateGuestInviteForm(form, { phoneCountry } = {}) {
  const errors = {};

  const nameErr = requiredText(form.guest_name, "validation.fields.guestName", { min: 2, max: LIMITS.guestName });
  if (nameErr) errors.guest_name = nameErr;

  const digits = String(form.phone_digits ?? "").trim();
  if (digits) {
    const phoneErr = getPhoneValidationError(digits, phoneCountry);
    if (phoneErr) errors.guest_phone = phoneErr;
  }

  const email = String(form.guest_email ?? "").trim();
  const emailErr = validateUserEmail(email);
  if (emailErr) errors.guest_email = emailErr;

  if (!form.starts_at) {
    errors.starts_at = i18n.t("validation.startDateRequired");
  }
  if (!form.ends_at) {
    errors.ends_at = i18n.t("validation.endDateRequired");
  }
  if (form.starts_at && form.ends_at) {
    const start = new Date(form.starts_at);
    const end = new Date(form.ends_at);
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
      if (end.getTime() <= start.getTime()) {
        errors.ends_at = i18n.t("validation.endAfterStart");
      } else if (end.getTime() > addCalendarYears(start, GUEST_ACCESS_MAX_YEARS).getTime()) {
        errors.ends_at = i18n.t("validation.guestAccessMaxDuration");
      }
    }
  }

  if (form.permissions) {
    const enabled = Object.values(normalizeGuestPermissions(form.permissions)).some(Boolean);
    if (!enabled) {
      errors.permissions = i18n.t("validation.guestPermissionRequired");
    }
  }

  return errors;
}
