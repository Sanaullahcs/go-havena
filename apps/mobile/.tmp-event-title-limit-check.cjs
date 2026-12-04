/**
 * Focused check for Create Event → Event Name 80-char hard cap UX.
 * Avoids RN/i18n import graph used by the full validation suite.
 */
const fs = require("fs");
const path = require("path");

const EVENT_TITLE_MAX = 80;
let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${message}`);
  } else {
    failed += 1;
    console.error(`  ✗ ${message}`);
  }
}

function applyCharacterLimit(current, next, max) {
  const value = String(next ?? "");
  const previous = String(current ?? "");
  if (value.length <= max) return value;
  if (value.length < previous.length) return value;
  if (previous.length >= max) return previous;
  return value.slice(0, max);
}

function requiredTextMaxError(value, max) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return "required";
  if (trimmed.length > max) return "max";
  return null;
}

/** Mirrors create-event titleFieldError filtering for max-length noise. */
function titleFieldError(showErr, maxErrorMessage) {
  if (!showErr || showErr === maxErrorMessage) return null;
  return showErr;
}

console.log("\nEvent Name character-limit UX");

const exact = "A".repeat(EVENT_TITLE_MAX);
assert(exact.length === 80, "fixture is exactly 80 characters");
assert(requiredTextMaxError(exact, EVENT_TITLE_MAX) === null, "exactly 80 has no max validation error");

const typedPast = applyCharacterLimit(exact, `${exact}X`, EVENT_TITLE_MAX);
assert(typedPast === exact, "typing past 80 is blocked");
assert(typedPast.length === 80, "hard-capped value stays at 80");

const pasted = applyCharacterLimit("Short", "B".repeat(EVENT_TITLE_MAX + 25), EVENT_TITLE_MAX);
assert(pasted.length === 80, "paste is truncated to 80");
assert(requiredTextMaxError(pasted, EVENT_TITLE_MAX) === null, "truncated paste validates cleanly");

const maxMsg = "Event name must be 80 characters or less.";
assert(titleFieldError(maxMsg, maxMsg) === null, "max-length message is suppressed in UI");
assert(titleFieldError("Event name is required.", maxMsg) === "Event name is required.", "other title errors still show");
assert(titleFieldError(null, maxMsg) === null, "no error stays empty");

const screenPath = path.join(__dirname, "app/screens/create-event/index.jsx");
const source = fs.readFileSync(screenPath, "utf8");

assert(
  source.includes("applyCharacterLimit(prev, value, LIMITS.eventTitle)") ||
    source.includes("applyCharacterLimit(title, value, LIMITS.eventTitle)"),
  "onChange uses applyCharacterLimit",
);
assert(source.includes("maxLength: LIMITS.eventTitle"), "TextInput sets maxLength to event title limit");
assert(source.includes("titleFieldError"), "UI uses titleFieldError (filters max-length noise)");
assert(!/setErrors\(\(prev\)\s*=>\s*\(\{[\s\S]*?title:\s*t\("validation\.maxChars"/.test(source), "onChange no longer sets maxChars error on overflow");
assert(
  source.includes("`${title.length}/${LIMITS.eventTitle}`") || source.includes('t("onboarding.characters"'),
  "character counter remains",
);
assert(source.includes("Boolean(titleFieldError)"), "red border tied to titleFieldError only");

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
