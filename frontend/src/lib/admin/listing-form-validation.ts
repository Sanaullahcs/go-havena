import type { FieldErrors } from "@/lib/admin/form-validation-utils";

export const LIMITS = {
  listingTitle: 200,
  listingTitleMin: 3,
  listingCategory: 60,
  listingLocation: 160,
};

const TITLE_MIN_LENGTH_MESSAGE = "Title must contain at least 3 characters.";
const TITLE_MEANINGFUL_MESSAGE = "Please enter a valid and meaningful listing title.";

function requiredText(value: string, label: string, max?: number): string | null {
  const trimmed = value.trim();
  if (!trimmed) return `${label} is required.`;
  if (max != null && trimmed.length > max) return `${label} must be ${max} characters or less.`;
  return null;
}

/** Keep in sync with backend ListingTitle and mobile isMeaningfulListingTitle. */
export function isMeaningfulListingTitle(raw: string): boolean {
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

export type ListingFormLike = {
  type: string;
  title: string;
  description: string;
  price: string;
  category: string;
  condition: string;
  location: string;
};

/** Shared listing-title rules for admin + resident portal create flows. */
export function validateListingTitle(title: string): string | null {
  const titleRaw = String(title ?? "");
  const titleTrimmed = titleRaw.trim();
  if (!titleTrimmed) {
    return "Title is required.";
  }
  if (titleTrimmed.length < LIMITS.listingTitleMin) {
    return TITLE_MIN_LENGTH_MESSAGE;
  }
  if (
    titleRaw.length > LIMITS.listingTitle
    || titleTrimmed.length > LIMITS.listingTitle
  ) {
    return `Title must be ${LIMITS.listingTitle} characters or less.`;
  }
  if (!isMeaningfulListingTitle(title)) {
    return TITLE_MEANINGFUL_MESSAGE;
  }
  return null;
}

export function validateListingForm(
  form: ListingFormLike,
  opts: { photoCount: number },
): FieldErrors {
  const errors: FieldErrors = {};

  const titleErr = validateListingTitle(form.title);
  if (titleErr) errors.title = titleErr;

  const descErr = requiredText(form.description, "Description");
  if (descErr) errors.description = descErr;

  const priceRaw = form.price.trim();
  if (!priceRaw) {
    errors.price = "Price is required.";
  } else if (Number.isNaN(Number(priceRaw)) || Number(priceRaw) < 0) {
    errors.price = "Enter a valid price (0 or greater).";
  }

  const catErr = requiredText(form.category, "Category", LIMITS.listingCategory);
  if (catErr) errors.category = catErr;

  if (form.type === "for_sale" && !form.condition.trim()) {
    errors.condition = "Item condition is required.";
  }

  const loc = form.location.trim();
  if (loc.length > LIMITS.listingLocation) {
    errors.location = `Location must be ${LIMITS.listingLocation} characters or less.`;
  }

  if (opts.photoCount > 6) {
    errors.photos = "You can add up to 6 photos.";
  }

  return errors;
}
