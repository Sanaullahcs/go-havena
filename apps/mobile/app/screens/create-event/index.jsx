import React, { useState, useEffect, useMemo } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Platform } from "react-native";
import { KeyboardScroll } from "../../../components/ui/keyboard-form";
import LocaleTextInput from "../../../components/ui/locale-text-input";
import { Fonts } from "../../../constants/font";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import ScreenHeader from "../../../components/layout/screen-header";
import {
  createEvent,
  submitResidentEvent,
  publishNoticeWithImage,
  uploadNoticeImage,
  uploadResidentEventImage,
} from "../../../services/notices-api";
import { useSubmitLock } from "../../../hooks/use-submit-lock";
import { useApiAction } from "../../../hooks/use-api-action";
import { useTouchedFieldErrors } from "../../../hooks/use-touched-field-errors";
import { toApiDate, toApiTime, toApiDateTime, toApiScheduleDateTime } from "../../../utils/form-datetime";
import {
  applyCharacterLimit,
  defaultEndTimeFromStart,
  hasFieldErrors,
  LIMITS,
  validateNoticeForm,
} from "../../../utils/form-validation";
import SchedulePickerField from "../../../components/forms/schedule-picker-field";
import NoticeCoverImageField from "../../../components/forms/notice-cover-image-field";
import { fetchMe } from "../../../services/profile-api";
import { getUser } from "../../../services/auth-session";
import { isCommunityAdmin } from "../../../services/community-access";
import { useTranslation } from 'react-i18next';
import { selectionChipStyles as chipTheme } from "../../../constants/selection-chip-styles";
import { buildQuickDate, buildQuickStartInHours } from "../../../utils/schedule-shortcut-helpers";
import { isScheduleEndBeforeStart } from "../../../utils/notice-schedule-window";

/**
 * Plain object — not StyleSheet. The text-metrics patch adds lineHeight inside
 * StyleSheet.create, and iOS/web then draws single-line Event Name text off-center.
 * A fixed 22px line is centered by the shell; the 3px iOS inset offsets Poppins
 * so glyphs and placeholder share the same center on every platform.
 */
const eventSingleLineText = {
  fontFamily: Fonts.regular,
  fontSize: 13,
  color: "#111827",
  height: 22,
  margin: 0,
  paddingTop: Platform.OS === "ios" ? 3 : 0,
  paddingBottom: 0,
  paddingHorizontal: 0,
  paddingVertical: 0,
  includeFontPadding: false,
  textAlignVertical: "center",
  ...(Platform.OS === "web" ? { outlineStyle: "none" } : null),
};

/**
 * Plain object for Location so the text-metrics patch cannot force overflow:visible
 * or a large lineHeight that spills past the field. Multiline + shell clipping keep
 * long addresses inside the border while the shell height grows with content.
 */
const eventLocationText = {
  fontFamily: Fonts.regular,
  fontSize: 13,
  color: "#111827",
  width: "100%",
  margin: 0,
  paddingTop: 0,
  paddingBottom: 0,
  paddingHorizontal: 0,
  paddingVertical: 0,
  includeFontPadding: false,
  textAlignVertical: "center",
  ...(Platform.OS === "web" ? { outlineStyle: "none" } : null),
};

/** Module-level — eslint react-hooks/static-components forbids creating this in render. */
function CustomToggle({ value, onValueChange }) {
  return (
    <TouchableOpacity activeOpacity={0.8} onPress={() => onValueChange(!value)}>
      <View style={[styles.toggleTrack, value && styles.toggleTrackOn]}>
        <View style={[styles.toggleThumb, value && styles.toggleThumbOn]} />
      </View>
    </TouchableOpacity>
  );
}

