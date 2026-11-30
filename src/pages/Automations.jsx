import { bookingAllowsAutomation, usesSeparateDetailsReminder, separateDetailsPreview } from '../utils/bookingAutomationScope.js';
import { balanceDueISO, balanceReminderISO, BALANCE_PAYMENT_POLICY } from '../utils/balanceDueDate.js';
import { BIRTHDAY_REVIEW_NUMBER, isBirthdayBooking } from "../utils/birthdayReviewSequence.js";
import { REVIEW_AUTOMATION_NUMBERS, exclusiveReviewPlan, reviewPlanItems, reviewPlanItem, reviewPlanStopReason, reviewPlanSendISO, reviewPlanTemplate } from "../utils/reviewRequestPlan.js";
import { collisionFreeAddOnDay } from "../utils/addOnAutomationDate.js";
import { finalDetailsDueISO } from "../utils/finalDetailsDueDate.js";
import { automation37SendISO } from "../utils/automation37Schedule.js";
import { allowedAutomationRecipient } from "../utils/automationAllowlist.js";
import {
  AUTOMATION_37_TAGS,
  eventDetailsExtrasState,
  isEventDetailsExtrasReminder,
  prepareEventDetailsReminderRule,
  renderEventDetailsReminderConditions,
} from "../utils/automation37Extras.js";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { backendUrl } from "../App";
import { automationSeeds } from "../data/automationSeeds";
import { EVENT_TYPE_OPTIONS, normalizeEventType } from "../constants/eventTypes";
import { AGENT_OPTIONS, normalizeAgent } from "../constants/agents";