export default function CreateEventScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { submitting, run } = useSubmitLock();
  const { runAction } = useApiAction();
  const [isAdmin, setIsAdmin] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(null);
  const [endDate, setEndDate] = useState(null);
  const [time, setTime] = useState(null);
  const [timeEnd, setTimeEnd] = useState(null);
  const [registrationDeadlineDate, setRegistrationDeadlineDate] = useState(null);
  const [registrationDeadlineTime, setRegistrationDeadlineTime] = useState(null);
  const [location, setLocation] = useState("");
  const [capacity, setCapacity] = useState("");
  const [requireRsvp, setRequireRsvp] = useState(false);
  const [pinToTop, setPinToTop] = useState(false);
  const [scheduleLater, setScheduleLater] = useState(false);
  const [schedulePublishDate, setSchedulePublishDate] = useState(null);
  const [schedulePublishTime, setSchedulePublishTime] = useState(null);
  const [coverImage, setCoverImage] = useState(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [dateShortcut, setDateShortcut] = useState(null);
  const [timeShortcut, setTimeShortcut] = useState(null);
  const { errors, setErrors, touch, clearError, showError, validateOnSubmit } = useTouchedFieldErrors();

  const touchPublishScheduleFields = () => {
    if (!scheduleLater) return;
    touch("scheduled_date");
    touch("scheduled_time");
  };

  const applyStartTime = (start, shortcut = null) => {
    if (shortcut !== null) setTimeShortcut(shortcut);
    setTime(start);
    touch("event_time");
    clearError("event_time");
    touchPublishScheduleFields();
    if (!timeEnd || timeEnd.getTime() <= start.getTime()) {
      const nextEnd = defaultEndTimeFromStart(start);
      if (nextEnd) {
        setTimeEnd(nextEnd);
        clearError("event_time_end");
      }
    }
  };

  const syncEndDate = (startDate, currentEnd) => {
    const startKey = toApiDate(startDate);
    const endKey = toApiDate(currentEnd);
    if (!startKey) return;
    if (!endKey || endKey < startKey) {
      setEndDate(startDate);
      touch("event_end_date");
      clearError("event_end_date");
    }
  };

  const applyQuickDate = (daysFromToday, shortcut) => {
    setDateShortcut(shortcut);
    const next = buildQuickDate(daysFromToday);
    setDate(next);
    setEndDate(next);
    touch("event_date");
    touch("event_end_date");
    clearError("event_date");
    clearError("event_end_date");
    touchPublishScheduleFields();
    // Same-day quick pick should land on a still-upcoming window.
    if (daysFromToday === 0 && !time) {
      const start = new Date();
      start.setMinutes(0, 0, 0);
      start.setHours(start.getHours() + 1);
      applyStartTime(start, null);
    }
  };

  const applyQuickStartInHours = (hoursFromNow, shortcut) => {
    if (shortcut) setTimeShortcut(shortcut);
    const start = buildQuickStartInHours(hoursFromNow);
    applyStartTime(start, null);
    if (!date) {
      setDateShortcut((current) => current ?? "today");
      const d = new Date(start);
      d.setHours(12, 0, 0, 0);
      setDate(d);
      touch("event_date");
      clearError("event_date");
    }
  };

  const applyFillSchedule = () => {
    setDateShortcut("fill");
    setTimeShortcut("in1h");
    applyQuickDate(0, "fill");
    applyQuickStartInHours(1, "in1h");
  };

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const user = await fetchMe();
        if (!cancelled) setIsAdmin(isCommunityAdmin(user));
      } catch {
        const user = await getUser();
        if (!cancelled) setIsAdmin(isCommunityAdmin(user));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const formValues = useMemo(
    () => ({
      title,
      body: description,
      location,
      event_date: toApiDate(date) ?? "",
      event_end_date: toApiDate(endDate) ?? toApiDate(date) ?? "",
      event_time: toApiTime(time) ?? "",
      event_time_end: toApiTime(timeEnd) ?? "",
      requires_rsvp: requireRsvp,
      registration_deadline_date: requireRsvp
        ? toApiDate(registrationDeadlineDate) ?? ""
        : "",
      registration_deadline_time: requireRsvp
        ? toApiTime(registrationDeadlineTime) ?? ""
        : "",
      scheduled_date: scheduleLater ? toApiDate(schedulePublishDate) ?? "" : "",
      scheduled_time: scheduleLater ? toApiTime(schedulePublishTime) ?? "" : "",
    }),
    [
      title,
      description,
      location,
      date,
      endDate,
      time,
      timeEnd,
      requireRsvp,
      registrationDeadlineDate,
      registrationDeadlineTime,
      scheduleLater,
      schedulePublishDate,
      schedulePublishTime,
    ],
  );

  const validationOpts = useMemo(
    () => ({
      kind: "event",
      publishNow: true,
      requireLocation: true,
      requirePublishSchedule: scheduleLater && isAdmin,
    }),
    [scheduleLater, isAdmin],
  );

  const fieldErrorsLive = useMemo(
    () => validateNoticeForm(formValues, validationOpts),
    [formValues, validationOpts],
  );

  const canPublish = useMemo(() => !hasFieldErrors(fieldErrorsLive), [fieldErrorsLive]);

  useEffect(() => {
    if (!scheduleLater) return;
    if (fieldErrorsLive.scheduled_date || fieldErrorsLive.scheduled_time) {
      touch("scheduled_date");
      touch("scheduled_time");
    }
  }, [
    scheduleLater,
    fieldErrorsLive.scheduled_date,
    fieldErrorsLive.scheduled_time,
    touch,
  ]);

  useEffect(() => {
    if (!time || !timeEnd) return;
    const invalid = isScheduleEndBeforeStart(
      formValues.event_date,
      formValues.event_time,
      formValues.event_end_date,
      formValues.event_time_end,
    );
    setErrors((prev) => {
      if (!invalid) {
        if (!prev.event_time_end) return prev;
        const next = { ...prev };
        delete next.event_time_end;
        return next;
      }
      return { ...prev, event_time_end: t("events.endTimeAfterStart") };
    });
  }, [time, timeEnd, formValues.event_date, formValues.event_time, formValues.event_end_date, formValues.event_time_end, setErrors, t]);

  // Event Name is hard-capped in the input; never surface the max-length message/red border.
  const eventNameMaxError = t("validation.maxChars", {
    field: t("validation.fields.eventName"),
    max: LIMITS.eventTitle,
  });
  const titleFieldError = (() => {
    const err = showError("title", fieldErrorsLive);
    if (!err || err === eventNameMaxError) return null;
    return err;
  })();

  useEffect(() => {
    if (errors.title === eventNameMaxError) clearError("title");
  }, [errors.title, eventNameMaxError, clearError]);

  const handlePublish = () => {
    if (submitting || uploadingImage) return;

    const fieldErrors = validateNoticeForm(formValues, validationOpts);
    if (!validateOnSubmit(fieldErrors)) return;

    run(async () => {
      try {
        setUploadingImage(Boolean(coverImage?.uri));
        await runAction({
          action: async () => {
            const createFn = isAdmin ? createEvent : submitResidentEvent;
            const uploadImage = isAdmin ? uploadNoticeImage : uploadResidentEventImage;
            return publishNoticeWithImage(
              coverImage,
              createFn,
              {
                title: title.trim(),
                body: description.trim(),
                location: location.trim(),
                event_date: toApiDate(date),
                event_end_date: toApiDate(endDate) ?? toApiDate(date),
                event_time: toApiTime(time),
                event_time_end: toApiTime(timeEnd),
                registration_deadline_date: requireRsvp
                  ? toApiDate(registrationDeadlineDate)
                  : null,
                registration_deadline_time: requireRsvp
                  ? toApiTime(registrationDeadlineTime)
                  : null,
                event_capacity: capacity.trim() ? Number(capacity.trim()) : undefined,
                requires_rsvp: requireRsvp,
                ...(isAdmin
                  ? {
                      is_pinned: pinToTop,
                      status: scheduleLater ? "draft" : "published",
                      scheduled_at: scheduleLater
                        ? toApiScheduleDateTime(schedulePublishDate, schedulePublishTime)
                        : undefined,
                    }
                  : {}),
              },
              { uploadImage },
            );
          },
          successTitle: isAdmin ? (scheduleLater ? t('events.scheduled') : t('events.published')) : t('events.submitted'),
          successMessage: isAdmin
            ? scheduleLater
              ? t('events.eventScheduledMessage')
              : t('events.eventPublishedMessage')
            : t('events.eventSubmittedMessage'),
          errorTitle: t('events.couldNotPublish'),
          onSuccess: () => router.back(),
        });
      } finally {
        setUploadingImage(false);
      }
    });
  };

  const getFieldIcon = (type) => {
    switch (type) {
      case "calendar-outline":
        return require("../../../assets/images/black-date.png");
      case "time-outline":
        return require("../../../assets/images/black-time.png");
      case "location-outline":
        return require("../../../assets/images/black-location.png");
      default:
        return null;
    }
  };

  const renderFieldLabel = (iconName, label, required = true) => {
    const iconSource = getFieldIcon(iconName);
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {iconSource && (
          <Image source={iconSource} style={{ width: 16, height: 16 }} />
        )}
        <Text style={styles.labelText}>
          {label}
          {required ? <Text style={styles.required}> *</Text> : null}
        </Text>
      </View>
    );
  };

  const renderSingleLineInput = (inputProps, hasError) => (
    <View style={[styles.inputShell, hasError && styles.inputError]}>
      <LocaleTextInput {...inputProps} style={eventSingleLineText} />
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={["left", "right"]}>
      <ScreenHeader layout="inline" title={t('events.createEvent')} iconOnly />

      <KeyboardScroll showsVerticalScrollIndicator={false} style={styles.contentWrap}>
        <View style={styles.formWrap}>
          <Text style={styles.formLabel}>
            {t('events.title')} <Text style={styles.required}>*</Text>
          </Text>
          {renderSingleLineInput(
            {
              value: title,
              onChangeText: (value) => {
                setTitle((prev) => applyCharacterLimit(prev, value, LIMITS.eventTitle));
                touch("title");
                clearError("title");
              },
              placeholder: t("events.eventTitlePlaceholder"),
              placeholderTextColor: "rgba(10, 10, 10, 0.5)",
              maxLength: LIMITS.eventTitle,
            },
            Boolean(titleFieldError),
          )}
          {titleFieldError || title.length > 0 ? (
            <View style={styles.fieldFoot}>
              {titleFieldError ? (
                <Text style={[styles.errorText, styles.fieldFootError]}>{titleFieldError}</Text>
              ) : (
                <View style={styles.fieldFootSpacer} />
              )}
              {title.length > 0 ? (
                <Text style={styles.counter}>
                  {`${title.length}/${LIMITS.eventTitle}`}
                </Text>
              ) : null}
            </View>
          ) : null}

          <Text style={[styles.formLabel, styles.sectionGap]}>
            {t('events.description')} <Text style={styles.required}>*</Text>
          </Text>
          <LocaleTextInput
            value={description}
            onChangeText={(value) => {
              setDescription(value);
              touch("body");
              clearError("body");
            }}
            placeholder={t('events.eventDescriptionPlaceholder')}
            placeholderTextColor="rgba(10, 10, 10, 0.5)"
            style={[styles.textArea, showError("body", fieldErrorsLive) && styles.inputError]}
            multiline
            textAlignVertical="top"
            maxLength={LIMITS.noticeDescription}
          />
          {description.length > 0 ? (
            <Text style={styles.charCounter}>
              {`${description.length}/${LIMITS.noticeDescription}`}
            </Text>
          ) : null}
          {showError("body", fieldErrorsLive) ? <Text style={styles.errorText}>{showError("body", fieldErrorsLive)}</Text> : null}

          <View style={styles.sectionGap}>
            {renderFieldLabel("location-outline", t("events.location"), true)}
          </View>
          <View style={[styles.locationShell, showError("location", fieldErrorsLive) && styles.inputError]}>
            <LocaleTextInput
              value={location}
              onChangeText={(value) => {
                setLocation(value);
                touch("location");
                clearError("location");
              }}
              placeholder={t("events.locationPlaceholder")}
              placeholderTextColor="rgba(10, 10, 10, 0.5)"
              style={eventLocationText}
              multiline
              scrollEnabled={false}
              textAlignVertical="center"
              maxLength={LIMITS.location}
            />
          </View>
          {showError("location", fieldErrorsLive) ? (
            <Text style={styles.errorText}>{showError("location", fieldErrorsLive)}</Text>
          ) : null}

          <NoticeCoverImageField
            value={coverImage}
            onChange={setCoverImage}
            uploading={uploadingImage}
            chooseSource
          />

          <Text style={[styles.sectionTitle, styles.sectionGap]}>
            {t("events.eventSchedule", { defaultValue: "Event schedule" })}
          </Text>
          <Text style={styles.optionSubtitle}>
            {t("events.eventScheduleHint", {
              defaultValue:
                "When the event itself starts and ends—not when it appears in the app. It stays visible until the end date and time pass.",
            })}
          </Text>

          <View style={styles.sectionGap}>
            {renderFieldLabel("calendar-outline", t("events.startDate"), true)}
          </View>
          <View style={chipTheme.chipRow}>
            <TouchableOpacity
              style={[chipTheme.chip, dateShortcut === "today" && chipTheme.chipActive]}
              onPress={() => applyQuickDate(0, "today")}
              activeOpacity={0.85}
            >
              <Text style={[chipTheme.chipText, dateShortcut === "today" && chipTheme.chipTextActive]}>
                {t('events.today')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[chipTheme.chip, dateShortcut === "tomorrow" && chipTheme.chipActive]}
              onPress={() => applyQuickDate(1, "tomorrow")}
              activeOpacity={0.85}
            >
              <Text style={[chipTheme.chipText, dateShortcut === "tomorrow" && chipTheme.chipTextActive]}>
                {t('events.tomorrow')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[chipTheme.chip, dateShortcut === "fill" && chipTheme.chipActive]}
              onPress={applyFillSchedule}
              activeOpacity={0.85}
            >
              <Text style={[chipTheme.chipText, dateShortcut === "fill" && chipTheme.chipTextActive]}>
                {t('events.fillSchedule')}
              </Text>
            </TouchableOpacity>
          </View>
          <SchedulePickerField
            mode="date"
            value={date}
            onChange={(v) => {
              setDateShortcut(null);
              setDate(v);
              syncEndDate(v, endDate);
              touch("event_date");
              clearError("event_date");
              touchPublishScheduleFields();
            }}
            placeholder="mm/dd/yyyy"
            inputStyle={[styles.input, showError("event_date", fieldErrorsLive) && styles.inputError]}
          />
          {showError("event_date", fieldErrorsLive) ? <Text style={styles.errorText}>{showError("event_date", fieldErrorsLive)}</Text> : null}

          <View style={styles.sectionGap}>
            {renderFieldLabel("time-outline", t('events.timeFrom'), true)}
          </View>
          <View style={chipTheme.chipRow}>
            <TouchableOpacity
              style={[chipTheme.chip, timeShortcut === "now" && chipTheme.chipActive]}
              onPress={() => applyQuickStartInHours(0, "now")}
              activeOpacity={0.85}
            >
              <Text style={[chipTheme.chipText, timeShortcut === "now" && chipTheme.chipTextActive]}>
                {t('events.now')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[chipTheme.chip, timeShortcut === "in1h" && chipTheme.chipActive]}
              onPress={() => applyQuickStartInHours(1, "in1h")}
              activeOpacity={0.85}
            >
              <Text style={[chipTheme.chipText, timeShortcut === "in1h" && chipTheme.chipTextActive]}>
                {t('events.inOneHour')}
              </Text>
            </TouchableOpacity>
          </View>
          <SchedulePickerField
            mode="time"
            value={time}
            onChange={(v) => {
              setTimeShortcut(null);
              applyStartTime(v, null);
            }}
            placeholder={t('events.startTimePlaceholder')}
            inputStyle={[styles.input, showError("event_time", fieldErrorsLive) && styles.inputError]}
          />
          {showError("event_time", fieldErrorsLive) ? <Text style={styles.errorText}>{showError("event_time", fieldErrorsLive)}</Text> : null}

          <View style={styles.sectionGap}>
            {renderFieldLabel("calendar-outline", t("events.endDate"), true)}
          </View>
          <SchedulePickerField
            mode="date"
            value={endDate}
            onChange={(v) => {
              setEndDate(v);
              touch("event_end_date");
              clearError("event_end_date");
            }}
            placeholder="mm/dd/yyyy"
            inputStyle={[styles.input, showError("event_end_date", fieldErrorsLive) && styles.inputError]}
          />
          {showError("event_end_date", fieldErrorsLive) ? (
            <Text style={styles.errorText}>{showError("event_end_date", fieldErrorsLive)}</Text>
          ) : null}

          <View style={styles.sectionGap}>
            {renderFieldLabel("time-outline", t('events.timeTo'), true)}
          </View>
          <SchedulePickerField
            mode="time"
            value={timeEnd}
            onChange={(v) => {
              setTimeEnd(v);
              touch("event_time_end");
              clearError("event_time_end");
            }}
            placeholder={t('events.endTimePlaceholder')}
            inputStyle={[styles.input, showError("event_time_end", fieldErrorsLive) && styles.inputError]}
          />
          {showError("event_time_end", fieldErrorsLive) ? (
            <Text style={styles.errorText}>{showError("event_time_end", fieldErrorsLive)}</Text>
          ) : null}

          <View style={styles.sectionGap}>
            {renderFieldLabel("people-outline", t('events.capacity'), false)}
          </View>
          <LocaleTextInput
            value={capacity}
            onChangeText={(t) => setCapacity(t.replace(/[^\d]/g, ""))}
            placeholder={t('events.unlimitedIfEmpty')}
            placeholderTextColor="rgba(10, 10, 10, 0.5)"
            style={styles.input}
            keyboardType="number-pad"
            maxLength={6}
          />
          <Text style={styles.optionSubtitle}>{t('events.maxAttendeesHint')}</Text>

          <View style={[styles.optionRow, styles.sectionGap]}>
            <View style={styles.optionLeft}>
              <View style={styles.fieldLabelRow}>
                <Image
                  source={require("../../../assets/images/black-rsvp.png")}
                  style={{ width: 20, height: 20 }}
                />
                <View>
                  <Text style={styles.optionTitle}>{t('events.requireRsvp')}</Text>
                  <Text style={styles.optionSubtitle}>{t('events.trackAttendance')}</Text>
                </View>
              </View>
            </View>
            <CustomToggle
              value={requireRsvp}
              onValueChange={(v) => {
                setRequireRsvp(v);
                if (!v) {
                  setRegistrationDeadlineDate(null);
                  setRegistrationDeadlineTime(null);
                  clearError("registration_deadline_date");
                  clearError("registration_deadline_time");
                }
              }}
            />
          </View>

          {requireRsvp ? (
            <>
              <Text style={[styles.sectionTitle, styles.sectionGap]}>
                {t("events.registrationDeadline", { defaultValue: "Registration deadline" })}
              </Text>
              <Text style={styles.optionSubtitle}>
                {t("events.registrationDeadlineHint", {
                  defaultValue:
                    "Residents can join only before this date and time. The event stays visible until it ends.",
                })}
              </Text>

              <View style={styles.sectionGap}>
                {renderFieldLabel(
                  "calendar-outline",
                  t("events.registrationLastDate", { defaultValue: "Registration last date" }),
                  true,
                )}
              </View>
              <SchedulePickerField
                mode="date"
                value={registrationDeadlineDate}
                onChange={(v) => {
                  setRegistrationDeadlineDate(v);
                  touch("registration_deadline_date");
                  clearError("registration_deadline_date");
                  touchPublishScheduleFields();
                }}
                placeholder={t("events.selectDate", { defaultValue: "Select date" })}
                inputStyle={[
                  styles.input,
                  showError("registration_deadline_date", fieldErrorsLive) && styles.inputError,
                ]}
              />
              {showError("registration_deadline_date", fieldErrorsLive) ? (
                <Text style={styles.errorText}>
                  {showError("registration_deadline_date", fieldErrorsLive)}
                </Text>
              ) : null}

              <View style={styles.sectionGap}>
                {renderFieldLabel(
                  "time-outline",
                  t("events.registrationLastTime", { defaultValue: "Registration last time" }),
                  true,
                )}
              </View>
              <SchedulePickerField
                mode="time"
                value={registrationDeadlineTime}
                onChange={(v) => {
                  setRegistrationDeadlineTime(v);
                  touch("registration_deadline_time");
                  clearError("registration_deadline_time");
                  touchPublishScheduleFields();
                }}
                placeholder={t("events.selectTime", { defaultValue: "Select time" })}
                inputStyle={[
                  styles.input,
                  showError("registration_deadline_time", fieldErrorsLive) && styles.inputError,
                ]}
              />
              {showError("registration_deadline_time", fieldErrorsLive) ? (
                <Text style={styles.errorText}>
                  {showError("registration_deadline_time", fieldErrorsLive)}
                </Text>
              ) : null}
            </>
          ) : null}

          {isAdmin ? (
            <>
              <Text style={styles.adminOptionsTitle}>{t('events.adminOptions')}</Text>

              <View style={[styles.optionRow, styles.adminOptionSpacing]}>
                <View style={styles.optionLeft}>
                  <Text style={styles.optionTitle}>{t('events.pinToTop')}</Text>
                  <Text style={styles.optionSubtitle}>
                    {t('events.pinToTopDescription')}
                  </Text>
                </View>
                <CustomToggle value={pinToTop} onValueChange={setPinToTop} />
              </View>

              <View style={styles.optionRow}>
                <View style={styles.optionLeft}>
                  <Text style={styles.optionTitle}>{t('events.scheduleForLater')}</Text>
                  <Text style={styles.optionSubtitle}>
                    {t('events.publishAtSpecificTime')}
                  </Text>
                </View>
                <CustomToggle
                  value={scheduleLater}
                  onValueChange={(value) => {
                    setScheduleLater(value);
                    if (!value) {
                      setSchedulePublishDate(null);
                      setSchedulePublishTime(null);
                      clearError("scheduled_date");
                      clearError("scheduled_time");
                    }
                  }}
                />
              </View>

              {scheduleLater ? (
                <View style={styles.scheduleCard}>
                  <SchedulePickerField
                    mode="date"
                    value={schedulePublishDate}
                    onChange={(v) => {
                      setSchedulePublishDate(v);
                      touch("scheduled_date");
                      clearError("scheduled_date");
                    }}
                    placeholder={t('events.publishDate')}
                    inputStyle={[styles.input, showError("scheduled_date", fieldErrorsLive) && styles.inputError]}
                  />
                  {showError("scheduled_date", fieldErrorsLive) ? (
                    <Text style={styles.errorText}>{showError("scheduled_date", fieldErrorsLive)}</Text>
                  ) : null}
                  <SchedulePickerField
                    mode="time"
                    value={schedulePublishTime}
                    onChange={(v) => {
                      setSchedulePublishTime(v);
                      touch("scheduled_time");
                      clearError("scheduled_time");
                    }}
                    placeholder={t('events.publishTime')}
                    inputStyle={[styles.input, styles.scheduleTimeInput, showError("scheduled_time", fieldErrorsLive) && styles.inputError]}
                  />
                  {showError("scheduled_time", fieldErrorsLive) ? (
                    <Text style={styles.errorText}>{showError("scheduled_time", fieldErrorsLive)}</Text>
                  ) : null}
                </View>
              ) : null}
            </>
          ) : null}
        </View>
      </KeyboardScroll>

      <View style={styles.publishWrap}>
        <TouchableOpacity
          activeOpacity={canPublish && !submitting && !uploadingImage ? 0.85 : 1}
          style={[
            styles.publishButton,
            (submitting || uploadingImage || !canPublish) && styles.publishButtonDisabled,
          ]}
          onPress={handlePublish}
          disabled={submitting || uploadingImage || !canPublish}
        >
          {submitting || uploadingImage ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.publishButtonText}>
              {isAdmin ? (scheduleLater ? t('events.schedule') : t('events.publish')) : t('events.submitForApproval')}
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  headerWrap: {
    marginTop: 14,
    paddingBottom: 18,
    paddingHorizontal: 24,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(243, 244, 246, 1)",
  },
  titleText: {
    fontFamily: Fonts.semiBold,
    fontSize: 18,
    lineHeight: 24,
    color: "#111827",
    fontWeight: "700",
    paddingHorizontal: 4,
  },
  contentWrap: {
    flex: 1,
  },
  formWrap: {
    padding: 24,
  },
  formLabel: {
    fontFamily: Fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: "rgba(0, 0, 0, 1)",
    fontWeight: "700",
  },
  sectionTitle: {
    fontFamily: Fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: "#111827",
    fontWeight: "700",
  },
  required: {
    color: "#FF3B30",
  },
  sectionGap: {
    marginTop: 24,
  },
  fieldLabelRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  labelText: {
    fontFamily: Fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: "rgba(0, 0, 0, 1)",
    fontWeight: "700",
  },
  input: {
    marginTop: 8,
    height: 56,
    borderWidth: 2,
    borderColor: "rgba(243, 244, 246, 1)",
    borderRadius: 14,
    paddingHorizontal: 16,
    fontFamily: Fonts.regular,
    fontSize: 13,
    color: "#111827",
    backgroundColor: "rgba(249, 250, 251, 1)",
  },
  inputShell: {
    marginTop: 8,
    height: 56,
    borderWidth: 2,
    borderColor: "rgba(243, 244, 246, 1)",
    borderRadius: 14,
    paddingHorizontal: 16,
    backgroundColor: "rgba(249, 250, 251, 1)",
    justifyContent: "center",
  },
  locationShell: {
    marginTop: 8,
    minHeight: 56,
    borderWidth: 2,
    borderColor: "rgba(243, 244, 246, 1)",
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: "rgba(249, 250, 251, 1)",
    justifyContent: "center",
    overflow: "hidden",
  },
  textArea: {
    marginTop: 8,
    minHeight: 100,
    borderWidth: 2,
    borderColor: "rgba(243, 244, 246, 1)",
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingTop: 14,
    fontFamily: Fonts.regular,
    fontSize: 13,
    color: "rgba(10, 10, 10, 1)",
    backgroundColor: "rgba(249, 250, 251, 1)",
  },
  optionRow: {
    marginTop: 16,
    borderRadius: 14,
    backgroundColor: "rgba(249, 250, 251, 1)",
    paddingHorizontal: 16,
    paddingVertical: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  optionLeft: {
    flex: 1,
    paddingEnd: 12,
  },
  adminOptionsTitle: {
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: "rgba(243, 244, 246, 1)",
    fontFamily: Fonts.semiBold,
    fontSize: 11,
    lineHeight: 15,
    color: "rgba(106, 114, 130, 1)",
    letterSpacing: 0.3,
    fontWeight: "700",
  },
  adminOptionSpacing: {
    marginTop: 16,
  },
  scheduleCard: {
    marginTop: 12,
    gap: 8,
  },
  scheduleTimeInput: {
    marginTop: 8,
  },
  optionTitle: {
    fontFamily: Fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: "#111827",
    fontWeight: "700",
  },
  optionSubtitle: {
    marginTop: 1,
    fontFamily: Fonts.regular,
    fontSize: 11,
    lineHeight: 15,
    color: "rgba(74, 85, 101, 1)",
    fontWeight: "400",
  },
  toggleTrack: {
    width: 46,
    height: 24,
    borderRadius: 999,
    backgroundColor: "#D1D5DB",
    padding: 2,
    justifyContent: "center",
  },
  toggleTrackOn: {
    backgroundColor: "#67D26F",
  },
  toggleThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
  },
  toggleThumbOn: {
    alignSelf: "flex-end",
  },
  publishWrap: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 24,
  },
  publishButton: {
    height: 56,
    borderRadius: 14,
    backgroundColor: "rgba(20, 184, 166, 1)",
    alignItems: "center",
    justifyContent: "center",
  },
  publishButtonDisabled: {
    opacity: 0.45,
  },
  publishButtonText: {
    fontFamily: Fonts.bold,
    fontSize: 14,
    lineHeight: 20,
    color: "rgba(255, 255, 255, 1)",
    fontWeight: "700",
  },
  inputError: {
    borderColor: "#DC2626",
  },
  errorText: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: "#DC2626",
    marginTop: 4,
  },
  fieldFoot: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  fieldFootError: {
    flex: 1,
    marginTop: 0,
  },
  fieldFootSpacer: {
    flex: 1,
  },
  // Event Name footer counter (`styles.counter` in the title fieldFoot).
  counter: {
    fontFamily: Fonts.regular,
    fontSize: 11,
    lineHeight: 14,
    color: "rgba(100, 116, 139, 1)",
    textAlign: "right",
  },
  charCounter: {
    marginTop: 4,
    fontFamily: Fonts.regular,
    fontSize: 11,
    lineHeight: 14,
    color: "rgba(100, 116, 139, 1)",
    textAlign: "right",
  },
});