const STORAGE_KEY = "tscAutomationPreviewRulesV2";
const PUBLIC_SITE_BASE = (
  import.meta?.env?.VITE_PUBLIC_SITE_URL || "https://thesupremecollective.co.uk"
).replace(/\/$/, "");
const boolValue = (value) => (value === true || value === "true" ? "yes" : "no");
const dateOnly = (value) => {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value).slice(0, 10) : date.toISOString().slice(0, 10);
};
const addDays = (value, days) => {
  if (!value) return "Needs date";
  const date = new Date(`${dateOnly(value)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return "Needs date";
  date.setDate(date.getDate() + Number(days || 0));
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};
const text = (value) => String(value || "").trim();
const rowClient = (row) => text(row.clientFirstNames || row.clientName || row.bookerName || "Unnamed client");
const rowEmail = (row) => text(row.clientEmail || row.userEmail || row.clientEmails?.[0]?.email);
const rowEmails = (row) => [...new Set([
  rowEmail(row),
  ...(Array.isArray(row.clientEmails) ? row.clientEmails.map((item) => text(item?.email || item)) : []),
].map((email) => email.toLowerCase()).filter(Boolean))];
const rowRef = (row) => text(row.bookingRef || row.bookingId);
const rowDate = (row) => row.eventDateISO || row.eventDate || row.date;
const rowDj = (row) => Boolean(row.bookingDetails?.djServicesBooked || row.bookedDj || row.djBooked);
const rowPlaylist = (row) => Boolean(row.bookingDetails?.mannedPlaylist || row.bookedMannedPlaylist);
const rowWedding = (row) => normalizeEventType(row.eventType) === "Wedding" ? "Wedding" : "Non-Wedding";
const rowRole = (row) => text(row.contactRole || "direct_client");
const rowService = (row) => text(row.bookingDetails?.playlistService || (rowDj(row) ? "pro_dj" : ""));
const normalizedActIdentity = (value) => text(value).toLowerCase().replace(/[^a-z0-9]+/g, "");

const isPlainAutomationObject = (value) =>
  Boolean(value) &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  !(value instanceof Date);

const isBlankAutomationValue = (value) =>
  value == null ||
  value === "" ||
  (Array.isArray(value) && value.length === 0) ||
  (isPlainAutomationObject(value) && Object.keys(value).length === 0);

const mergeAutomationRowData = (preferred, fallback) => {
  const result = { ...(fallback || {}), ...(preferred || {}) };
  const keys = new Set([
    ...Object.keys(fallback || {}),
    ...Object.keys(preferred || {}),
  ]);

  keys.forEach((key) => {
    const preferredValue = preferred?.[key];
    const fallbackValue = fallback?.[key];

    if (
      isPlainAutomationObject(preferredValue) &&
      isPlainAutomationObject(fallbackValue)
    ) {
      result[key] = mergeAutomationRowData(preferredValue, fallbackValue);
      return;
    }

    if (Array.isArray(preferredValue) && Array.isArray(fallbackValue)) {
      result[key] =
        preferredValue.length >= fallbackValue.length
          ? preferredValue
          : fallbackValue;
      return;
    }

    if (
      isBlankAutomationValue(preferredValue) &&
      !isBlankAutomationValue(fallbackValue)
    ) {
      result[key] = fallbackValue;
    }
  });

  return result;
};

const automationRowRichness = (row) => {
  const weightedValues = [
    [rowRef(row), 8],
    [rowDate(row), 8],
    [rowEmail(row), 7],
    [rowClient(row), 5],
    [row?.contactRole, 5],
    [row?.eventType, 4],
    [row?.agent, 4],
    [row?.actTscName || row?.actName, 4],
    [row?.invoiceDueDateISO, 3],
    [row?.songSuggestionsDueDateISO, 3],
    [row?.eventSheetLink, 3],
    [row?.bookingDetails, 3],
    [row?.eventSheet, 3],
    [row?.actData, 2],
  ];

  const valueScore = weightedValues.reduce(
    (score, [value, weight]) =>
      score + (isBlankAutomationValue(value) ? 0 : weight),
    0,
  );
  const arrayScore = [
    row?.clientEmails,
    row?.assignedMusicians,
    row?.bookingMusicians,
    row?.actsSummary,
    row?.lineupComposition,
  ].reduce(
    (score, value) => score + Math.min(Array.isArray(value) ? value.length : 0, 8),
    0,
  );

  return valueScore + arrayScore;
};

const contactSelectionScore = (row) => {
  const clientEmails = Array.isArray(row?.clientEmails) ? row.clientEmails : [];
  const contactRole = text(row?.contactRole).toLowerCase();
  const hasRoleTaggedEmail = clientEmails.some(
    (entry) => isPlainAutomationObject(entry) && text(entry?.email) && text(entry?.role),
  );
  const timestamp = new Date(row?.updatedAt || row?.createdAt || 0).getTime() || 0;

  return [
    contactRole === "agent" ? 1 : 0,
    contactRole && rowEmail(row) ? 1 : 0,
    hasRoleTaggedEmail ? 1 : 0,
    rowEmails(row).length,
    text(row?.clientFirstNames || row?.clientName || row?.bookerName) ? 1 : 0,
    timestamp,
  ];
};

const compareScoreTuples = (left, right) => {
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const difference = Number(right[index] || 0) - Number(left[index] || 0);
    if (difference) return difference;
  }
  return 0;
};

const normalizeAutomationKeyPart = (value) =>
  text(value).toLowerCase().replace(/\s+/g, " ");

const automationBookingKey = (row) => {
  const bookingRef = normalizeAutomationKeyPart(row?.bookingRef);
  if (bookingRef) return `booking:${bookingRef}`;

  const sessionId = normalizeAutomationKeyPart(row?.sessionId);
  if (sessionId) return `session:${sessionId}`;

  const bookingId = normalizeAutomationKeyPart(row?.bookingId);
  if (bookingId) return `booking:${bookingId}`;

  const fallbackId = normalizeAutomationKeyPart(
    row?.sourceBookingId || row?._id,
  );
  return fallbackId ? `id:${fallbackId}` : "";
};

const consolidateAutomationRows = (sourceRows = []) => {
  const groups = new Map();

  sourceRows.forEach((row, index) => {
    const key = automationBookingKey(row) || `unidentified-${index}`;
    groups.set(key, [...(groups.get(key) || []), row]);
  });

  return [...groups.values()].map((group) => {
    const byRichness = [...group].sort((left, right) => {
      const scoreDifference =
        automationRowRichness(right) - automationRowRichness(left);
      if (scoreDifference) return scoreDifference;
      return (
        (new Date(right?.updatedAt || right?.createdAt || 0).getTime() || 0) -
        (new Date(left?.updatedAt || left?.createdAt || 0).getTime() || 0)
      );
    });
    const contactSource = [...group].sort((left, right) =>
      compareScoreTuples(contactSelectionScore(left), contactSelectionScore(right)),
    )[0];
    const merged = byRichness
      .slice(1)
      .reduce(
        (current, fallback) => mergeAutomationRowData(current, fallback),
        byRichness[0] || {},
      );
    const boardSource = group.find((row) => row?.bookingBoardItemId);

    const preferredEmail = rowEmail(contactSource);
    const mergedContactEmails = [];
    const seenEmails = new Set();
    [
      ...(Array.isArray(contactSource?.clientEmails)
        ? contactSource.clientEmails
        : []),
      ...group.flatMap((row) =>
        Array.isArray(row?.clientEmails) ? row.clientEmails : [],
      ),
    ].forEach((entry) => {
      const email = text(entry?.email || entry).toLowerCase();
      if (!email || seenEmails.has(email)) return;
      seenEmails.add(email);
      mergedContactEmails.push(
        isPlainAutomationObject(entry) ? entry : { email },
      );
    });

    return {
      ...merged,
      ...(contactSource?.contactRole
        ? { contactRole: contactSource.contactRole }
        : {}),
      ...(contactSource?.clientFirstNames
        ? { clientFirstNames: contactSource.clientFirstNames }
        : {}),
      ...(contactSource?.clientName
        ? { clientName: contactSource.clientName }
        : {}),
      ...(contactSource?.bookerName
        ? { bookerName: contactSource.bookerName }
        : {}),
      ...(preferredEmail
        ? { clientEmail: preferredEmail, userEmail: preferredEmail }
        : {}),
      ...(mergedContactEmails.length
        ? { clientEmails: mergedContactEmails }
        : {}),
      ...(boardSource
        ? {
            ...(text(boardSource.actName)
              ? { actName: text(boardSource.actName) }
              : {}),
            ...(text(boardSource.actTscName)
              ? { actTscName: text(boardSource.actTscName) }
              : {}),
            introEmailSentAt: boardSource.introEmailSentAt || null,
            introEmailSentTo: text(boardSource.introEmailSentTo),
            introEmailMessageId: text(boardSource.introEmailMessageId),
            songSuggestionsDueDateISO: text(
              boardSource.songSuggestionsDueDateISO,
            ),
            invoiceDueDateISO: text(boardSource.invoiceDueDateISO),
            paymentTermsVersion: boardSource.paymentTermsVersion,
            clientDeadlinePolicy:boardSource.clientDeadlinePolicy,
            clientDeadlineISO:boardSource.clientDeadlineISO,
            reviewRequestPlan: boardSource.reviewRequestPlan,
            importMetadata: { ...merged.importMetadata, ...boardSource.importMetadata },
            ...(boardSource.reviewRequestPlan ? { review: boardSource.review } : {}),
          }
        : {}),
      // Fail closed: one disabled copy suppresses every duplicate for the booking.
      siteAutomationsEnabled: !group.some(
        (row) => row?.siteAutomationsEnabled === false,
      ),
    };
  });
};

const CLIENT_PRICE_MULTIPLIER = 1.33;
const normalizeExtraKey = (value) => text(value).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
const formatPounds = (value) => `£${Math.round(Number(value || 0)).toLocaleString("en-GB")}`;
const bookingCounty = (row) => text(
  row?.county ||
  row?.userAddress?.county ||
  row?.eventSheet?.answers?.venue_county ||
  row?.bookingDetails?.county,
);
const canonicalCountyKey = (value) => {
  const county = normalizeExtraKey(value);
  if (["london", "central_london"].includes(county)) return "greater_london";
  return county;
};
const actCountyTravelFee = (row) => {
  const county = canonicalCountyKey(bookingCounty(row));
  if (!county) return 0;

  const actSources = [
    row?.actData,
    row?.act,
    row?.selectedAct,
    row?.actsSummary?.[0]?.actData,
    row?.actsSummary?.[0]?.act,
  ].filter(Boolean);

  for (const act of actSources) {
    const settings = act?.countyTravelSettings;
    if (settings && typeof settings === "object") {
      const match = Object.entries(settings).find(
        ([key]) => canonicalCountyKey(key) === county,
      )?.[1];
      if (match && typeof match === "object" && match.available !== false) {
        const fee = Number(match.fee || 0);
        if (fee > 0) return fee;
      }
    }

    const countyFees = act?.countyFees;
    if (countyFees && typeof countyFees === "object") {
      const match = Object.entries(countyFees).find(
        ([key]) => canonicalCountyKey(key) === county,
      )?.[1];
      const fee = Number(match || 0);
      if (fee > 0) return fee;
    }
  }

  return 0;
};
const bookedPerformerCount = (row) => {
  const lineupCount = Array.isArray(row.lineupComposition)
    ? row.lineupComposition.filter(Boolean).length
    : 0;
  if (lineupCount) return lineupCount;
  const selectedCount = Number(text(row.lineupSelected).match(/\d+/)?.[0] || 0);
  if (selectedCount) return selectedCount;
  return [...(row.assignedMusicians || []), ...(row.bookingMusicians || [])]
    .filter((member, index, members) => {
      const id = text(member?.musicianId || member?._id || member?.email || member?.name);
      return id && members.findIndex((candidate) => text(
        candidate?.musicianId || candidate?._id || candidate?.email || candidate?.name,
      ) === id) === index;
    }).length;
};
const actAddOnOptions = (row) => {
  const rawExtras = row?.actData?.extras || {};
  const entries = rawExtras instanceof Map ? [...rawExtras.entries()] : Object.entries(rawExtras);
  const extras = new Map(entries.map(([key, value]) => [normalizeExtraKey(key), {
    key: normalizeExtraKey(key),
    price: Number(value?.price || 0),
    complimentary: value?.complimentary === true,
    originalKey: key,
  }]));
  const find = (...keys) => keys.map(normalizeExtraKey).map((key) => extras.get(key)).find(Boolean);
  const lines = [];
  const used = new Set(["max_dj_hours", "background_music_playlist"]);
  const addSimple = (label, ...keys) => {
    const extra = find(...keys);
    keys.forEach((key) => used.add(normalizeExtraKey(key)));
    if (!extra || extra.complimentary || extra.price <= 0) return;
    lines.push(`- ${label}: ${formatPounds(extra.price * CLIENT_PRICE_MULTIPLIER)}`);
  };
  const addSimpleWithCountyTravel = (label, ...keys) => {
    const extra = find(...keys);
    keys.forEach((key) => used.add(normalizeExtraKey(key)));
    if (!extra || extra.complimentary || extra.price <= 0) return;
    const baseAndTravel = extra.price + actCountyTravelFee(row);
    lines.push(`- ${label}: ${formatPounds(baseAndTravel * CLIENT_PRICE_MULTIPLIER)}`);
  };
  const addSimpleWithBasePrice = (label, basePrice, ...keys) => {
    const extra = find(...keys);
    keys.forEach((key) => used.add(normalizeExtraKey(key)));
    if (!extra || extra.complimentary) return;
    lines.push(`- ${label}: ${formatPounds(basePrice * CLIENT_PRICE_MULTIPLIER)}`);
  };
  const addLineupTotal = (label, ...keys) => {
    const extra = find(...keys);
    keys.forEach((key) => used.add(normalizeExtraKey(key)));
    const performers = bookedPerformerCount(row);
    if (!extra || extra.complimentary || extra.price <= 0 || !performers) return;
    lines.push(`- ${label} (${performers}-piece): ${formatPounds(extra.price * performers * CLIENT_PRICE_MULTIPLIER)}`);
  };
  const addPerMember = (label, unit, ...keys) => {
    const extra = find(...keys);
    keys.forEach((key) => used.add(normalizeExtraKey(key)));
    if (!extra || extra.complimentary || extra.price <= 0) return;
    lines.push(`- ${label}: ${formatPounds(extra.price * CLIENT_PRICE_MULTIPLIER)} per band member${unit ? ` ${unit}` : ""}`);
  };

  addLineupTotal("Additional 30-minute performance", "extra_30min_performance_per_band_member");
  addLineupTotal("Additional 40-minute performance", "extra_40min_performance_per_band_member");
  addLineupTotal("Additional 45-minute performance", "extra_45min_performance_per_band_member");
  addLineupTotal("Additional 60-minute performance", "extra_60min_performance_per_band_member");
  addPerMember("Early arrival", "per hour", "early_arrival_60min_per_band_member");
  addPerMember("Late stay", "per hour", "late_stay_60min_per_band_member");
  addPerMember("Additional song request", "", "extra_song_request_per_band_member");
  addPerMember("Israeli dancing (20 minutes)", "", "israeli_dancing_20mins_per_band_member");
  addSimple("Up to 3 hours of manned playlist service", "up_to_3_hours_manned_playlist");
  addSimple("Up to 3 hours of band-member DJing", "up_to_3_hours_band_member_dj");
  addSimple("Additional DJing per 30 minutes", "extra_djing_per_30_mins", "extra_djing_per_30_min");
  addSimple("DJ with live sax (3 x 30 minutes)", "dj_live_sax_3x30mins");
  addSimple("PA and sound engineering for another act", "sound_engineering_for_another_act_with_your_acts_pa");
  addSimpleWithCountyTravel("Speedy 60-minute setup and soundcheck", "speedy_setup_60mins_roadie_and_engineer_duties_only_travel_added_on_top_later_for_additional_team_member");
  addSimple("Wired microphone hire for speeches", "wired_mic_for_speeches");
  addSimpleWithBasePrice("Wireless microphone hire for speeches", 100, "wireless_mic_for_speeches");

  entries.forEach(([originalKey, value]) => {
    const key = normalizeExtraKey(originalKey);
    if (used.has(key) || value?.complimentary === true || Number(value?.price || 0) <= 0) return;
    const label = text(originalKey).replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
    lines.push(`- ${label}: ${formatPounds(Number(value.price) * CLIENT_PRICE_MULTIPLIER)}`);
  });

  return lines.length
    ? `Add-ons available for ${rowBookedAct(row)}:\n${lines.join("\n")}`
    : `Please ask me if you would like a tailored add-on quote for ${rowBookedAct(row)}.`;
};
const parseDate = (value) => {
  const date = new Date(`${dateOnly(value)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
};
const ordinalDay = (day) => {
  const lastTwoDigits = day % 100;
  if (lastTwoDigits >= 11 && lastTwoDigits <= 13) return `${day}th`;
  return `${day}${({ 1: "st", 2: "nd", 3: "rd" }[day % 10] || "th")}`;
};
const formatDate = (date) => date
  ? `${ordinalDay(date.getDate())} ${date.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}`
  : "";
const nextAutomationRunAt = () => {
  const nextRun = new Date();
  nextRun.setHours(12, 0, 0, 0);
  nextRun.setDate(nextRun.getDate() + 1);
  return nextRun;
};
const songRequestDueAt = (row) => {
  const explicitDueDate = parseDate(row?.songSuggestionsDueDateISO);
  if (explicitDueDate) return explicitDueDate;
  const event = parseDate(rowDate(row));
  if (!event) return null;
  const booked = parseDate(row.bookingDateISO || row.enquiryDateISO || row.createdAt);
  if (booked) {
    const leadDays = Math.round((event.getTime() - booked.getTime()) / 86400000);
    if (leadDays < 35) {
      const oneWeekAfterBooking = new Date(booked);
      oneWeekAfterBooking.setDate(booked.getDate() + 7);
      return oneWeekAfterBooking >= event
        ? new Date(booked.getTime() + ((event.getTime() - booked.getTime()) / 2))
        : oneWeekAfterBooking;
    }
  }
  const oneMonthBefore = new Date(event);
  oneMonthBefore.setMonth(event.getMonth() - 1);
  return oneMonthBefore;
};
const songRequestDueDate = (row) => formatDate(songRequestDueAt(row));
const finalDetailsDueAt = (row) => parseDate(finalDetailsDueISO(row));
const invoiceDueDate = (row) => {
  return formatDate(parseDate(balanceDueISO(row)));
};
const specialRequestLabel = (row) => {
  if (rowWedding(row) === "Wedding") return "First Dance";
  const count = Number(row.offRepertoireRequestCount || row.actData?.offRepertoireRequestCount || 1);
  return /r\s*&?\s*b knights/i.test(rowAct(row)) || count > 1 ? "Off Repertoire Requests" : "Off Repertoire Request";
};
const joinNames = (names) => {
  if (names.length < 2) return names[0] || "";
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} & ${names.at(-1)}`;
};
const assignedMusiciansForAutomation = (row = {}) => {
  const seen = new Set();
  return [
    ...(Array.isArray(row.assignedMusicians) ? row.assignedMusicians : []),
    ...(Array.isArray(row.bookingMusicians) ? row.bookingMusicians : []),
    ...(Array.isArray(row.bandLineup) ? row.bandLineup : []),
    ...(Array.isArray(row.bookingDetails?.assignedMusicians)
      ? row.bookingDetails.assignedMusicians
      : []),
    ...(Array.isArray(row.actsSummary)
      ? row.actsSummary.flatMap((act) => (
        Array.isArray(act?.assignedMusicians) ? act.assignedMusicians : []
      ))
      : []),
  ].filter((member) => {
    const identity = text(
      member?.email || member?.musicianId || member?._id || member?.name ||
      `${member?.firstName || ""} ${member?.lastName || ""}`,
    ).toLowerCase();
    const role = text(member?.role || member?.instrument).toLowerCase();
    const key = member?.roleSlotId
      ? `slot:${member.roleSlotId}`
      : `${identity}|role:${role}`;
    if (!identity || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};
const vocalistNames = (row) => joinNames([...new Set(
  assignedMusiciansForAutomation(row)
    .filter((member) => /vocal|singer/i.test(`${member.role || ""} ${member.instrument || ""}`))
    .map((member) => firstName(member.firstName || member.name || `${member.firstName || ""} ${member.lastName || ""}`))
    .filter(Boolean),
)]);
const vocalistSetlistMissingLinks = (row) => [
  !text(row?.draftSetlistLink) ? "Draft setlist link" : "",
  !text(row?.whatsappGroupLink) ? "WhatsApp group link" : "",
].filter(Boolean);
const proposedSendAt = (row, timing = {}, blockedISOs = []) => {
  if (timing.strategy === "after_automation_30") {
    const firstFollowup = (Array.isArray(row?.automationDeliveries) ? row.automationDeliveries : [])
      .find((delivery) => delivery?.status === "sent" && Number(delivery?.automationNumber) === 30);
    const sentAt = parseDate(firstFollowup?.sentAt);
    if (!sentAt) return null;
    sentAt.setDate(sentAt.getDate() + Number(timing.offsetDays ?? 5));
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return sentAt < today ? nextAutomationRunAt() : sentAt;
  }
  if (timing.strategy === "non_google_review_received") {
    const received = parseDate(row?.review?.nonGoogleReceivedAt || row?.review?.receivedAt);
    if (!received) return null;
    received.setDate(received.getDate() + Number(timing.offsetDays || 0));
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return received < today ? nextAutomationRunAt() : received;
  }
  if (timing.strategy === "add_ons_midpoint") {
    const introSent = parseDate(row?.introEmailSentAt);
    const eventSheetDue = finalDetailsDueAt(row);
    if (!introSent || !eventSheetDue || introSent >= eventSheetDue) return null;

    const planned = new Date(
      introSent.getTime() + ((eventSheetDue.getTime() - introSent.getTime()) / 2),
    );
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const options = { introISO: dateOnly(introSent), deadlineISO: dateOnly(eventSheetDue), blockedISOs };
    let adjustedISO = collisionFreeAddOnDay({ ...options, plannedISO: dateOnly(planned) });
    if (adjustedISO && adjustedISO < dateOnly(today)) {
      const nextRunISO = dateOnly(nextAutomationRunAt());
      adjustedISO = collisionFreeAddOnDay({ ...options, plannedISO: nextRunISO, notBeforeISO: nextRunISO });
    }
    return adjustedISO ? parseDate(adjustedISO) : null;
  }
  if (timing.strategy === "balance_reminder_advance") return parseDate(balanceReminderISO(row));
  if (timing.strategy === "invoice_due") return parseDate(balanceDueISO(row));
  if (timing.strategy === "final_details_advance") {
    return parseDate(automation37SendISO(row));
  }
  const event = parseDate(rowDate(row));
  if (!event) return null;
  if (timing.strategy === "song_suggestions_due") {
    return songRequestDueAt(row);
  }
  if (timing.strategy === "song_suggestions_advance") {
    const dueDate = songRequestDueAt(row);
    if (!dueDate) return null;
    const reminderDate = new Date(dueDate);
    reminderDate.setDate(dueDate.getDate() - 7);
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    if (reminderDate < today && dueDate >= today) return nextAutomationRunAt();
    return reminderDate;
  }
  if (timing.strategy === "song_suggestions_followup") {
    const dueDate = songRequestDueAt(row);
    if (!dueDate) return null;
    const followupDate = new Date(dueDate);
    followupDate.setDate(dueDate.getDate() + 1);
    return followupDate;
  }
  if (timing.strategy === "final_details_due") {
    return finalDetailsDueAt(row);
  }
  if (timing.strategy === "post_event") {
    event.setDate(event.getDate() + 1);
    event.setHours(18, 0, 0, 0);
    return event;
  }
  const booked = parseDate(row.bookingDateISO || row.enquiryDateISO);
  if (timing.strategy === "setlist" || timing.strategy === "initial") {
    const leadDays = booked ? Math.round((event - booked) / 86400000) : 999;
    if (leadDays < 35 && booked) {
      const midway = new Date(booked.getTime() + ((event - booked) / 2));
      if (timing.strategy === "setlist") midway.setDate(midway.getDate() - 1);
      return midway;
    }
    event.setDate(event.getDate() - (timing.strategy === "setlist" ? 31 : 21));
    return event;
  }
  event.setDate(event.getDate() + Number(timing.offsetDays || 0));
  return event;
};
const proposedSendDate = (row, timing = {}, blockedISOs = []) => {
  const date = proposedSendAt(row, timing, blockedISOs);
  if (!date) return "Needs date";
  if (timing.reference === "fixed" && !timing.strategy) return "Manual date";
  return timing.strategy === "post_event"
    ? `${formatDate(date)} at 18:00`
    : formatDate(date);
};
const describeSendRule = (timing = {}) => {
  if (timing.strategy === "after_automation_30") {
    return "Send five days after Automation 30 was actually sent, but only while no Google review has been recorded.";
  }
  if (timing.strategy === "non_google_review_received") {
    return "Send after a non-Google review is recorded on the Booking Board, but only while no Google review has been recorded.";
  }
  if (timing.reference === "fixed" && !timing.strategy) return "Send on the manually selected date.";
  if (timing.strategy === "add_ons_midpoint") {
    return "Send halfway between the intro email and final-details deadline. If another automation is on that day, use the nearest free day, preferring the day before. Catch-ups move to the next free day before the deadline.";
  }
  if (timing.strategy === "invoice_due") {
    return "Send on the Invoice due date recorded on the Booking Board. If that date is blank, do not schedule this email.";
  }
  if (timing.strategy === "balance_reminder_advance") {
    return "Send on the planned reminder date. If that date was missed, move it to the next automation run only when that run is strictly before the recorded invoice due date; otherwise leave it flagged for attention.";
  }
  if (timing.strategy === "song_suggestions_due") {
    return "Send one calendar month before the event. If the booking is made less than five weeks before the event, send one week after the booking enters the system. If that would fall on or after the event, send halfway between the booking and event dates.";
  }
  if (timing.strategy === "song_suggestions_advance") {
    return "Send seven days before the Booking Board song-suggestions due date. If that reminder date has passed but the due date has not, send on the next automation run. Skip the email if the due date will have passed by then.";
  }
  if (timing.strategy === "song_suggestions_followup") {
    return "Send one day after the Song suggestions due date recorded on the Booking Board.";
  }
  if (timing.strategy === "final_details_advance") {
    return "Send on the Thursday two calendar weeks before the event, moving to the previous working day only if that reminder date is closed.";
  }
  if (timing.strategy === "final_details_due") {
    return "Send on the Thursday in the calendar week before the event, moved earlier for weekends, bank holidays and Christmas Eve. For late bookings, use the adjusted halfway date between booking and event.";
  }
  if (timing.strategy === "post_event") return "Send one day after the event at 6:00pm.";
  if (timing.strategy === "setlist") {
    return "Send 31 days before the event. For bookings made less than five weeks ahead, send one day before the halfway point between the booking and event dates.";
  }
  if (timing.strategy === "initial") {
    return "Send 21 days before the event. For bookings made less than five weeks ahead, send halfway between the booking and event dates.";
  }

  const offset = Number(timing.offsetDays || 0);
  if (offset === 0) return "Send on the event date.";
  const unit = Math.abs(offset) === 1 ? "day" : "days";
  return `Send ${Math.abs(offset)} ${unit} ${offset < 0 ? "before" : "after"} the event.`;
};

const TEMPLATE_TAGS = [
  { tag: "{{client_first_name}}", label: "Client first name" },
  { tag: "{{client_names}}", label: "Client name(s)" },
  { tag: "{{act_name}}", label: "Band / act name" },
  { tag: "{{event_type}}", label: "Event type" },
  { tag: "{{event_date}}", label: "Event date" },
  { tag: "{{venue_name}}", label: "Venue" },
  { tag: "{{client_event_sheet_link}}", label: "Client editable event sheet" },
  { tag: "{{event_sheet_link}}", label: "Band / internal event sheet" },
  { tag: "{{invoice_link}}", label: "Invoice link" },
  { tag: "{{booking_reference}}", label: "Booking reference" },
  { tag: "{{referral_discount_code}}", label: "Wedding referral code" },
  { tag: "{{agent_name}}", label: "Agent" },
  { tag: "{{special_request_label}}", label: "First dance / off-repertoire label" },
  { tag: "{{song_request_due_date}}", label: "Song request due date" },
  { tag: "{{invoice_due_date}}", label: "Balance payment due date" },
  { tag: "{{vocalist_names}}", label: "Vocalist names" },
  { tag: "{{draft_setlist_link}}", label: "Draft setlist link" },
  { tag: "{{whatsapp_group_link}}", label: "WhatsApp group link" },
  { tag: "{{act_add_on_options}}", label: "Act-specific add-ons with client prices" },
];

const rowAct = (row) => text(
  row.actTscName
    || row.actsSummary?.[0]?.tscName
    || row.actsSummary?.[0]?.actTscName
    || row.actData?.tscName
    || row.selectedAct?.tscName
    || row.actName
    || row.bandName
    || row.act?.name
    || row.bookingDetails?.actTscName
    || row.bookingDetails?.actName
    || row.bookingDetails?.bandName,
);
const rowBookedAct = (row) => text(
  row.actName
    || row.actsSummary?.[0]?.actName
    || row.actsSummary?.[0]?.name
    || row.bookingDetails?.actName
    || row.bandName
    || row.bookingDetails?.bandName
    || row.act?.name
    || rowAct(row),
);
const rowVenue = (row) => text(
  row.venue || row.venueName || row.eventSheet?.answers?.venue_name || row.bookingDetails?.venue,
);
const rowEventSheetLink = (row) => text(row.eventSheetLink || row.eventSheet?.url || row.eventSheet?.link);
const rowClientEventSheetLink = (row) => {
  const existing = text(row.importMetadata?.clientEventSheetUrl);
  if (existing) return existing;
  const bookingReference = rowRef(row);
  return bookingReference
    ? `${PUBLIC_SITE_BASE}/event-sheet/${encodeURIComponent(bookingReference)}`
    : "";
};
const rowInvoiceLink = (row) => text(
  row.importMetadata?.clientInvoiceUrl || row.payments?.boardInvoicePdfUrl || row.invoicePdfUrl || row.payments?.hosted_invoice_url || row.payments?.invoiceUrl || row.invoiceUrl || row.invoice?.url,
);
const friendlyDate = (value) => {
  if (!value) return "";
  const date = new Date(`${dateOnly(value)}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? text(value)
    : `${ordinalDay(date.getDate())} of ${date.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}`;
};
const firstName = (value) => text(value).split(/\s+|&/)[0] || "";
const templateValues = (row = {}) => ({
  "{{client_first_name}}": firstName(rowClient(row)),
  "{{client_names}}": rowClient(row),
  "{{act_name}}": rowBookedAct(row),
  "{{event_type}}": normalizeEventType(row.eventType),
  "{{event_date}}": friendlyDate(rowDate(row)),
  "{{venue_name}}": rowVenue(row),
  "{{client_event_sheet_link}}": rowClientEventSheetLink(row),
  "{{event_sheet_link}}": rowEventSheetLink(row),
  "{{invoice_link}}": rowInvoiceLink(row),
  "{{booking_reference}}": rowRef(row),
  "{{referral_discount_code}}": text(row.referralDiscountCode),
  "{{agent_name}}": normalizeAgent(row.agent),
  "{{special_request_label}}": specialRequestLabel(row),
  "{{song_request_due_date}}": songRequestDueDate(row),
  "{{invoice_due_date}}": invoiceDueDate(row),
  "{{event_sheet_due_date}}": formatDate(finalDetailsDueAt(row)),
  "{{vocalist_names}}": vocalistNames(row),
  "{{draft_setlist_link}}": text(row.draftSetlistLink),
  "{{whatsapp_group_link}}": text(row.whatsappGroupLink),
  "{{act_add_on_options}}": actAddOnOptions(row),
  "{{non_google_review_text}}": text(row?.review?.comment),
  // Imported Monday.com tags remain supported while templates are migrated.
  "{pulse.text7}": firstName(rowClient(row)),
  "{pulse.dropdown}": rowBookedAct(row),
  "{pulse.text__1}": text(row.referralDiscountCode),
  "[First Names]": rowClient(row),
  "[Band Name]": rowBookedAct(row),
  "{pulse.event_type}": normalizeEventType(row.eventType),
  "{pulse.dup__of_event_type}": normalizeEventType(row.eventType),
  "{pulse.text04}": friendlyDate(rowDate(row)),
  "{pulse.date}": friendlyDate(rowDate(row)),
  "{pulse.link}": rowEventSheetLink(row),
  "{pulse.link7}": rowInvoiceLink(row),
  "{pulse.text3}": specialRequestLabel(row),
  "{pulse.text94}": songRequestDueDate(row),
  "{pulse.text60}": invoiceDueDate(row),
  "{pulse.text9}": text(row?.review?.comment),
  "{pulse.dup__of_vocalist}": vocalistNames(row),
});
const renderTemplate = (template, row, rule, resolveConditions = true) => {
  let effectiveRule = reviewPlanTemplate(rule, row);
  const unified=row.clientDeadlinePolicy==='unified-client-deadline-v1';
  if(unified && [10,11].includes(Number(rule?.sourceNumber))) {
    const today=Number(rule.sourceNumber)===11;
    const paid=Boolean(row.balancePaid||row.payments?.balancePaymentReceived||row.payments?.invoicePaid);
    effectiveRule={...effectiveRule,subject:`Song requests, event sheet and playlists due ${today?'today':'{{invoice_due_date}}'}${paid?'':' — balance payment reminder'}`,body:`Hi {{client_first_name}},\n\nYour song suggestions, {{special_request_label}}, completed event sheet and playlists are all due ${today?'today':'on {{invoice_due_date}}'}.\n\n${paid?'Your balance is recorded as paid—thank you.':'Your outstanding balance is also due on {{invoice_due_date}}. Please use the bank details on your invoice.'}\n\nPlease complete any outstanding items. If you have already submitted your details, thank you; you can disregard that part of this reminder.\n\nFollow This Link to your Event Sheet: {{client_event_sheet_link}}\n\nAny questions, please reply to this email.\n\nWarmest wishes,\nRhona ✨`};
  }
  if (!unified && (row.paymentTermsVersion === BALANCE_PAYMENT_POLICY || row.importMetadata?.separateEventDetailsReminders) && [10,11].includes(Number(rule?.sourceNumber))) {
    effectiveRule = {...effectiveRule, subject: Number(rule.sourceNumber) === 10 ? 'Automated Reminder: Balance Payment Coming Due' : 'Automated Reminder: Balance Payment Due', body: "Hi {{client_first_name}},\n\nJust a gentle reminder that the balance for your booking is due on {{invoice_due_date}}.\n\nPlease find your invoice attached, including the bank transfer details.\n\nIf you have already paid, thank you—please disregard this reminder.\n\nYour completed event sheet and playlists have a separate deadline of {{event_sheet_due_date}}.\n\nFollow This Link to your Event Sheet: {{client_event_sheet_link}}\n\nAny questions, please reply to this email.\n\nWarmest wishes,\nRhona ✨"};
  }
  if (usesSeparateDetailsReminder(row, rule?.sourceNumber)) effectiveRule = {...effectiveRule, ...separateDetailsPreview(row, rule.sourceNumber)};
  const effectiveTemplate = template === rule?.subject ? effectiveRule.subject
    : template === rule?.body ? effectiveRule.body : template;
  const values = templateValues(row);
  if ([37,38].includes(Number(rule?.sourceNumber))) values["{{invoice_due_date}}"] = formatDate(finalDetailsDueAt(row));
  return Object.entries(values).reduce(
    (rendered, [tag, value]) => rendered.split(tag).join(value || `[${tag.replace(/[{}]/g, "")}]`),
    resolveConditions ? renderEventDetailsReminderConditions(effectiveTemplate, row, rule) : String(effectiveTemplate || ""),
  );
};
const renderTemplatePreview = (template, row, rule) => {
  const rendered = renderTemplate(template, row, rule);
  const parts = [];
  const labelledLink = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
  let cursor = 0;
  let match;
  let key = 0;
  while ((match = labelledLink.exec(rendered))) {
    if (match.index > cursor) parts.push(rendered.slice(cursor, match.index));
    parts.push(
      <a key={`template-link-${key}`} href={match[2]} target="_blank" rel="noreferrer" className="font-semibold text-sky-700 underline">
        {match[1]}
      </a>,
    );
    key += 1;
    cursor = match.index + match[0].length;
  }
  if (cursor < rendered.length) parts.push(rendered.slice(cursor));
  return parts;
};
const ruleDisplayName = (rule) => {
  const name = text(rule?.name);
  if (isEventDetailsExtrasReminder(rule) && text(rule?.subject) === AUTOMATION_37_TAGS.subject
    && (!name || /^automation\s+\d+$/i.test(name))) {
    return Number(rule.sourceNumber) === 38 ? "Event Sheet & Spotify playlist due today" : "Event Sheet & Spotify playlist reminder";
  }
  return name && !/^automation\s+\d+$/i.test(name)
    ? name
    : text(rule?.subject) || `Automation ${rule?.sourceNumber || ""}`;
};

const matchesChoice = (actual, choice) => {
  const normalizedChoice = text(choice).toLowerCase();
  return !normalizedChoice
    || normalizedChoice === "any"
    || boolValue(actual) === normalizedChoice;
};
const sentDeliveryForRule = (rule, row) => {
  const number = Number(rule?.sourceNumber);
  if ([1, 6, 8, 9].includes(number) && (row?.introEmailSentAt || row?.introEmailMessageId || row?.importMetadata?.introAlreadySent)) {
    return {
      sentAt: row.introEmailSentAt || null,
      messageId: row.introEmailMessageId || "",
    };
  }
  return (Array.isArray(row?.automationDeliveries) ? row.automationDeliveries : [])
    .find((delivery) =>
      delivery?.status === "sent" && Number(delivery?.automationNumber) === number,
    ) || null;
};
const ruleAlreadySent = (rule, row) => Boolean(sentDeliveryForRule(rule, row));
const ruleMatchesRow = (
  rule,
  row,
  {
    excludePast = true,
    includeDisabled = false,
    includeSent = false,
    includeSiteSuppressed = false,
  } = {},
) => {
  if (!bookingAllowsAutomation(row, rule?.sourceNumber)) return false;
  if (!includeDisabled && rule?.enabled === false) return false;
  if(row.clientDeadlinePolicy==='unified-client-deadline-v1' && [14,16,36,37,38].includes(Number(rule?.sourceNumber)))return false;
  if (!includeSiteSuppressed && row?.siteAutomationsEnabled === false) return false;
  if (!includeSent && ruleAlreadySent(rule, row)) return false;
  const plannedReview = reviewPlanItem(row, rule?.sourceNumber);
  if (Number(rule?.sourceNumber) === BIRTHDAY_REVIEW_NUMBER && !plannedReview) return false;
  if (exclusiveReviewPlan(row) && REVIEW_AUTOMATION_NUMBERS.includes(Number(rule?.sourceNumber)) && !plannedReview) return false;
  if (plannedReview) {
    if (reviewPlanStopReason(row)) return false;
    const plannedISO = reviewPlanSendISO(row, rule.sourceNumber);
    return Boolean(plannedISO) && (!excludePast || plannedISO >= dateOnly(new Date()));
  }
  if (usesSeparateDetailsReminder(row, rule?.sourceNumber)) {
    const due = Number(rule.sourceNumber) === 37 ? automation37SendISO(row) : finalDetailsDueISO(row);
    return Boolean(due) && (!excludePast || due >= dateOnly(new Date()));
  }
  if (Number(rule?.sourceNumber) === 23 && !text(row?.referralDiscountCode)) return false;
  if (rule?.timing?.strategy === "invoice_due" && !balanceDueISO(row)) {
    return false;
  }
  if (rule?.timing?.strategy === "add_ons_midpoint") {
    const introSent = parseDate(row?.introEmailSentAt);
    const eventSheetDue = finalDetailsDueAt(row);
    if (!introSent || !eventSheetDue || introSent >= eventSheetDue) return false;
  }
  if (rule?.timing?.strategy === "song_suggestions_advance") {
    const dueDate = songRequestDueAt(row);
    const sendAt = proposedSendAt(row, rule.timing);
    if (!dueDate || !sendAt || sendAt > dueDate) return false;
  }
  const f = rule?.filters || {};
  if (rule?.timing?.strategy === "non_google_review_received") {
    if (!parseDate(row?.review?.nonGoogleReceivedAt || row?.review?.receivedAt)) return false;
    if (parseDate(row?.review?.googleReceivedAt) || row?.review?.source === "google") return false;
  } else if (rule?.timing?.strategy === "after_automation_30") {
    const firstFollowup = (Array.isArray(row?.automationDeliveries) ? row.automationDeliveries : [])
      .find((delivery) => delivery?.status === "sent" && Number(delivery?.automationNumber) === 30);
    if (!parseDate(firstFollowup?.sentAt)) return false;
    if (parseDate(row?.review?.googleReceivedAt) || row?.review?.source === "google") return false;
  } else if (!parseDate(rowDate(row))) return false;
  if (Array.isArray(f.agents) && f.agents.length && !f.agents.includes(normalizeAgent(row.agent))) return false;
  if (Array.isArray(f.eventTypes) && f.eventTypes.length && !f.eventTypes.includes(normalizeEventType(row.eventType))) return false;
  if (f.recipientRole && rowRole(row) !== f.recipientRole) return false;
  if (f.playlistService && rowService(row) !== f.playlistService) return false;
  if (f.weddingStatus && rowWedding(row) !== f.weddingStatus) return false;
  if (!matchesChoice(rowDj(row), f.bookedDj || "any")) return false;
  if (!matchesChoice(rowPlaylist(row), f.bookedPlaylist || "any")) return false;
  if (f.reviewStatus === "received" && !row.review?.received) return false;
  if (f.reviewStatus === "not_received" && row.review?.received) return false;
  if (f.reviewPermission === "allowed" && row.review?.doNotRequest) return false;
  if (f.reviewPermission === "suppressed" && !row.review?.doNotRequest) return false;
  if (excludePast && rule?.timing?.reference !== "fixed") {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const sendAt = proposedSendAt(row, rule?.timing || {});
    if (sendAt && sendAt < today) return false;
  }
  return true;
};
const automationSendPlan = (row, rules) => {
  const applicable = rules.filter(rule => ruleMatchesRow(rule, row, { excludePast: false }));
  const blocked = [row.introEmailSentAt, ...(row.automationDeliveries || [])
    .filter(delivery => delivery.status === "sent").map(delivery => delivery.sentAt)].map(dateOnly);
  const plan = new Map();
  for (const rule of applicable.filter(rule => rule.timing?.strategy !== "add_ons_midpoint")) {
    const date = reviewPlanItem(row, rule.sourceNumber) ? parseDate(reviewPlanSendISO(row, rule.sourceNumber)) : proposedSendAt(row, rule.timing);
    plan.set(rule.id, date);
    if (date) blocked.push(dateOnly(date));
  }
  // Allocate flexible emails in a stable order so two add-on emails cannot
  // move onto the same alternative day.
  for (const rule of applicable.filter(rule => rule.timing?.strategy === "add_ons_midpoint")
    .sort((left, right) => Number(left.sourceNumber) - Number(right.sourceNumber))) {
    const date = proposedSendAt(row, rule.timing, blocked);
    plan.set(rule.id, date);
    if (date) blocked.push(dateOnly(date));
  }
  return plan;
};
const ruleSendAt = (row, rule, rules) => {
  if (reviewPlanItem(row, rule.sourceNumber)) {
    const sent = sentDeliveryForRule(rule, row);
    return parseDate(sent?.sentAt || reviewPlanSendISO(row, rule.sourceNumber));
  }
  if (rule.timing?.strategy !== "add_ons_midpoint") return proposedSendAt(row, rule.timing);
  const sent = sentDeliveryForRule(rule, row);
  if (sent) return parseDate(sent.sentAt);
  return automationSendPlan(row, rules).get(rule.id) || null;
};
const ruleSendDate = (row, rule, rules) => {
  if (reviewPlanItem(row, rule.sourceNumber)) return formatDate(ruleSendAt(row, rule, rules));
  if (rule.timing?.strategy !== "add_ons_midpoint") return proposedSendDate(row, rule.timing);
  const date = ruleSendAt(row, rule, rules);
  return date ? formatDate(date) : "No free date before the deadline";
};
const prepareRules = (source) => source
  .filter((rule) => Number(rule.sourceNumber) !== 7)
  .map((rule) => {
    const number = Number(rule.sourceNumber);
    const filters = { ...rule.filters };
    filters.bookedDj = filters.bookedDj || "any";
    filters.bookedPlaylist = filters.bookedPlaylist || "any";
    filters.reviewStatus = filters.reviewStatus || "any";
    filters.reviewPermission = filters.reviewPermission || "any";
    const timing = { ...rule.timing };
    let body = String(rule.body || "")
      .replace(/Warmest wishes,\s*\nRhona(?:\s*x|\s*✨)?/gi, "Warmest wishes,\nRhona ✨")
      .replace(/\n?https:\/\/res\.cloudinary\.com\/[^\s]+invoice[^\s]*/gi, "")
      .replace(/\{pulse\.link7\}/g, "[View your invoice]({{invoice_link}})");
    if ([1, 6, 8, 9].includes(number)) {
      body = body.replace(/^(?:EVENT SHEET:\s*)*\{pulse\.link\}\s*$/gm, "[Follow This Link to your Event Sheet]({pulse.link})");
      timing.strategy = "initial";
    }
    if (number === 9) {
      body = body.replace(/\{\{event_sheet_link\}\}/g, "{{client_event_sheet_link}}");
    }
    if (filters.agent && !filters.agents?.length) filters.agents = [normalizeAgent(filters.agent)];
    delete filters.agent;
    if (filters.eventType && !filters.eventTypes?.length) {
      filters.eventTypes = [normalizeEventType(filters.eventType)];
    }
    delete filters.eventType;
    if (number === 1) filters.agents = ["Entertainment Nation"];
    if (number === 23) filters.eventTypes = ["Wedding"];
    delete filters.agentIncludes;
    if ([2, 3].includes(number)) filters.weddingStatus = "Wedding";
    if (number === 3) timing.strategy = "post_event";
    if (number === 4) {
      timing.strategy = "song_suggestions_followup";
      timing.label = "One day after the Booking Board song-suggestions due date";
    }
    if (number === 5) filters.playlistService = "manned_playlist";
    if ([5, 21, 22].includes(number)) {
      timing.strategy = "add_ons_midpoint";
      timing.label = "Halfway between the intro email and Event Sheet due date";
    }
    if (number === 10) {
      timing.strategy = "balance_reminder_advance";
      timing.label = "Catch up on the next run when it remains before the invoice due date";
    }
    if (number === 11) {
      timing.strategy = "invoice_due";
      timing.label = "Booking Board invoice due date";
    }
    if (number === 21) {
      body = body.replace(
        /Performance Add-Ons:[\s\S]*?(?=These options are designed)/i,
        "{{act_add_on_options}}\n\n",
      );
    }
    if (number === 30) {
      timing.strategy = "non_google_review_received";
      timing.reference = "nonGoogleReviewReceivedAt";
      timing.offsetDays = 0;
      timing.label = "When a non-Google review is received and no Google review exists";
      filters.reviewStatus = "received";
    }
    if (number === 26) {
      timing.strategy = "after_automation_30";
      timing.reference = "automation30SentAt";
      timing.offsetDays = 5;
      timing.label = "Five days after Automation 30, while no Google review exists";
      filters.reviewStatus = "received";
    }
    if (number === 14) {
      timing.strategy = "song_suggestions_due";
      timing.offsetDays = -30;
      timing.label = "One month before; one week after booking when booked under five weeks out";
    }
    if (number === 16) {
      timing.strategy = "song_suggestions_advance";
      timing.offsetDays = -7;
      timing.label = "Seven days before the calculated song-request due date";
    }
    if (number === 38) {
      timing.strategy = "final_details_due";
      timing.label = "Previous-week Thursday; earlier for closed days; halfway for late bookings";
    }
    if (
      [2, 3].includes(number) ||
      /review request|leave .*review|google review/i.test(
        `${rule.name || ""} ${rule.subject || ""} ${rule.body || ""}`,
      )
    ) {
      filters.reviewPermission = "allowed";
    }
    if (number === 6) filters.recipientRole = "direct_client";
    if (number === 8) filters.recipientRole = "end_client_via_agent";
    if (number === 9) filters.recipientRole = "agent";
    return prepareEventDetailsReminderRule({
      ...rule,
      enabled: rule.enabled !== false,
      attachInvoice: rule.attachInvoice ?? ([10, 37, 38].includes(number)),
      body,
      filters,
      timing,
    });
  });

export default function Automations() {
  const [rows, setRows] = useState([]);
  const [automationAllowlist, setAutomationAllowlist] = useState(null);
  const [automation37EmailReady, setAutomation37EmailReady] = useState(false);
  const [automation38EmailReady, setAutomation38EmailReady] = useState(false);
  const [automaticSendingEnabled, setAutomaticSendingEnabled] = useState(null);
  const [birthdaySequencesReady, setBirthdaySequencesReady] = useState(false);
  const [birthdayBookingId, setBirthdayBookingId] = useState("");
  const [birthdaySaveState, setBirthdaySaveState] = useState({ saving: false, error: "", message: "" });
  const [allowlistLoadError, setAllowlistLoadError] = useState("");
  const [actProfiles, setActProfiles] = useState([]);
  const [fullActProfiles, setFullActProfiles] = useState([]);
  const [rules, setRules] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      return prepareRules(Array.isArray(saved) && saved.length ? saved : automationSeeds);
    } catch {
      return prepareRules(automationSeeds);
    }
  });
  const [rulesReady, setRulesReady] = useState(false);
  const [rulesSaveState, setRulesSaveState] = useState({
    status: "loading",
    message: "Loading saved rules…",
  });
  const configVersionRef = useRef(0);
  const lastPersistedRulesRef = useRef("");
  const saveChainRef = useRef(Promise.resolve());
  const [selectedId, setSelectedId] = useState(rules[0]?.id || "");
  const [query, setQuery] = useState("");
  const [ruleQuery, setRuleQuery] = useState("");
  const [emailAuditQuery, setEmailAuditQuery] = useState("");
  const [auditOnlyEnabled, setAuditOnlyEnabled] = useState(false);
  const [global, setGlobal] = useState({ agent: "", eventType: "", bookedDj: "any" });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [activeTemplateField, setActiveTemplateField] = useState("body");
  const [previewRowId, setPreviewRowId] = useState("");
  const [testPreviewState, setTestPreviewState] = useState({ sending: false, message: "", error: "" });
  const subjectRef = useRef(null);
  const bodyRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    const token = localStorage.getItem("token") || "";
    const headers = {
      ...(token ? { Authorization: `Bearer ${token}`, token } : {}),
      "Content-Type": "application/json",
    };
    const browserRules = rules;

    const loadPersistedRules = async () => {
      try {
        const response = await fetch(`${backendUrl}/api/automation-config/rules`, {
          headers,
          credentials: "include",
        });
        const payload = await response.json();
        if (!response.ok || !payload?.success) {
          throw new Error(payload?.message || "Saved automation rules could not be loaded.");
        }

        if (payload.exists && Array.isArray(payload.rules) && payload.rules.length) {
          const prepared = prepareRules(payload.rules);
          if (cancelled) return;
          configVersionRef.current = Number(payload.version || 0);
          lastPersistedRulesRef.current = JSON.stringify(prepared);
          setRules(prepared);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(prepared));
          setRulesSaveState({ status: "saved", message: "Saved centrally" });
          setRulesReady(true);
          return;
        }

        const migrationResponse = await fetch(`${backendUrl}/api/automation-config/rules`, {
          method: "PUT",
          headers,
          credentials: "include",
          body: JSON.stringify({
            rules: browserRules,
            expectedVersion: 0,
            source: localStorage.getItem(STORAGE_KEY)
              ? "browser_local_storage_migration"
              : "seed_initialisation",
          }),
        });
        const migrated = await migrationResponse.json();
        if (!migrationResponse.ok || !migrated?.success) {
          throw new Error(migrated?.message || "The browser copy could not be migrated.");
        }
        if (cancelled) return;
        const prepared = prepareRules(migrated.rules || browserRules);
        configVersionRef.current = Number(migrated.version || 1);
        lastPersistedRulesRef.current = JSON.stringify(prepared);
        setRules(prepared);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(prepared));
        setRulesSaveState({
          status: "saved",
          message: "Browser copy migrated and saved centrally",
        });
        setRulesReady(true);
      } catch (error) {
        if (cancelled) return;
        setRulesSaveState({
          status: "error",
          message: `${error.message} Your browser copy has not been overwritten.`,
        });
      }
    };

    loadPersistedRules();
    return () => {
      cancelled = true;
    };
    // Load once so the browser snapshot used for migration cannot change
    // underneath the initial server read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const token = localStorage.getItem("token") || "";
    const headers = token ? { Authorization: `Bearer ${token}`, token } : {};
    fetch(`${backendUrl}/api/automation-config/allowlist`, { headers, credentials: "include" })
      .then(async response => {
        const payload = await response.json();
        if (!response.ok || !payload?.success || !Array.isArray(payload.emails) || !Array.isArray(payload.bookingRefs)) {
          throw new Error("The automation allowlist could not be loaded. Please refresh and try again.");
        }
        setAutomationAllowlist({ emails: payload.emails, bookingRefs: payload.bookingRefs });
        setAutomation37EmailReady(payload.capabilities?.automation37Extras === true);
        setAutomation38EmailReady(payload.capabilities?.automation38Extras === true);
        setBirthdaySequencesReady(payload.capabilities?.birthdayReviewSequences === true);
        setAutomaticSendingEnabled(typeof payload.senderEnabled === "boolean" ? payload.senderEnabled : null);
        setAllowlistLoadError("");
      })
      .catch(() => setAllowlistLoadError("The automation allowlist could not be loaded. Please refresh and try again."));
    const params = new URLSearchParams({ q: "", sortBy: "eventDateISO", sortDir: "asc" });
    fetch(`${backendUrl}/api/board/bookings?${params}`, {
      headers: token ? { Authorization: `Bearer ${token}`, token } : {},
      credentials: "include",
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok || !payload?.success) throw new Error(payload?.message || "Bookings could not be loaded");
        setRows(payload.rows || []);
      })
      .catch((error) => setLoadError(error.message))
      .finally(() => setLoading(false));

    const actHeaders = token ? { Authorization: `Bearer ${token}`, token } : {};
    const v2ActParams = new URLSearchParams({
      limit: "500",
      legacy: "include",
    });
    Promise.allSettled([
      fetch(`${backendUrl}/api/musician/act-v2/list?${v2ActParams}`, {
        headers: actHeaders,
        credentials: "include",
      }),
      fetch(`${backendUrl}/api/act/list`, {
        headers: actHeaders,
        credentials: "include",
      }),
    ])
      .then(async (results) => {
        const payloads = await Promise.all(results.map(async (result) => {
          if (result.status !== "fulfilled" || !result.value.ok) return null;
          return result.value.json().catch(() => null);
        }));
        const acts = payloads.flatMap((payload) => (
          payload?.success && Array.isArray(payload.acts) ? payload.acts : []
        ));
        setActProfiles(acts);
      })
      .catch(() => {
        // The booking preview still works without the profile catalogue; only
        // county-dependent add-on pricing falls back to the stored base price.
      });
  }, []);

  useEffect(() => {
    if (!rows.length || !actProfiles.length) return;
    const token = localStorage.getItem("token") || "";
    const headers = token ? { Authorization: `Bearer ${token}`, token } : {};
    const bookingActNames = new Set(rows.flatMap((row) => [
      row?.actTscName,
      row?.actName,
      row?.bandName,
    ]).map(normalizedActIdentity).filter(Boolean));
    const matchingProfiles = actProfiles.filter((act) => (
      [act?.tscName, act?.name]
        .map(normalizedActIdentity)
        .some((name) => name && bookingActNames.has(name))
    ));
    const matchingActIds = [...new Set([
      ...matchingProfiles.map((act) => text(act?._id)),
      ...rows.flatMap((row) => [
        row?.actId,
        row?.act?._id,
        row?.selectedAct?._id,
        row?.actData?._id,
        row?.actsSummary?.[0]?.actId,
        row?.actsSummary?.[0]?.act?._id,
        row?.actsSummary?.[0]?.actData?._id,
      ]).map(text),
    ].filter(Boolean))];

    Promise.allSettled(matchingActIds.map(async (actId) => {
      const response = await fetch(`${backendUrl}/api/musician/act-v2/${actId}`, {
        headers,
        credentials: "include",
      });
      if (!response.ok) return null;
      const payload = await response.json();
      return payload?.act || payload;
    })).then((results) => {
      const fullProfiles = results
        .filter((result) => result.status === "fulfilled" && result.value?._id)
        .map((result) => result.value);
      if (fullProfiles.length) setFullActProfiles(fullProfiles);
    });
  }, [rows, actProfiles]);

  useEffect(() => {
    const serialized = JSON.stringify(rules);
    localStorage.setItem(STORAGE_KEY, serialized);
    if (!rulesReady || serialized === lastPersistedRulesRef.current) return;

    setRulesSaveState({ status: "saving", message: "Saving…" });
    const timer = window.setTimeout(() => {
      saveChainRef.current = saveChainRef.current.then(async () => {
        if (serialized === lastPersistedRulesRef.current) return;
        const token = localStorage.getItem("token") || "";
        const response = await fetch(`${backendUrl}/api/automation-config/rules`, {
          method: "PUT",
          headers: {
            ...(token ? { Authorization: `Bearer ${token}`, token } : {}),
            "Content-Type": "application/json",
          },
          credentials: "include",
          body: JSON.stringify({
            rules: JSON.parse(serialized),
            expectedVersion: configVersionRef.current,
            source: "dashboard_save",
          }),
        });
        const payload = await response.json();
        if (!response.ok || !payload?.success) {
          throw new Error(payload?.message || "Automation rules could not be saved.");
        }
        configVersionRef.current = Number(payload.version || configVersionRef.current + 1);
        lastPersistedRulesRef.current = serialized;
        setRulesSaveState({ status: "saved", message: "Saved centrally" });
      }).catch((error) => {
        setRulesSaveState({ status: "error", message: error.message });
      });
    }, 750);
    return () => window.clearTimeout(timer);
  }, [rules, rulesReady]);

  const selected = rules.find((rule) => rule.id === selectedId) || rules[0];
  const updateRule = (patch) => setRules((current) => current.map((rule) => rule.id === selected.id ? { ...rule, ...patch } : rule));
  const updateFilters = (patch) => updateRule({ filters: { ...selected.filters, ...patch } });
  const agents = AGENT_OPTIONS;
  const eventTypes = EVENT_TYPE_OPTIONS;
  const reviewedCount = rules.filter((rule) => rule.status === "reviewed").length;
  const enabledCount = rules.filter((rule) => rule.enabled !== false).length;
  const visibleRules = rules.filter((rule) => {
    const wanted = ruleQuery.trim().toLowerCase();
    if (!wanted) return true;
    return `${ruleDisplayName(rule)} ${rule.name || ""} ${rule.subject || ""} ${rule.sourceNumber || ""}`.toLowerCase().includes(wanted);
  });
  const rowsWithActProfiles = useMemo(() => rows.map((row) => {
    const rowActIds = [
      row?.actId,
      row?.act?._id,
      row?.selectedAct?._id,
      row?.actData?._id,
      row?.actsSummary?.[0]?.actId,
      row?.actsSummary?.[0]?.act?._id,
      row?.actsSummary?.[0]?.actData?._id,
    ].map(text).filter(Boolean);
    const rowActNames = [
      row?.actTscName,
      row?.actName,
      row?.bandName,
      row?.actData?.tscName,
      row?.actData?.name,
      row?.actsSummary?.[0]?.tscName,
      row?.actsSummary?.[0]?.name,
    ].map(normalizedActIdentity).filter(Boolean);
    const profile = [...fullActProfiles, ...actProfiles].find((act) => {
      if (rowActIds.includes(text(act?._id))) return true;
      return [act?.tscName, act?.name]
        .map(normalizedActIdentity)
        .some((name) => name && rowActNames.includes(name));
    });
    if (!profile) return row;
    return {
      ...row,
      actData: mergeAutomationRowData(row?.actData || {}, profile),
    };
  }), [rows, actProfiles, fullActProfiles]);
  const consolidatedRows = useMemo(
    () => consolidateAutomationRows(rowsWithActProfiles),
    [rowsWithActProfiles],
  );

  const matchingRows = useMemo(() => {
    if (!selected) return [];
    const f = selected.filters || {};
    const eligible = consolidatedRows.filter((row) => {
      if (!allowedAutomationRecipient(row, automationAllowlist)) return false;
      const haystack = `${rowClient(row)} ${rowEmails(row).join(" ")} ${rowRef(row)}`.toLowerCase();
      if (query && !haystack.includes(query.toLowerCase())) return false;
      if (global.agent && normalizeAgent(row.agent) !== global.agent) return false;
      if (global.eventType && normalizeEventType(row.eventType) !== global.eventType) return false;
      if (!matchesChoice(rowDj(row), global.bookedDj)) return false;
      return ruleMatchesRow({ ...selected, filters: f }, row);
    });
    const uniqueBookings = new Map();
    eligible.forEach((row) => {
      const key = rowRef(row).toLowerCase() || String(row._id || "");
      if (!uniqueBookings.has(key)) uniqueBookings.set(key, { ...row, automationRecipient: allowedAutomationRecipient(row, automationAllowlist) });
    });
    return [...uniqueBookings.values()];
  }, [consolidatedRows, selected, query, global, automationAllowlist]);

  const emailAudit = useMemo(() => {
    const wanted = emailAuditQuery.trim().toLowerCase();
    if (!wanted || !wanted.includes("@")) return { bookings: [], items: [] };
    const bookings = consolidatedRows.filter((row) =>
      rowEmails(row).some((email) => email.includes(wanted)),
    );
    const uniqueBookings = [...new Map(bookings.map((row) => [rowRef(row).toLowerCase() || String(row._id), row])).values()];
    const items = uniqueBookings.flatMap((row) => rules
      .filter((rule) => ruleMatchesRow(rule, row, {
        excludePast: false,
        includeDisabled: true,
        includeSent: true,
        includeSiteSuppressed: true,
      }))
      .map((rule) => {
        const usesManualDate = rule.timing?.reference === "fixed" && !rule.timing?.strategy;
        const sendAt = usesManualDate ? null : ruleSendAt(row, rule, rules);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const sentDelivery = sentDeliveryForRule(rule, row);
        const alreadySent = Boolean(sentDelivery);
        return {
          rule,
          row,
          siteSuppressed: row?.siteAutomationsEnabled === false,
          sentDelivery,
          alreadySent,
          noAvailableDate: rule.timing?.strategy === "add_ons_midpoint" && !sendAt && !alreadySent,
          overdue: Boolean(sendAt && sendAt < today && !alreadySent),
          sendAt,
          sendLabel: usesManualDate ? "Manual date" : ruleSendDate(row, rule, rules),
          subject: renderTemplate(rule.subject, row, rule),
        };
      }))
      .sort((a, b) => {
        if (!a.sendAt && !b.sendAt) return Number(a.rule.sourceNumber) - Number(b.rule.sourceNumber);
        if (!a.sendAt) return 1;
        if (!b.sendAt) return -1;
        return a.sendAt - b.sendAt || Number(a.rule.sourceNumber) - Number(b.rule.sourceNumber);
      });
    const exactSubjectCounts = new Map();
    const dayCounts = new Map();
    items
      .filter(
        (item) =>
          item.rule.enabled !== false &&
          !item.siteSuppressed &&
          !item.alreadySent,
      )
      .forEach((item) => {
      const bookingKey = rowRef(item.row).toLowerCase();
      const subjectKey = `${bookingKey}|${item.subject.toLowerCase().replace(/\s+/g, " ").trim()}`;
      exactSubjectCounts.set(subjectKey, (exactSubjectCounts.get(subjectKey) || 0) + 1);
      if (item.sendAt) {
        const dayKey = `${bookingKey}|${dateOnly(item.sendAt)}`;
        dayCounts.set(dayKey, (dayCounts.get(dayKey) || 0) + 1);
      }
    });
    return {
      bookings: uniqueBookings,
      items: items.map((item) => {
        const bookingKey = rowRef(item.row).toLowerCase();
        const subjectKey = `${bookingKey}|${item.subject.toLowerCase().replace(/\s+/g, " ").trim()}`;
        const dayKey = item.sendAt ? `${bookingKey}|${dateOnly(item.sendAt)}` : "";
        return {
          ...item,
          duplicateSubject: !item.alreadySent && (exactSubjectCounts.get(subjectKey) || 0) > 1,
          sameDayCount: !item.alreadySent && dayKey ? dayCounts.get(dayKey) || 0 : 0,
        };
      }),
    };
  }, [emailAuditQuery, consolidatedRows, rules]);
  const visibleEmailAuditItems = auditOnlyEnabled
    ? emailAudit.items.filter(
        (item) => item.rule.enabled !== false && !item.siteSuppressed,
      )
    : emailAudit.items;
  const enabledEmailAuditCount = emailAudit.items.filter(
    (item) =>
      item.rule.enabled !== false &&
      !item.siteSuppressed &&
      !item.alreadySent,
  ).length;
  const siteSuppressedAuditBookings = emailAudit.bookings.filter(
    (row) => row?.siteAutomationsEnabled === false,
  );

  const previewRow = matchingRows.find((row) => String(row._id || rowRef(row)) === previewRowId) || matchingRows[0];
  const selectedReviewPlanItem = reviewPlanItem(previewRow, selected?.sourceNumber);
  const birthdayBookings = consolidatedRows.filter(row => isBirthdayBooking(row) && allowedAutomationRecipient(row, automationAllowlist));
  const birthdayBooking = birthdayBookings.find(row => String(row._id) === birthdayBookingId)
    || birthdayBookings.find(row => emailAudit.bookings.some(booking => rowRef(booking) === rowRef(row)))
    || birthdayBookings[0];
  const openReviewRule = (number, row = previewRow) => {
    const rule = rules.find(candidate => Number(candidate.sourceNumber) === Number(number));
    if (!rule) return;
    setSelectedId(rule.id);
    setRuleQuery("");
    if (row) { setPreviewRowId(String(row._id || rowRef(row))); setQuery(rowEmail(row)); }
    setGlobal({ agent: "", eventType: "", bookedDj: "any" });
    requestAnimationFrame(() => subjectRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
  };
  const enableBirthdaySequence = async () => {
    if (!birthdayBooking || birthdaySaveState.saving || !birthdaySequencesReady) return;
    setBirthdaySaveState({ saving: true, error: "", message: "" });
    try {
      const token = localStorage.getItem("token") || "";
      const response = await fetch(`${backendUrl}/api/board/bookings/${birthdayBooking.bookingBoardItemId || birthdayBooking._id}/birthday-review-sequence`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}`, token } : {}) },
      });
      const payload = await response.json();
      if (!response.ok || !payload?.success) throw new Error(payload?.message || "The birthday review sequence could not be saved.");
      setRows(current => current.map(row => rowRef(row) === rowRef(birthdayBooking)
        ? { ...row, reviewRequestPlan: payload.row.reviewRequestPlan } : row));
      setBirthdaySaveState({ saving: false, error: "", message: "Birthday review sequence saved. No email was sent by this action." });
      openReviewRule(BIRTHDAY_REVIEW_NUMBER, birthdayBooking);
    } catch (error) {
      setBirthdaySaveState({ saving: false, error: error.message, message: "" });
    }
  };
  const isExtrasReminder = isEventDetailsExtrasReminder(selected);
  const extrasEmailReady = Number(selected?.sourceNumber) === 38 ? automation38EmailReady : automation37EmailReady;
  const extrasReminderState = eventDetailsExtrasState(previewRow, selected);
  const invoicePreviewMessage = isExtrasReminder
    ? (extrasReminderState.shouldAttachInvoice
      ? "The issued extras invoice PDF will be attached."
      : !extrasReminderState.hasOutstandingExtras
        ? "No extras payment is due. The payment paragraph and extras balance subject are omitted."
        : selected.attachInvoice === false
          ? "The extras invoice attachment is switched off. The attachment paragraph is omitted."
          : "Extras are due, but no issued extras invoice PDF is recorded. The attachment paragraph is omitted.")
    : selected?.attachInvoice === true
      ? (rowInvoiceLink(previewRow || {})
        ? "Invoice PDF will be attached — no long invoice URL in the email."
        : "Invoice attachment is enabled, but no issued invoice PDF is currently recorded for this booking.")
      : "No invoice attachment is enabled for this automation.";
  const sendTestPreview = async () => {
    if (!previewRow || testPreviewState.sending || (isExtrasReminder && !extrasEmailReady)) return;
    setTestPreviewState({ sending: true, message: "", error: "" });
    try {
      const token = localStorage.getItem("token") || "";
      const response = await fetch(`${backendUrl}/api/board/bookings/automation-email/test`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}`, token } : {}),
        },
        credentials: "include",
        body: JSON.stringify({
          subject: renderTemplate(selected.subject, previewRow, selected, false),
          body: renderTemplate(selected.body, previewRow, selected, false),
          automationNumber: Number(selected.sourceNumber),
          audience: Number(selected.sourceNumber) === 4 ? "musician" : "client",
          bookingId: previewRow?._id || "",
          attachInvoice: selected.attachInvoice === true,
        }),
      });
      const payload = await response.json();
      if (!response.ok || !payload?.success) throw new Error(payload?.message || "The preview could not be sent.");
      setTestPreviewState({ sending: false, message: payload.message, error: "" });
    } catch (error) {
      setTestPreviewState({ sending: false, message: "", error: error.message });
    }
  };
  const insertTag = (tag) => {
    const field = activeTemplateField === "subject" ? "subject" : "body";
    const target = field === "subject" ? subjectRef.current : bodyRef.current;
    const currentValue = selected[field] || "";
    const start = target?.selectionStart ?? currentValue.length;
    const end = target?.selectionEnd ?? start;
    updateRule({ [field]: `${currentValue.slice(0, start)}${tag}${currentValue.slice(end)}` });
    requestAnimationFrame(() => {
      target?.focus();
      target?.setSelectionRange(start + tag.length, start + tag.length);
    });
  };

  if (!selected) return <div className="p-6">No automation templates were imported.</div>;

  const selectClass = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700";
  const inputClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-sky-500 focus:outline-none";

  return (
    <div className="min-w-0 space-y-5 bg-[#f6f7fb] p-3 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Automations</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">Preview client emails, review conditions and check planned schedules.</p>
          <p className="mt-2 text-xs font-medium text-slate-500">Review progress: {reviewedCount} of {rules.length} · {enabledCount} switched on</p>
          <p className={`mt-1 text-xs font-semibold ${rulesSaveState.status === "error" ? "text-red-700" : rulesSaveState.status === "saving" || rulesSaveState.status === "loading" ? "text-amber-700" : "text-emerald-700"}`}>
            {rulesSaveState.message}
          </p>
        </div>
        <div className="rounded-full border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-800">Email template previews</div>
      </div>

      <div className="grid gap-3 rounded-xl border bg-white p-4 md:grid-cols-4">
        <input className={inputClass} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search client, email or ref" />
        <select className={selectClass} value={global.agent} onChange={(e) => setGlobal((v) => ({ ...v, agent: e.target.value }))}><option value="">All agents</option>{agents.map((v) => <option key={v}>{v}</option>)}</select>
        <select className={selectClass} value={global.eventType} onChange={(e) => setGlobal((v) => ({ ...v, eventType: e.target.value }))}><option value="">All event types</option>{eventTypes.map((v) => <option key={v}>{v}</option>)}</select>
        <select className={selectClass} value={global.bookedDj} onChange={(e) => setGlobal((v) => ({ ...v, bookedDj: e.target.value }))}><option value="any">DJ: either</option><option value="yes">DJ booked</option><option value="no">No DJ</option></select>
      </div>

      <section className="rounded-xl border border-sky-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">Birthday review emails</h2>
        <p className="mt-1 text-sm text-slate-600">Reuse the thank-you, follow-up and final birthday review templates, scheduled 3, 10 and 17 days after the event. Remaining requests stop when a Google review is recorded. Only bookings you set up here use this sequence.</p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <button type="button" className="rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-sm font-semibold text-sky-900" onClick={() => openReviewRule(BIRTHDAY_REVIEW_NUMBER, birthdayBooking)}>Edit birthday review template · 41</button>
          <label className="min-w-[240px] text-xs font-semibold text-slate-600">Allowlisted birthday booking
            <select aria-label="Birthday review booking" className={`${inputClass} mt-1`} value={birthdayBooking?._id || ""} onChange={event => { setBirthdayBookingId(event.target.value); setBirthdaySaveState({ saving: false, error: "", message: "" }); }}>
              {!birthdayBookings.length && <option value="">No allowlisted birthday bookings</option>}
              {birthdayBookings.map(row => <option key={row._id} value={row._id}>{rowClient(row)} · {rowRef(row)}</option>)}
            </select>
          </label>
          {birthdayBooking?.reviewRequestPlan?.enabled === true
            ? <div className="flex flex-wrap gap-2">{reviewPlanItems(birthdayBooking).map(item => <button key={item.automationNumber} type="button" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700" onClick={() => openReviewRule(item.automationNumber, birthdayBooking)}>Edit email {item.automationNumber}</button>)}</div>
            : <button type="button" disabled={!birthdayBooking || birthdaySaveState.saving || !birthdaySequencesReady} className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40" onClick={enableBirthdaySequence}>{birthdaySaveState.saving ? "Saving…" : "Use three-email birthday sequence"}</button>}
        </div>
        {!birthdaySequencesReady && <p className="mt-2 text-xs text-amber-800">Server update pending. Existing schedules are shown; setting up another birthday sequence will be available after deployment.</p>}
        {birthdaySaveState.error && <p role="alert" className="mt-2 text-xs text-red-700">{birthdaySaveState.error}</p>}
        {birthdaySaveState.message && <p role="status" className="mt-2 text-xs text-emerald-700">{birthdaySaveState.message}</p>}
      </section>

      <section className="overflow-hidden rounded-xl border border-indigo-200 bg-white">
        <div className="border-b border-indigo-100 bg-indigo-50 p-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <label className="min-w-[280px] flex-1 text-xs font-semibold text-indigo-950">
              Check a client’s complete email schedule
              <input
                type="email"
                className={`${inputClass} mt-1 border-indigo-200`}
                value={emailAuditQuery}
                onChange={(event) => setEmailAuditQuery(event.target.value)}
                placeholder="Type the client’s email address"
              />
            </label>
            {emailAuditQuery.trim() && (
              <button type="button" onClick={() => setEmailAuditQuery("")} className="rounded-lg border border-indigo-200 bg-white px-3 py-2 text-sm font-medium text-indigo-800">
                Clear
              </button>
            )}
          </div>
          <p className="mt-2 text-xs text-indigo-800">This ignores the page filters above and checks every future automation against the client’s booking details.</p>
        </div>
        {emailAuditQuery.trim().includes("@") && (
          <div className="p-4">
            {!emailAudit.bookings.length ? (
              <div className="rounded-lg border border-dashed p-4 text-sm text-slate-500">No booking was found for that email address.</div>
            ) : (
              <>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-semibold text-slate-900">Expected emails: {enabledEmailAuditCount}</h2>
                    <p className="text-xs text-slate-500">
                      {emailAudit.bookings.map((row) => `${rowClient(row)} · ${rowRef(row)} · ${friendlyDate(rowDate(row))}`).join(" | ")}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-400">The switches here control each automation for all clients; this list shows whether it applies to this booking.</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-900">
                      <input type="checkbox" checked={auditOnlyEnabled} onChange={(event) => setAuditOnlyEnabled(event.target.checked)} />
                      Show only switched-on emails
                    </label>
                    {emailAudit.items.some((item) => item.duplicateSubject) && (
                      <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-semibold text-red-800">Possible duplicates found</span>
                    )}
                  </div>
                </div>
                {siteSuppressedAuditBookings.length > 0 && (
                  <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                    <div className="font-semibold">
                      Website automations are off for {siteSuppressedAuditBookings.map((row) => `${rowClient(row)} · ${rowRef(row)}`).join(" | ")}.
                    </div>
                    <p className="mt-1 text-xs">
                      Monday.com is managing this booking, so its matching emails remain visible below for checking but are not included in the expected-email count.
                    </p>
                  </div>
                )}
                {!emailAudit.items.length ? (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">A booking was found, but no future automation currently matches it. This may indicate a missing rule or that all planned messages are already in the past.</div>
                ) : !visibleEmailAuditItems.length ? (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                    {siteSuppressedAuditBookings.length > 0
                      ? "All matching website emails are suppressed because Monday.com is managing this booking. Untick “Show only switched-on emails” to inspect them."
                      : "All matching emails for this client are switched off. Untick “Show only switched-on emails” to view and re-enable them."}
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-lg border">
                    <table className="min-w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-600"><tr><th className="px-3 py-2">On/off</th><th className="px-3 py-2">Planned date</th><th className="px-3 py-2">Automation</th><th className="px-3 py-2">Subject</th><th className="px-3 py-2">Checks</th><th className="px-3 py-2"></th></tr></thead>
                      <tbody>
                        {visibleEmailAuditItems.map((item) => (
                          <tr key={`${rowRef(item.row)}-${item.rule.id}`} className={`border-t align-top ${item.siteSuppressed ? "bg-amber-50" : item.alreadySent ? "bg-sky-50" : item.rule.enabled === false ? "bg-slate-50 opacity-70" : item.duplicateSubject ? "bg-red-50" : item.overdue ? "bg-amber-50" : ""}`}>
                            <td className="px-3 py-3">
                              <button
                                type="button"
                                role="switch"
                                aria-checked={item.rule.enabled !== false}
                                aria-label={`${item.rule.enabled !== false ? "Turn off" : "Turn on"} automation ${item.rule.sourceNumber}`}
                                onClick={() => setRules((current) => current.map((rule) => rule.id === item.rule.id ? { ...rule, enabled: rule.enabled === false } : rule))}
                                className={`relative h-6 w-11 rounded-full transition ${item.rule.enabled !== false ? "bg-emerald-500" : "bg-slate-300"}`}
                              >
                                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${item.rule.enabled !== false ? "left-[22px]" : "left-0.5"}`} />
                              </button>
                              <div className={`mt-1 text-[10px] font-semibold uppercase ${item.rule.enabled !== false ? "text-emerald-700" : "text-slate-400"}`}>{item.rule.enabled !== false ? "On" : "Off"}</div>
                              {item.siteSuppressed && <div className="mt-1 text-[10px] font-semibold text-amber-700">Booking suppressed</div>}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 font-semibold text-slate-900">
                              {item.siteSuppressed ? (
                                <><div>Not scheduled</div><div className="mt-1 text-[11px] font-normal text-amber-700">Would otherwise send {item.sendLabel}</div></>
                              ) : item.alreadySent ? (
                                <><div>Already sent</div><div className="mt-1 text-[11px] font-normal text-slate-500">{item.sentDelivery?.sentAt ? new Date(item.sentDelivery.sentAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "Previously sent"}</div></>
                              ) : <><div>{item.sendLabel}</div>{item.overdue && <div className="mt-1 text-[11px] font-semibold text-amber-700">Overdue — not recorded as sent</div>}</>}
                            </td>
                            <td className="px-3 py-3"><div className="font-medium text-slate-900">Automation {item.rule.sourceNumber}</div><div className="text-slate-500">{item.rule.status === "reviewed" ? "Reviewed" : "Needs review"}</div></td>
                            <td className="max-w-xl px-3 py-3 text-slate-700">{item.subject}</td>
                            <td className="px-3 py-3">
                              <div className="flex flex-wrap gap-1">
                                {item.siteSuppressed ? <span className="rounded bg-amber-200 px-2 py-1 font-semibold text-amber-900">Website automations off — managed in Monday.com</span> : item.alreadySent ? <span className="rounded bg-sky-100 px-2 py-1 font-semibold text-sky-800">Sent — excluded from future schedule</span> : item.rule.enabled === false ? <span className="rounded bg-slate-200 px-2 py-1 font-semibold text-slate-600">Switched off — will not send</span> : item.noAvailableDate ? <span className="rounded bg-amber-100 px-2 py-1 font-semibold text-amber-800">No free date before the deadline</span> : item.overdue ? <span className="rounded bg-amber-100 px-2 py-1 font-semibold text-amber-800">Needs attention</span> : (
                                  <>
                                    {item.duplicateSubject && <span className="rounded bg-red-100 px-2 py-1 font-semibold text-red-800">Same subject appears more than once</span>}
                                    {item.sameDayCount > 1 && <span className="rounded bg-amber-100 px-2 py-1 font-semibold text-amber-800">{item.sameDayCount} emails on this day</span>}
                                    {!item.duplicateSubject && item.sameDayCount <= 1 && <span className="rounded bg-emerald-100 px-2 py-1 font-semibold text-emerald-800">No collision detected</span>}
                                  </>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-3"><button type="button" onClick={() => { setSelectedId(item.rule.id); setPreviewRowId(String(item.row._id || rowRef(item.row))); setQuery(rowEmail(item.row)); setGlobal({ agent: "", eventType: "", bookedDj: "any" }); }} className="whitespace-nowrap rounded border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50">Open rule</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>

      <div className="grid min-h-[680px] gap-4 xl:grid-cols-[280px_minmax(420px,0.9fr)_minmax(520px,1.35fr)]">
        <aside className="overflow-hidden rounded-xl border bg-white">
          <div className="border-b p-3">
            <div className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-800"><span>Email templates</span><span className="text-xs font-medium text-slate-500">{visibleRules.length} of {rules.length}</span></div>
            <input className={`${inputClass} mt-2`} value={ruleQuery} onChange={(event) => setRuleQuery(event.target.value)} placeholder="Search rule name or subject" />
          </div>
          <div className="max-h-[760px] overflow-y-auto">
            {!visibleRules.length && <div className="p-4 text-sm text-slate-500">No rules match that search.</div>}
            {visibleRules.map((rule) => (
              <div key={rule.id} className={`border-b px-3 py-3 ${rule.id === selected.id ? "bg-sky-50" : "hover:bg-slate-50"}`}>
                <div className="flex items-start gap-2">
                  <button type="button" onClick={() => setSelectedId(rule.id)} className="min-w-0 flex-1 text-left">
                    <div className="flex items-start justify-between gap-2"><span className="text-sm font-semibold leading-5 text-slate-900">{ruleDisplayName(rule)}</span><span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${rule.status === "reviewed" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{rule.status === "reviewed" ? "Reviewed" : "Needs review"}</span></div>
                    {ruleDisplayName(rule) !== rule.subject && <div className="mt-1 line-clamp-2 text-xs text-slate-500">{isEventDetailsExtrasReminder(rule) && rule.subject === AUTOMATION_37_TAGS.subject ? "Subject varies with unpaid extras" : rule.subject}</div>}
                    <div className="mt-1 text-[10px] font-medium text-slate-400">Reference #{rule.sourceNumber}</div>
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={rule.enabled !== false}
                    aria-label={`${rule.enabled !== false ? "Turn off" : "Turn on"} automation ${rule.sourceNumber}`}
                    onClick={() => setRules((current) => current.map((item) => item.id === rule.id ? { ...item, enabled: item.enabled === false } : item))}
                    className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition ${rule.enabled !== false ? "bg-emerald-500" : "bg-slate-300"}`}
                  >
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${rule.enabled !== false ? "left-[22px]" : "left-0.5"}`} />
                  </button>
                </div>
                <div className={`mt-2 text-[10px] font-semibold uppercase tracking-wide ${rule.enabled !== false ? "text-emerald-700" : "text-slate-400"}`}>{rule.enabled !== false ? "On" : "Off"}</div>
              </div>
            ))}
          </div>
        </aside>

        <section className="space-y-4 rounded-xl border bg-white p-4">
          <div className="flex items-start justify-between gap-3">
            <div><h2 className="text-lg font-semibold text-slate-900">Rule conditions</h2><p className="text-xs text-slate-500">{selectedReviewPlanItem ? "This booking uses its saved review sequence for the dates. The shared template is editable below; default rule conditions are shown here." : "These start blank where Monday’s screenshots still need reconciling."}</p></div>
            <button
              type="button"
              role="switch"
              aria-checked={selected.enabled !== false}
              onClick={() => updateRule({ enabled: selected.enabled === false })}
              className={`flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${selected.enabled !== false ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"}`}
            >
              <span className={`h-2.5 w-2.5 rounded-full ${selected.enabled !== false ? "bg-emerald-500" : "bg-slate-400"}`} />
              {selected.enabled !== false ? "Automation on" : "Automation off"}
            </button>
          </div>
          {selected.enabled === false && <div className="rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm text-slate-600">This automation is switched off. It will stay editable here, but it is excluded from matching clients and client email schedule checks.</div>}
          <label className="block text-xs font-medium text-slate-600">Rule name<input className={`${inputClass} mt-1`} value={selected.name} onChange={(e) => updateRule({ name: e.target.value })} /></label>
          {Number(selected.sourceNumber) === BIRTHDAY_REVIEW_NUMBER ? <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">Birthday bookings with a saved review sequence only. Requests must be allowed, and stop once a Google review is recorded.</p> : <div className="grid gap-3 sm:grid-cols-2">
            <fieldset className="text-xs font-medium text-slate-600 sm:col-span-2">
              <legend>Agents</legend>
              <div className="mt-1 max-h-44 overflow-y-auto rounded-lg border border-slate-300 bg-white p-2">
                <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 hover:bg-slate-50">
                  <input type="checkbox" checked={!selected.filters.agents?.length} onChange={() => updateFilters({ agents: [] })} />
                  <span>Any agent</span>
                </label>
                <div className="grid gap-x-3 sm:grid-cols-2">
                  {agents.map((agent) => {
                    const checked = selected.filters.agents?.includes(agent) || false;
                    return (
                      <label key={agent} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 hover:bg-slate-50">
                        <input type="checkbox" checked={checked} onChange={() => updateFilters({ agents: checked ? selected.filters.agents.filter((item) => item !== agent) : [...(selected.filters.agents || []), agent] })} />
                        <span>{agent}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <p className="mt-1 font-normal text-slate-500">Leave “Any agent” selected, or tick every agent this email applies to.</p>
            </fieldset>
            <fieldset className="text-xs font-medium text-slate-600 sm:col-span-2">
              <legend>Event types</legend>
              <div className="mt-1 max-h-44 overflow-y-auto rounded-lg border border-slate-300 bg-white p-2">
                <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 hover:bg-slate-50">
                  <input type="checkbox" checked={!selected.filters.eventTypes?.length} onChange={() => updateFilters({ eventTypes: [] })} />
                  <span>Any event type</span>
                </label>
                <div className="grid gap-x-3 sm:grid-cols-2">
                  {eventTypes.map((eventType) => {
                    const checked = selected.filters.eventTypes?.includes(eventType) || false;
                    return (
                      <label key={eventType} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 hover:bg-slate-50">
                        <input type="checkbox" checked={checked} onChange={() => updateFilters({ eventTypes: checked ? selected.filters.eventTypes.filter((item) => item !== eventType) : [...(selected.filters.eventTypes || []), eventType] })} />
                        <span>{eventType}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <p className="mt-1 font-normal text-slate-500">Leave “Any event type” selected, or tick every event type this email applies to.</p>
            </fieldset>
            <label className="text-xs font-medium text-slate-600">Wedding status<select className={`${inputClass} mt-1`} value={selected.filters.weddingStatus} onChange={(e) => updateFilters({ weddingStatus: e.target.value })}><option value="">Either</option><option>Wedding</option><option>Non-Wedding</option></select></label>
            <label className="text-xs font-medium text-slate-600">DJ<select className={`${inputClass} mt-1`} value={selected.filters.bookedDj} onChange={(e) => updateFilters({ bookedDj: e.target.value })}><option value="any">Either</option><option value="yes">Booked</option><option value="no">Not booked</option></select></label>
            <label className="text-xs font-medium text-slate-600">Manned playlist<select className={`${inputClass} mt-1`} value={selected.filters.bookedPlaylist} onChange={(e) => updateFilters({ bookedPlaylist: e.target.value })}><option value="any">Either</option><option value="yes">Booked</option><option value="no">Not booked</option></select></label>
            <label className="text-xs font-medium text-slate-600">Review<select className={`${inputClass} mt-1`} value={selected.filters.reviewStatus} onChange={(e) => updateFilters({ reviewStatus: e.target.value })}><option value="any">Either</option><option value="received">Received</option><option value="not_received">Not received</option></select></label>
            <label className="text-xs font-medium text-slate-600">Review requests<select className={`${inputClass} mt-1`} value={selected.filters.reviewPermission || "any"} onChange={(e) => updateFilters({ reviewPermission: e.target.value })}><option value="any">Either</option><option value="allowed">Allowed only</option><option value="suppressed">Do not request</option></select></label>
            <label className="text-xs font-medium text-slate-600">Recipient<select className={`${inputClass} mt-1`} value={selected.filters.recipientRole || ""} onChange={(e) => updateFilters({ recipientRole: e.target.value })}><option value="">Any contact</option><option value="direct_client">Direct client</option><option value="agent">Agent / planner</option><option value="end_client_via_agent">End client via agent</option></select></label>
            <label className="text-xs font-medium text-slate-600">Music service<select className={`${inputClass} mt-1`} value={selected.filters.playlistService || ""} onChange={(e) => updateFilters({ playlistService: e.target.value })}><option value="">Any service</option><option value="spotify_playlist">Spotify Playlist</option><option value="manned_playlist">Manned Playlist</option><option value="pro_dj">Pro DJ Service</option></select></label>
          </div>}
          <div className="rounded-xl border border-sky-200 bg-sky-50 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-sky-700">Planned send rule</p>
            <p className="mt-1 text-sm leading-6 text-sky-950">{selectedReviewPlanItem ? `This booking’s review sequence schedules Automation ${selected.sourceNumber} ${selectedReviewPlanItem.offsetDays} days after the event, with at least seven days between actual review requests.` : describeSendRule(selected.timing)}</p>
            {previewRow && <p className="mt-2 text-xs font-medium text-sky-800">Example for {rowClient(previewRow)}: {ruleSendDate(previewRow, selected, rules)}</p>}
          </div>
          <details className={`rounded-lg border border-slate-200 bg-slate-50 p-3 ${selected.timing.strategy ? "text-slate-400" : ""}`}>
            <summary className="cursor-pointer text-xs font-semibold text-slate-600">Advanced scheduling settings</summary>
            <div className={`mt-3 grid grid-cols-[1fr_120px] gap-3 ${selected.timing.strategy ? "opacity-45" : ""}`}><label className="text-xs font-medium text-slate-600">Date basis<select className={`${inputClass} mt-1 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400`} value={selected.timing.reference} disabled={Boolean(selected.timing.strategy)} onChange={(e) => updateRule({ timing: { ...selected.timing, reference: e.target.value } })}><option value="eventDate">Event date</option><option value="fixed">Manual/fixed date</option></select></label><label className="text-xs font-medium text-slate-600">Days offset<input type="number" className={`${inputClass} mt-1 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400`} value={selected.timing.offsetDays} disabled={Boolean(selected.timing.strategy)} onChange={(e) => updateRule({ timing: { ...selected.timing, offsetDays: Number(e.target.value) } })} /></label></div>
            {selected.timing.strategy && <p className="mt-2 text-[11px] font-medium text-slate-500">Not in use — the planned send rule above calculates the date automatically.</p>}
          </details>
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => updateRule({ status: "reviewed" })}
              disabled={selected.status === "reviewed"}
              className="w-full rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800 disabled:cursor-default disabled:opacity-50"
            >
              {selected.status === "reviewed" ? "Conditions reviewed" : "Mark conditions reviewed"}
            </button>
            <button
              type="button"
              onClick={() => updateRule({ status: "needs_review" })}
              disabled={selected.status !== "reviewed"}
              className="w-full rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800 disabled:cursor-default disabled:opacity-50"
            >
              {selected.status === "reviewed" ? "Mark as needs review" : "Needs review"}
            </button>
          </div>
          <p className="-mt-1 text-xs text-slate-500">Review status is a flag for you only. It does not switch the automation on or off.</p>

          <div className="border-t pt-4">
            <h2 className="mb-1 text-lg font-semibold text-slate-900">Email template</h2>
            {Number(selected.sourceNumber) === BIRTHDAY_REVIEW_NUMBER && <p className="mb-3 rounded-lg bg-sky-50 p-3 text-xs text-sky-900">Reusable birthday template. Edits apply to every booking using this template. Client and act tags fill in automatically. Corporate and wedding emails have separate templates.</p>}
            {selectedReviewPlanItem && Number(selected.sourceNumber) !== BIRTHDAY_REVIEW_NUMBER && <p className="mb-3 text-xs text-slate-600">This is a shared template. Changes also affect other bookings using Automation {selected.sourceNumber}.</p>}
            <p className="mb-3 text-xs text-slate-500">Click in the subject or body, then choose a tag. It will be replaced with each booking’s details when the email is prepared.</p>
            {isExtrasReminder && <p className="mb-3 rounded-lg bg-sky-50 p-3 text-xs text-sky-900">The reminder subject and closing sentence follow each booking’s unpaid extras. The extras payment paragraph appears only when its issued invoice PDF will be attached. Paid extras are omitted.</p>}
            <label className="block text-xs font-medium text-slate-600">Subject<input ref={subjectRef} onFocus={() => setActiveTemplateField("subject")} className={`${inputClass} mt-1`} value={selected.subject} onChange={(e) => updateRule({ subject: e.target.value })} /></label>
            <label className="mt-3 block text-xs font-medium text-slate-600">Body<textarea ref={bodyRef} onFocus={() => setActiveTemplateField("body")} className={`${inputClass} mt-1 min-h-[310px] font-mono text-xs leading-5`} value={selected.body} onChange={(e) => updateRule({ body: e.target.value })} /></label>
            <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
              <input type="checkbox" className="mt-0.5" checked={selected.attachInvoice === true} onChange={(e) => updateRule({ attachInvoice: e.target.checked })} />
              <span><span className="block font-semibold text-slate-900">{isExtrasReminder ? "Attach issued extras invoice PDF when unpaid" : "Attach issued invoice PDF"}</span><span className="mt-0.5 block text-xs text-slate-500">{isExtrasReminder ? "Uses only the extras invoice. The original booking invoice is never attached to this reminder." : "Uses the invoice recorded against each matching booking. If no issued invoice is recorded, no attachment is added."}</span></span>
            </label>
            <div className="mt-3 rounded-lg border border-sky-200 bg-sky-50 p-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-semibold text-sky-900">Insert a tag into the {activeTemplateField}</p>
                <span className="text-[10px] text-sky-700">Place your cursor first</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[...TEMPLATE_TAGS, ...(isExtrasReminder ? [
                  { tag: AUTOMATION_37_TAGS.subject, label: "Subject with or without extras" },
                  { tag: AUTOMATION_37_TAGS.payment, label: "Extras invoice reminder when due" },
                  { tag: AUTOMATION_37_TAGS.completion, label: "Completion reminder with or without extras" },
                ] : [])].map(({ tag, label }) => (
                  <button key={tag} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => insertTag(tag)} title={tag} className="rounded-full border border-sky-300 bg-white px-2.5 py-1 text-[11px] font-medium text-sky-800 hover:bg-sky-100">
                    + {label}
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-500">Changes are saved centrally; check the save status at the top of this page. For a labelled link, use {"[Link text]({{client_event_sheet_link}})"}. Existing imported Monday.com tags are also supported.</p>
          </div>
        </section>

        <section className="overflow-hidden rounded-xl border bg-white">
          <div className="border-b bg-slate-50 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="font-semibold text-slate-900">Personalised email preview</h2><p className="text-xs text-slate-500">Tags are replaced using the selected matching client.</p></div>
              <div className="flex flex-wrap items-center gap-2">
                {matchingRows.length > 0 && <select className={selectClass} value={String(previewRow?._id || rowRef(previewRow))} onChange={(e) => setPreviewRowId(e.target.value)}>{matchingRows.map((row) => <option key={row._id || rowRef(row)} value={String(row._id || rowRef(row))}>{rowClient(row)} · {rowRef(row)}</option>)}</select>}
                {previewRow && <button type="button" onClick={sendTestPreview} disabled={testPreviewState.sending || (isExtrasReminder && !extrasEmailReady)} className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{testPreviewState.sending ? "Sending…" : "Email test to Rhona"}</button>}
              </div>
            </div>
            {isExtrasReminder && !extrasEmailReady && <div className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">The preview is ready. Test emails for this reminder will be available after the server update; refresh this page once it is deployed.</div>}
            {previewRow && reviewPlanItems(previewRow).length > 0 && REVIEW_AUTOMATION_NUMBERS.includes(Number(selected.sourceNumber)) && <div className="mt-3 rounded-lg bg-sky-50 p-3 text-xs text-sky-900"><p className="font-semibold">This booking’s review sequence</p><div className="mt-2 flex flex-wrap gap-2">{reviewPlanItems(previewRow).map(item => <button type="button" key={item.automationNumber} onClick={() => openReviewRule(item.automationNumber)} className="rounded border border-sky-300 bg-white px-2 py-1 font-semibold">Edit email {item.automationNumber}</button>)}</div><p className="mt-1">{reviewPlanItems(previewRow).map(item => `Automation ${item.automationNumber}: ${formatDate(parseDate(reviewPlanSendISO(previewRow, item.automationNumber)))}`).join(" · ")}</p><p className="mt-1">Three requests maximum, at least seven days apart. Remaining requests stop when a Google review is recorded or review requests are switched off. This booking’s sequence supplies the dates and wording shown below.</p>{automaticSendingEnabled === false && <p className="mt-2 font-semibold text-amber-900">Automatic sending is switched off on the server. This sequence is saved but will not send until it is enabled.</p>}</div>}
            {testPreviewState.message && <div className="mt-3 rounded-lg bg-emerald-50 p-2 text-xs font-medium text-emerald-800">{testPreviewState.message}</div>}
            {testPreviewState.error && <div className="mt-3 rounded-lg bg-red-50 p-2 text-xs font-medium text-red-700">{testPreviewState.error}</div>}
            {previewRow ? <div className="mt-3 rounded-lg border bg-white p-3"><p className="text-xs font-semibold text-slate-500">Subject</p><p className="mt-1 text-sm font-semibold text-slate-900">{renderTemplate(selected.subject, previewRow, selected)}</p><p className="mt-3 text-xs font-semibold text-slate-500">Body</p><div className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap text-sm leading-5 text-slate-700">{renderTemplatePreview(selected.body, previewRow, selected)}</div>{Number(selected.sourceNumber) === 4 && vocalistSetlistMissingLinks(previewRow).length > 0 && <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs font-medium text-amber-900">Held — {vocalistSetlistMissingLinks(previewRow).join(" and ")} {vocalistSetlistMissingLinks(previewRow).length === 1 ? "is" : "are"} missing. The vocalists will not be emailed. Rhona will be alerted once, and the email will join the next run after both links are added.</div>}<div className="mt-3 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">{invoicePreviewMessage} The standard TSC signature and footer will be appended.</div></div> : <div className="mt-3 rounded-lg border border-dashed bg-white p-4 text-sm text-slate-500">No matching client is available for a personalised preview.</div>}
          </div>
          <div className="flex items-center justify-between border-b px-4 py-3"><div><h2 className="font-semibold text-slate-900">Matching clients</h2><p className="text-xs text-slate-500">Allowlisted bookings matching this email’s filters</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">{matchingRows.length}</span></div>
          {loadError && <div className="m-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{loadError}</div>}
          {allowlistLoadError && <p role="status" className="border-b bg-amber-50 px-4 py-3 text-sm text-amber-800">{allowlistLoadError}</p>}
          <div className="max-h-[760px] overflow-auto"><table className="min-w-full text-left text-xs"><thead className="sticky top-0 bg-slate-50 text-slate-600"><tr><th className="px-3 py-2">Client</th><th className="px-3 py-2">Event</th><th className="px-3 py-2">Agent</th><th className="px-3 py-2">Service</th><th className="px-3 py-2">Proposed send</th></tr></thead><tbody>{loading || (!automationAllowlist && !allowlistLoadError) ? <tr><td colSpan={5} className="p-6 text-center">Loading allowlisted bookings…</td></tr> : !matchingRows.length ? <tr><td colSpan={5} className="p-6 text-center text-slate-500">{allowlistLoadError ? "Matching clients are unavailable until the allowlist loads." : "No allowlisted bookings match this rule and the current filters."}</td></tr> : matchingRows.map((row) => <tr key={row._id || rowRef(row)} className="border-b-2 border-slate-100 align-top"><td className="px-3 py-3"><div className="font-medium text-slate-900">{rowClient(row)}</div><div className="text-slate-500">{row.automationRecipient || rowEmail(row) || "No email"}</div><div className="text-slate-400">{rowRef(row)}</div><div className="text-slate-400">{rowRole(row).replaceAll("_", " ")}</div></td><td className="px-3 py-3"><div>{text(row.eventType) || "No event type"}</div><div className="text-slate-500">{dateOnly(rowDate(row)) || "No date"}</div></td><td className="px-3 py-3">{text(row.agent) || "—"}</td><td className="px-3 py-3 capitalize">{rowService(row).replaceAll("_", " ") || "Not recorded"}</td><td className="px-3 py-3 font-medium text-slate-800"><div>{selected.timing.reference === "fixed" ? "Manual date" : ruleSendDate(row, selected, rules)}</div>{Number(selected.sourceNumber) === 4 && vocalistSetlistMissingLinks(row).length > 0 && <div className="mt-1 font-semibold text-amber-700">Held: {vocalistSetlistMissingLinks(row).join(" + ")} missing</div>}</td></tr>)}</tbody></table></div>
        </section>
      </div>
    </div>
  );
}
