import { balanceExtraFeeSplit } from "../utils/extraFeeSplit.js";
import BookingWhatsappHandovers from '../components/BookingWhatsappHandovers.jsx';
// admin/src/pages/BookingBoard.jsx
import React, { useEffect, useMemo, useState, useCallback } from "react";
import BookingCancellationPolicyEditor from "../components/BookingCancellationPolicyEditor.jsx";
import BookingLineupSlotsEditor from "../components/BookingLineupSlotsEditor.jsx";
import { effectiveLineupRoles, lineupDisplayLabel } from "../utils/bookingLineupAdditions.js";
import { BESPOKE_LINEUP_ID, buildBespokeLineupPatch, lineupSlotsFromRow, normaliseLineupSlots } from "../utils/bookingLineup.js";
import BookingPdfImport from "../components/BookingPdfImport.jsx";
import { EVENT_TYPE_OPTIONS, normalizeEventType } from "../constants/eventTypes";
import { AGENT_OPTIONS, normalizeAgent } from "../constants/agents";
import {
  allocationMatchesRoleSlot,
  normaliseAllocationRole,
} from "../utils/allocationRoles";

const API_BASE = (
  import.meta?.env?.VITE_ADMIN_API_BASE ||
  (import.meta?.env?.VITE_BACKEND_URL
    ? `${import.meta.env.VITE_BACKEND_URL}/api`
    : "") ||
  "http://localhost:4000/api"
).replace(/\/$/, "");

// Where to send someone if there’s no eventSheetLink on the row
const PUBLIC_SITE_BASE = (
  import.meta?.env?.VITE_PUBLIC_SITE_URL || "https://thesupremecollective.co.uk"
).replace(/\/$/, "");
const EVENT_SHEET_FALLBACK = `${PUBLIC_SITE_BASE}/event-sheet`;



const brandedEventSheetUrl = (value = "") => {
  const raw = String(value || "").trim();
  const match = raw.match(/\/api\/booking\/band-sheet\/([^/?#]+)/i);
  if (!match) return raw;
  try {
    return `${PUBLIC_SITE_BASE}/sheet/${encodeURIComponent(decodeURIComponent(match[1]))}`;
  } catch {
    return raw;
  }
};
const ACT_TSC_NAME_OVERRIDES = {
  "motown magic": "Dance Floor Magic",
};

const getAuthToken = () =>
  localStorage.getItem("token") ||
  localStorage.getItem("authToken") ||
  localStorage.getItem("adminToken") ||
  localStorage.getItem("musicianToken") ||
  sessionStorage.getItem("token") ||
  sessionStorage.getItem("adminToken") ||
  sessionStorage.getItem("musicianToken") ||
  "";

const buildAuthHeaders = () => {
  const token = getAuthToken();
  return token
    ? {
        Authorization: `Bearer ${token}`,
        token,
      }
    : {};
};

const getPrimaryEmail = (row) => {
  return (
    row?.clientEmails?.find?.((e) => e?.email)?.email ||
    row?.clientEmail ||
    row?.userAddress?.email ||
    row?.userEmail ||
    ""
  );
};

const getClientFirstNames = (row) => {
  if (row?.clientFirstNames) return row.clientFirstNames;

  const first = row?.userAddress?.firstName || "";
  const last = row?.userAddress?.lastName || "";
  const fullName = [first, last].filter(Boolean).join(" ").trim();
  if (fullName) return fullName;

  const clientNames =
    row?.eventSheet?.complete?.client_names ||
    row?.eventSheet?.answers?.client_names ||
    "";
  if (clientNames) return String(clientNames).trim();

  const p1 = [
    row?.eventSheet?.answers?.partner1_first,
    row?.eventSheet?.answers?.partner1_last,
  ]
    .filter(Boolean)
    .join(" ")
    .trim();
  const p2 = [
    row?.eventSheet?.answers?.partner2_first,
    row?.eventSheet?.answers?.partner2_last,
  ]
    .filter(Boolean)
    .join(" ")
    .trim();
  if (p1 || p2) return [p1, p2].filter(Boolean).join(" & ");

  return row?.bookerName || "—";
};

const getDisplayBookingRef = (row) => {
  return row?.bookingRef || row?.bookingId || row?.reference || row?._id || "—";
};

const getBookingBoardItemId = (row) => row?.bookingBoardItemId || row?._id || "";

const getDisplayEventDate = (row) => {
  return (
    row?.eventDateISO ||
    row?.date ||
    row?.eventDate ||
    row?.bookingDetails?.eventDate ||
    row?.eventSheet?.eventDate ||
    row?.eventSheet?.answers?.event_date ||
    row?.eventSheet?.complete?.event_date ||
    row?.bookingDateISO ||
    row?.bookingDate ||
    ""
  );
};

const getDisplayGross = (row) => {
  return Number(
    row?.grossValue ||
      row?.totals?.fullAmount ||
      row?.quote?.total ||
      row?.pricing?.total ||
      row?.amount ||
      row?.fee ||
      0,
  );
};

const normaliseAgent = (value = "") =>
  String(value || "")
    .trim()
    .toLowerCase();

const DEPOSIT_AGENTS = new Set([
  "direct",
  "bmm",
  "tsc",
  "weddingjam",
  "wedding jam",
  "staar productions",
  "encore",
]);

const agentTakesDeposit = (row) => {
  const agent = normaliseAgent(row?.agent || row?.source);
  return DEPOSIT_AGENTS.has(agent);
};

const getDisplayDeposit = (row) => {
  if (!agentTakesDeposit(row)) return 0;

  const paidDepositInvoiceGross = Number(
    String(row?.depositInvoice?.status || "").toLowerCase() === "paid"
      ? row?.depositInvoice?.gross || 0
      : 0,
  );
  if (paidDepositInvoiceGross > 0) return paidDepositInvoiceGross;

  const backendDeposit = Number(
    row?.payments?.depositChargedAmount ??
      row?.payments?.depositAmount ??
      row?.totals?.depositAmount ??
      row?.quote?.deposit ??
      row?.pricing?.deposit ??
      row?.depositAmount ??
      0,
  );

  return backendDeposit > 0 ? backendDeposit : null;
};

const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;

const parseMoneyInput = (value) => {
  const parsed = Number(String(value ?? "").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(parsed) ? round2(parsed) : 0;
};

const clamp0 = (n) => Math.max(0, Number(n || 0) || 0);

const calculatedPassThroughInput = (grossValue, commissionGross) => {
  if (
    String(grossValue ?? "").trim() === "" ||
    String(commissionGross ?? "").trim() === ""
  ) {
    return "";
  }

  return round2(
    Math.max(
      0,
      parseMoneyInput(grossValue) - parseMoneyInput(commissionGross),
    ),
  );
};

const vatSplitFromGross = (gross, vatRate = 0.2) => {
  const g = Number(gross || 0) || 0;
  const r = Number(vatRate ?? 0.2);
  const vat = round2(g * (r / (1 + r)));
  const net = round2(g - vat);
  return { vat, net };
};

const calcVatFromVatInclusiveGross = (gross, vatRate = 0.2) => {
  const g = clamp0(gross);
  const r = Number(vatRate ?? 0.2);
  const vat = Math.round(g * (r / (1 + r)) * 100) / 100;
  const net = Math.round((g - vat) * 100) / 100;
  return { vat, net };
};

// Single source of truth for accounting split across table + modal
const getAccountingSplit = (row, gross, deposit) => {
  const acc =
    row?.accounting ||
    row?.booking?.accounting ||
    row?.totals?.accounting ||
    row?.payments?.accounting ||
    null;

  const vatRate = Number(acc?.vatRate ?? 0.2);
  const commissionGross = Number(acc?.commissionGross ?? 0) || 0;
  const commissionVat = Number(acc?.commissionVat ?? 0) || 0;
  const commissionNet = Number(acc?.commissionNet ?? 0) || 0;
  const passThroughGross = Number(acc?.passThroughGross ?? 0) || 0;

  // If backend has split, trust it.
  if (commissionGross > 0 || passThroughGross > 0) {
    return {
      vatRate,
      commissionGross: round2(commissionGross),
      commissionVat: round2(commissionVat),
      commissionNet: round2(commissionNet),
      passThroughGross: round2(passThroughGross),
      hasAccounting: true,
      source: "booking.accounting",
    };
  }

  // Fallback: commission ~= deposit, pass-through ~= gross - commission
  const g = Number(gross || 0) || 0;
  const d = Number(deposit || 0) || 0;

  const fallbackCommissionGross = d > 0 ? d : 0;
  const fallbackPassThroughGross = Math.max(
    0,
    round2(g - fallbackCommissionGross),
  );

  const split = vatSplitFromGross(fallbackCommissionGross, vatRate);

  return {
    vatRate,
    commissionGross: round2(fallbackCommissionGross),
    commissionVat: round2(split.vat),
    commissionNet: round2(split.net),
    passThroughGross: round2(fallbackPassThroughGross),
    hasAccounting: false,
    source: "fallback",
  };
};

const fmtMoney0 = (n) =>
  `£${Number(n || 0).toLocaleString("en-GB", { maximumFractionDigits: 0 })}`;

const getBookingCurrency = (row) =>
  String(
    row?.accounting?.currency ||
      row?.depositInvoice?.currency ||
      row?.totals?.currency ||
      row?.payments?.currency ||
      "GBP",
  ).toUpperCase();

const fmtBookingMoney = (row, value, fractionDigits = 0) => {
  const currency = getBookingCurrency(row);
  const formatted = new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(Number(value || 0));
  return currency === "EUR" ? formatted.replace(/^€\s*/, "€ ") : formatted;
};

const getDisplayArrivalTime = (row) => {
  return (
    row?.performanceTimes?.arrivalTime ||
    row?.actsSummary?.[0]?.performance?.arrivalTime ||
    row?.arrivalTime ||
    row?.eventSheet?.answers?.schedule_simple_arrival ||
    ""
  );
};

const getDisplayStartTime = (row) => {
  return (
    row?.performanceTimes?.startTime ||
    row?.actsSummary?.[0]?.performance?.startTime ||
    row?.startTime ||
    row?.eventSheet?.answers?.schedule_simple_start_time ||
    ""
  );
};

const getDisplayFinishTime = (row) => {
  return (
    row?.performanceTimes?.finishTime ||
    row?.actsSummary?.[0]?.performance?.finishTime ||
    row?.finishTime ||
    row?.eventSheet?.answers?.schedule_simple_finish_time ||
    ""
  );
};

const getDisplayActName = (row) => {
  return (
    row?.actName ||
    row?.actsSummary?.[0]?.actName ||
    row?.actsSummary?.[0]?.name ||
    row?.act?.name ||
    row?.selectedAct?.name ||
    ""
  );
};

const getDisplayActTscName = (row) => {
  const raw =
    row?.actTscName ||
    row?.tscName ||
    row?.actsSummary?.[0]?.tscName ||
    row?.act?.tscName ||
    row?.selectedAct?.tscName ||
    row?.actsSummary?.[0]?.name ||
    row?.act?.name ||
    row?.selectedAct?.name ||
    "";

  const override =
    ACT_TSC_NAME_OVERRIDES[
      String(raw || "")
        .trim()
        .toLowerCase()
    ];
  return override || raw;
};

const getDisplayAddress = (row) => {
  if (row?.venueAddress) return row.venueAddress;
  if (row?.venue) return row.venue;
  if (row?.address) return row.address;

  const addr = row?.userAddress || {};
  const joined = [
    addr?.address1,
    addr?.address2,
    addr?.street,
    addr?.city,
    addr?.county,
    addr?.postcode,
  ]
    .filter(Boolean)
    .join(", ")
    .trim();

  return joined || "";
};

const getDisplayCounty = (row) => {
  if (row?.county) return row.county;
  if (row?.userAddress?.county) return row.userAddress.county;
  if (row?.eventSheet?.answers?.venue_county)
    return row.eventSheet.answers.venue_county;

  const source = row?.venueAddress || row?.venue || row?.address || "";
  const bits = String(source)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((s) => !/^uk$/i.test(s) && !/^united kingdom$/i.test(s));

  if (bits.length >= 2) {
    const guess = bits[bits.length - 2];
    if (guess && !/^[A-Z]{1,2}\d/i.test(guess)) return guess;
  }

  return "";
};

const getDisplayClientEmails = (row) => {
  if (Array.isArray(row?.clientEmails) && row.clientEmails.length)
    return row.clientEmails;
  const email = getPrimaryEmail(row);
  return email ? [{ email }] : [];
};

const hasContractLink = (row) => {
  const contractUrl =
    row?.contractUrl ||
    row?.pdfUrl ||
    (row?.contract && (row.contract.url || row.contract.href)) ||
    "";
  return Boolean(normalizeUrl(contractUrl));
};

const getPrimaryActKey = (row) => {
  return String(getDisplayActTscName(row) || getDisplayActName(row) || "")
    .trim()
    .toLowerCase();
};

const getMergeKey = (row) => {
  const bookingRef = String(getDisplayBookingRef(row) || "")
    .trim()
    .toLowerCase();
  if (bookingRef) return `ref:${bookingRef}`;

  const email = String(getPrimaryEmail(row) || "")
    .trim()
    .toLowerCase();
  const eventDate = String(getDisplayEventDate(row) || "").slice(0, 10);
  const actKey = getPrimaryActKey(row);
  const names = String(getClientFirstNames(row) || "")
    .trim()
    .toLowerCase();

  return `fallback:${email}|${eventDate}|${actKey}|${names}`;
};

const mergeRowsPreservingAllocations = (base = {}, preferred = {}) => {
  const merged = { ...base, ...preferred };
  const mergeAssignmentLists = (...lists) => {
    const combined = lists.flatMap((items) => Array.isArray(items) ? items : []);
    const byIdentity = new Map();
    combined.forEach((member, index) => {
      const role = String(member?.role || member?.instrument || "").trim().toLowerCase();
      const identity =
        (member?.roleSlotId && `slot:${member.roleSlotId}`) ||
        (member?.musicianId && `musician:${member.musicianId}:${role}`) ||
        (member?.email && `email:${String(member.email).toLowerCase()}:${role}`) ||
        (member?.name && `name:${String(member.name).toLowerCase()}:${role}`) ||
        `row:${index}`;
      const existing = byIdentity.get(identity);
      byIdentity.set(identity, existing ? { ...existing, ...member } : member);
    });
    return Array.from(byIdentity.values());
  };
  const mergeAssignments = (key) =>
    mergeAssignmentLists(base?.[key], preferred?.[key]);

  merged.allocationHolds = (preferred?.bookingBoardItemId ? preferred.allocationHolds : base?.bookingBoardItemId ? base.allocationHolds : preferred.allocationHolds || base.allocationHolds) || [];
  merged.assignedMusicians = mergeAssignments("assignedMusicians");
  merged.bookingMusicians = mergeAssignments("bookingMusicians");
  merged.bandLineup = mergeAssignments("bandLineup");

  const preferredDetails = preferred?.bookingDetails || {};
  const baseDetails = base?.bookingDetails || {};
  merged.bookingDetails = {
    ...baseDetails,
    ...preferredDetails,
    assignedMusicians: mergeAssignmentLists(
      baseDetails?.assignedMusicians,
      preferredDetails?.assignedMusicians,
      merged.assignedMusicians,
    ),
  };

  return merged;
};

const chooseBetterRow = (current, incoming) => {
  if (!current) return incoming;
  if (!incoming) return current;

  const currentHasContract = hasContractLink(current);
  const incomingHasContract = hasContractLink(incoming);

  if (incomingHasContract && !currentHasContract)
    return mergeRowsPreservingAllocations(current, incoming);
  if (currentHasContract && !incomingHasContract)
    return mergeRowsPreservingAllocations(incoming, current);

  const currentScore = [
    currentHasContract,
    Boolean(getDisplayGross(current)),
    Boolean(getDisplayDeposit(current)),
    Boolean(getDisplayActName(current) || getDisplayActTscName(current)),
    Boolean(getDisplayAddress(current)),
    Boolean(getPrimaryEmail(current)),
    Boolean(current?.eventType),
    Boolean(current?.lineupSelected || current?.actsSummary?.[0]?.lineupLabel),
  ].filter(Boolean).length;

  const incomingScore = [
    incomingHasContract,
    Boolean(getDisplayGross(incoming)),
    Boolean(getDisplayDeposit(incoming)),
    Boolean(getDisplayActName(incoming) || getDisplayActTscName(incoming)),
    Boolean(getDisplayAddress(incoming)),
    Boolean(getPrimaryEmail(incoming)),
    Boolean(incoming?.eventType),
    Boolean(
      incoming?.lineupSelected || incoming?.actsSummary?.[0]?.lineupLabel,
    ),
  ].filter(Boolean).length;

  if (incomingScore > currentScore)
    return mergeRowsPreservingAllocations(current, incoming);
  if (currentScore > incomingScore)
    return mergeRowsPreservingAllocations(incoming, current);

  const currentUpdated =
    new Date(current?.updatedAt || current?.createdAt || 0).getTime() || 0;
  const incomingUpdated =
    new Date(incoming?.updatedAt || incoming?.createdAt || 0).getTime() || 0;

  if (incomingUpdated >= currentUpdated)
    return mergeRowsPreservingAllocations(current, incoming);
  return mergeRowsPreservingAllocations(incoming, current);
};

const isInternalTestBooking = (row) => {
  const email = getPrimaryEmail(row).toLowerCase();
  const actName = getDisplayActName(row).toLowerCase();
  const actTscName = getDisplayActTscName(row).toLowerCase();
  const bookingRef = String(getDisplayBookingRef(row) || "").toLowerCase();
  const clientName = String(getClientFirstNames(row) || "").toLowerCase();
  const bookerName = String(row?.bookerName || "").toLowerCase();

  return (
    email.endsWith("@thesupremecollective.co.uk") ||
    email.includes("rhona") ||
    email.includes("downie") ||
    bookingRef.includes("downie") ||
    clientName.includes("downie") ||
    bookerName.includes("downie") ||
    actName.startsWith("test ") ||
    actTscName.startsWith("test ")
  );
};

const fmtOrdinal = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  const day = d.getDate();
  const j = day % 10,
    k = day % 100;
  const suffix =
    j === 1 && k !== 11
      ? "st"
      : j === 2 && k !== 12
        ? "nd"
        : j === 3 && k !== 13
          ? "rd"
          : "th";
  return d
    .toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
    })
    .replace(String(day), `${day}${suffix}`);
};
const fmtShort = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return isNaN(d)
    ? "—"
    : d.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
};

// --- Helpers for URL normalization, lineup, event sheet summary ---
const normalizeUrl = (u) => {
  if (!u || typeof u !== "string") return "";
  const s = u.trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  // if it looks like a cloudinary or absolute path missing protocol
  if (s.startsWith("//")) return `https:${s}`;
  // otherwise treat as API-relative
  return `${API_BASE.replace(/\/api$/, "")}${s.startsWith("/") ? s : `/${s}`}`;
};

const getPaymentUrl = (row) => {
  const raw =
    // Stripe hosted invoice / balance links (preferred)
    row?.payments?.balanceInvoiceUrl ||
    row?.payments?.hosted_invoice_url ||
    row?.balanceInvoiceUrl ||
    // Generic invoice hosted URL
    row?.payments?.invoiceUrl ||
    row?.invoiceUrl ||
    // Legacy / manual
    row?.paymentLink ||
    row?.checkoutUrl ||
    row?.stripeCheckoutUrl ||
    row?.payments?.checkoutUrl ||
    row?.payments?.paymentLink ||
    "";

  return normalizeUrl(raw);
};

const getInvoiceUrl = (row) => {
  const hasBoardInvoice =
    row?.invoicePdfUrl || row?.invoiceUrl || row?.payments?.boardInvoicePdfUrl;
  const bookingBoardItemId = getBookingBoardItemId(row);

  if (bookingBoardItemId && hasBoardInvoice) {
    return `${API_BASE}/invoices/board-invoice/${bookingBoardItemId}`;
  }

  const raw =
    row?.payments?.balanceInvoicePdfUrl ||
    row?.payments?.invoice_pdf ||
    row?.balanceInvoicePdfUrl ||
    row?.invoicePdfUrl ||
    row?.invoiceUrl ||
    row?.invoice?.pdfUrl ||
    row?.invoice?.url ||
    "";

  return normalizeUrl(raw);
};

const getExtrasInvoiceUrl = (row) => {
  const hasExtrasInvoice =
    row?.extrasInvoicePdfUrl ||
    row?.extrasInvoiceUrl ||
    row?.payments?.extrasInvoicePdfUrl;
  const bookingBoardItemId = getBookingBoardItemId(row);

  if (bookingBoardItemId && hasExtrasInvoice) {
    return `${API_BASE}/invoices/board-invoice/${bookingBoardItemId}?invoiceType=extras`;
  }

  return normalizeUrl(row?.extrasInvoicePdfUrl || row?.extrasInvoiceUrl || "");
};

const isBookingPaid = (row) =>
  Boolean(
    row?.payments?.balancePaymentReceived ||
    row?.payments?.invoicePaid ||
    row?.balancePaid ||
    row?.balanceStatus === "paid",
  );

const toDateInputValue = (value) => {
  if (!value) return new Date().toLocaleDateString("en-CA");
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? new Date().toLocaleDateString("en-CA")
    : date.toLocaleDateString("en-CA");
};

function ReceiptOptionsModal({ value, onChange, onCancel, onConfirm, saving }) {
  if (!value?.row) return null;
  const email = getPrimaryEmail(value.row);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-4">
      <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl">
        <h2 className="text-lg font-semibold text-gray-900">Generate receipt</h2>
        <p className="mt-1 text-sm text-gray-600">
          {getDisplayBookingRef(value.row)}
          {email ? ` • ${email}` : " • No client email saved"}
        </p>

        <label className="mt-5 block text-sm font-medium text-gray-700">
          Date payment was received
        </label>
        <input
          type="date"
          className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2"
          value={value.paymentDate}
          onChange={(event) => onChange({ ...value, paymentDate: event.target.value })}
        />

        <label className="mt-4 flex items-start gap-3 rounded-lg border border-gray-200 p-3">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4"
            checked={value.sendReceipt}
            disabled={!email}
            onChange={(event) => onChange({ ...value, sendReceipt: event.target.checked })}
          />
          <span>
            <span className="block text-sm font-medium text-gray-800">Send receipt to the client</span>
            <span className="block text-xs text-gray-500">
              {email ? `The receipt will be emailed to ${email}.` : "Add a client email before sending."}
            </span>
          </span>
        </label>

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="rounded border px-4 py-2 text-sm" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
          <button
            type="button"
            className="rounded bg-purple-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            onClick={onConfirm}
            disabled={saving || !value.paymentDate}
          >
            {saving ? "Generating…" : value.sendReceipt ? "Generate and send" : "Generate receipt"}
          </button>
        </div>
      </div>
    </div>
  );
}

const buildFullLineup = (row) => {
  const label =
    lineupDisplayLabel(row) ||
    row?.actsSummary?.[0]?.lineupLabel ||
    row?.actsSummary?.[0]?.lineup?.actSize ||
    "";

  const parts = Array.isArray(row?.lineupComposition)
    ? [...row.lineupComposition]
    : Array.isArray(row?.actsSummary?.[0]?.lineup?.bandMembers)
      ? row.actsSummary[0].lineup.bandMembers
          .map((m) => m?.instrument)
          .filter(Boolean)
      : [];

  const serviceBits = [];
  const extras = Array.isArray(row?.extras)
    ? row.extras
    : Array.isArray(row?.bookingDetails?.extras)
      ? row.bookingDetails.extras
      : Array.isArray(row?.actsSummary?.[0]?.selectedExtras)
        ? row.actsSummary[0].selectedExtras
        : [];

  const namesFromExtras = (extras || [])
    .map((x) => (typeof x === "string" ? x : x?.name || x?.key || ""))
    .filter(Boolean)
    .map((s) => String(s).toLowerCase());

  const hasSoundEng =
    /sound\s*eng/i.test(namesFromExtras.join(" ")) ||
    row?.services?.soundEngineering ||
    row?.bookingDetails?.soundEngineeringBooked ||
    row?.actsSummary?.[0]?.bandMembers?.some?.(
      (m) =>
        Array.isArray(m?.additionalRoles) &&
        m.additionalRoles.some((r) =>
          /sound\s*eng/i.test(String(r?.role || "")),
        ),
    ) ||
    row?.actsSummary?.[0]?.lineup?.bandMembers?.some?.(
      (m) =>
        Array.isArray(m?.additionalRoles) &&
        m.additionalRoles.some((r) =>
          /sound\s*eng/i.test(String(r?.role || "")),
        ),
    );

  if (hasSoundEng) {
    serviceBits.push("sound engineering");
  }

  serviceBits.push("band management services");

  const lineupBits = [];
  if (label) lineupBits.push(label);
  if (parts.length) lineupBits.push(parts.join(", "));
  if (serviceBits.length) lineupBits.push(`with ${serviceBits.join(" and ")}`);
  return lineupBits.filter(Boolean).join(", ");
};

const summariseEventSheetFirstSection = (row) => {
  const ans = row?.eventSheet?.answers || {};
  const p1 = [ans.partner1_first, ans.partner1_last].filter(Boolean).join(" ");
  const p2 = [ans.partner2_first, ans.partner2_last].filter(Boolean).join(" ");
  const intro = ans.introduced_as || "";
  const bits = [];
  if (p1 || p2) bits.push([p1, p2].filter(Boolean).join(" & "));
  if (intro) bits.push(`Introduced as: ${intro}`);
  return bits.join(" • ");
};

const Tag = ({ children }) => (
  <span className="inline-block px-2 py-1 text-xs rounded border">
    {children}
  </span>
);

const cellClass = "px-2 py-2 whitespace-nowrap align-top";

const BOOKING_BOARD_COLUMNS = [
  "Client",
  "Booking ref",
  "Event sheet",
  "Draft setlist link",
  "WhatsApp group link",
  "Contract",
  "Enquiry date",
  "Booking date",
  "Event date",
  "Song suggestions due",
  "Gross",
  "Deposit / part paid",
  "Balance",
  "Commission",
  "VAT",
  "Funds held",
  "Booking source / agency",
  "Contact type",
  "Website automations",
  "Client email",
  "Billing address",
  "Event type",
  "Act",
  "Public act name",
  "Venue address",
  "County",
  "Band size",
  "Lineup",
  "Times",
  "Booking details",
  "DJ services",
  "Allocation",
  "Review",
  "Client payment",
  "Band payment",
  "Documents",
  "Invoice actions",
  "Row actions",
];

// One shared width map keeps the sticky heading strip aligned with every
// editable control in the nested booking rows.
const BOOKING_BOARD_COLUMN_WIDTHS = [
  180, 150, 150, 260, 260, 100, 150, 150, 150, 170, 180, 150, 150, 160, 110, 160, 150,
  180, 180, 230, 260, 160, 180, 180, 280, 140, 100, 220, 220, 440, 150, 480,
  160, 200, 180, 200, 220, 160,
];
const BOOKING_BOARD_GRID_TEMPLATE = BOOKING_BOARD_COLUMN_WIDTHS.map(
  (width) => `${width}px`,
).join(" ");
const BOOKING_BOARD_WIDTH = BOOKING_BOARD_COLUMN_WIDTHS.reduce(
  (sum, width) => sum + width,
  0,
);

const inputClass =
  "w-full min-w-[105px] rounded-md border border-gray-200 bg-white px-2 py-1.5 text-xs whitespace-nowrap focus:border-sky-400 focus:ring-1 focus:ring-sky-100";

const stickyCol1 = "sticky left-0 z-20 bg-white";
const stickyCol2 = "sticky left-[140px] z-20 bg-white";
const stickyHead1 = "sticky left-0 top-0 z-40 bg-gray-50";
const stickyHead2 = "sticky left-[140px] top-0 z-40 bg-gray-50";

function InlineInput({
  value = "",
  placeholder = "",
  className = "",
  onCommit,
  onChange,
  type = "text",
  readOnly = false,
}) {
  const [v, setV] = useState(value || "");

  useEffect(() => {
    setV(value || "");
  }, [value]);

  const editable =
    typeof onCommit === "function" || typeof onChange === "function";

  return (
    <input
      type={type}
      step={type === "time" ? 300 : undefined}
      placeholder={placeholder}
      value={v}
      readOnly={readOnly || !editable}
      className={`${inputClass} ${
        editable ? "bg-white text-gray-900" : "bg-gray-50 text-gray-600"
      } ${className}`}
      onChange={(e) => {
        setV(e.target.value);
        if (onChange) onChange(e);
      }}
      onBlur={() => {
        if (!onCommit) return;
        const next = String(v || "").trim();
        const prev = String(value || "").trim();
        if (next !== prev) onCommit(next);
      }}
    />
  );
}


function LineupCompositionEditor({ row, onCommit }) {
  const [slots, setSlots] = useState(null);
  const [saving, setSaving] = useState(false);
  const currentSlots = slots || lineupSlotsFromRow(row);
  const patch = buildBespokeLineupPatch(currentSlots);
  return (
    <div className="flex min-w-[240px] flex-col gap-1.5">
      {row?.lineupMode === "bespoke" ? <div className="px-2 py-1 text-sm font-medium">{lineupDisplayLabel(row)}</div> :
        <InlineInput value={row?.lineupSelected || ""} placeholder="Lineup"
          onCommit={(lineupSelected) => onCommit({ lineupSelected })} />}
      <details className="rounded-md border border-gray-200 bg-gray-50 p-2 text-[11px]">
        <summary className="cursor-pointer font-medium">Customise musician slots</summary>
        <div className="mt-2 flex flex-col gap-2">
          <BookingLineupSlotsEditor slots={currentSlots} onChange={setSlots} disabled={saving}
            label={slots ? patch.lineupSelected : row?.lineupSelected || patch.lineupSelected} />
          <p className="text-gray-500">Changes apply to this booking’s staffing and event sheet. The agreed price and existing musician assignments are kept.</p>
          {slots && <div className="flex gap-2">
            <button type="button" className="rounded bg-black px-2 py-1 text-white disabled:opacity-40"
              disabled={!patch.bandSize || saving} onClick={async () => {
                setSaving(true);
                try {
                  const saved = await onCommit(patch);
                  if (saved !== false) setSlots(null);
                } finally { setSaving(false); }
              }}>{saving ? "Saving…" : "Save lineup"}</button>
            <button type="button" className="rounded border px-2 py-1" disabled={saving} onClick={() => setSlots(null)}>Cancel</button>
          </div>}
        </div>
      </details>
    </div>
  );
}

function ReadOnlyInput({
  value,
  placeholder,
  className = "",
  onCommit,
  type = "text",
}) {
  const [v, setV] = useState(value || "");

  useEffect(() => {
    setV(value || "");
  }, [value]);

  return (
    <input
      type={type}
      step={type === "time" ? 300 : undefined}
      className={`${inputClass} ${className}`}
      placeholder={placeholder}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        const next = String(v || "").trim();
        const prev = String(value || "").trim();
        if (next !== prev) onCommit(next);
      }}
    />
  );
}

const isValidObjectIdString = (value) =>
  /^[a-f\d]{24}$/i.test(String(value || "").trim());

const getExtrasFromRow = (row) => {
  if (Array.isArray(row?.actsSummary?.[0]?.selectedExtras)) {
    return row.actsSummary[0].selectedExtras.map((extra, index) => ({
      id: `${extra?.key || extra?.name || "extra"}-${index}`,
      key: extra?.key || "",
      name: extra?.name || extra?.key || "Extra",
      quantity: Number(extra?.quantity || 1) || 1,
      price: Number(extra?.price || 0) || 0,
      passThroughGross: Number(extra?.passThroughGross || 0) || 0,
      managementGross: Number(extra?.managementGross || 0) || 0,
      paidAmount: Number(extra?.paidAmount || 0) || 0,
      paidAt: extra?.paidAt ? String(extra.paidAt).slice(0, 10) : "",
      addsMusician: extra?.addsMusician === true,
      musicianRole: extra?.musicianRole || "",
      refundableDeposit: Boolean(extra?.refundableDeposit),
      finishTime: extra?.finishTime || "",
      arrivalTime: extra?.arrivalTime || "",
      category: extra?.category || "",
      pricingMode: extra?.pricingMode || "flat",
      appliedMinutes: Number(extra?.appliedMinutes || 0) || 0,
      billableMemberCount: Number(extra?.billableMemberCount || 0) || 0,
      payoutMemberIds: Array.isArray(extra?.payoutMemberIds)
        ? extra.payoutMemberIds.map((id) => String(id))
        : [],
      payoutMemberNames: Array.isArray(extra?.payoutMemberNames)
        ? extra.payoutMemberNames
        : [],
      paLateStay: extra?.paLateStay || null,
      includeOnMainInvoice: extra?.includeOnMainInvoice !== false,
      includeOnExtrasInvoice: extra?.includeOnExtrasInvoice !== false,
    }));
  }

  if (Array.isArray(row?.bookingDetails?.extras)) {
    return row.bookingDetails.extras.map((extra, index) => ({
      id: `${extra?.key || extra?.name || "extra"}-${index}`,
      key: extra?.key || "",
      name: extra?.name || extra?.key || "Extra",
      quantity: Number(extra?.quantity || 1) || 1,
      price: Number(extra?.price || 0) || 0,
      passThroughGross: Number(extra?.passThroughGross || 0) || 0,
      managementGross: Number(extra?.managementGross || 0) || 0,
      paidAmount: Number(extra?.paidAmount || 0) || 0,
      paidAt: extra?.paidAt ? String(extra.paidAt).slice(0, 10) : "",
      addsMusician: extra?.addsMusician === true,
      musicianRole: extra?.musicianRole || "",
      refundableDeposit: Boolean(extra?.refundableDeposit),
      finishTime: extra?.finishTime || "",
      arrivalTime: extra?.arrivalTime || "",
      category: extra?.category || "",
      pricingMode: extra?.pricingMode || "flat",
      appliedMinutes: Number(extra?.appliedMinutes || 0) || 0,
      billableMemberCount: Number(extra?.billableMemberCount || 0) || 0,
      payoutMemberIds: Array.isArray(extra?.payoutMemberIds)
        ? extra.payoutMemberIds.map((id) => String(id))
        : [],
      payoutMemberNames: Array.isArray(extra?.payoutMemberNames)
        ? extra.payoutMemberNames
        : [],
      paLateStay: extra?.paLateStay || null,
      includeOnMainInvoice: extra?.includeOnMainInvoice !== false,
      includeOnExtrasInvoice: extra?.includeOnExtrasInvoice !== false,
    }));
  }

  return [];
};

const getExtraConfigFromAnyShape = (extrasSource, key) => {
  if (!extrasSource || !key) return null;

  if (typeof extrasSource?.get === "function") {
    const value = extrasSource.get(key);
    if (value == null) return null;
    return typeof value === "number"
      ? { price: value, complimentary: false }
      : value;
  }

  if (typeof extrasSource === "object" && !Array.isArray(extrasSource)) {
    const value = extrasSource[key];
    if (value == null) return null;
    return typeof value === "number"
      ? { price: value, complimentary: false }
      : value;
  }

  return null;
};

const getActExtrasCatalog = (row) => {
  return (
    row?.actData?.extras ||
    row?.act?.extras ||
    row?.selectedAct?.extras ||
    row?.actsSummary?.[0]?.actData?.extras ||
    row?.actsSummary?.[0]?.act?.extras ||
    null
  );
};

const getPerformerCountForLateFees = (row) => {
  const members =
    row?.actsSummary?.[0]?.lineup?.bandMembers ||
    row?.actsSummary?.[0]?.bandMembers ||
    [];

  const nonManagers = members.filter((member) => {
    const instrument = String(member?.instrument || "");
    const roles = Array.isArray(member?.additionalRoles)
      ? member.additionalRoles
      : [];
    const looksManager =
      /manager|management/i.test(instrument) ||
      roles.some((r) => /manager|management/i.test(String(r?.role || "")));
    return !looksManager;
  });

  return nonManagers.length || members.length || 0;
};

const getLineupMemberOptions = (row) => {
  const members =
    row?.actsSummary?.[0]?.lineup?.bandMembers ||
    row?.actsSummary?.[0]?.bandMembers ||
    [];

  return members.map((member, index) => {
    const rawId = member?.musicianId || member?._id || member?.id || "";

    const persistableId = isValidObjectIdString(rawId) ? String(rawId) : "";
    const fallbackId = `${member?.firstName || "member"}-${member?.lastName || ""}-${index}`;
    const id = persistableId || fallbackId;

    const name =
      [member?.firstName, member?.lastName].filter(Boolean).join(" ").trim() ||
      member?.name ||
      `Member ${index + 1}`;

    const role = member?.instrument || member?.role || "";

    return {
      id,
      persistableId,
      name,
      role,
      label: role ? `${name} — ${role}` : name,
    };
  });
};

const getBandExtraOptions = (row) => {
  const extrasCatalog = getActExtrasCatalog(row);
  const performerCount = getPerformerCountForLateFees(row);
  const basePerformance =
    row?.actsSummary?.[0]?.performance || row?.performanceTimes || {};

  const paOption = {
    key: "pa_and_lights_hire",
    name: "PA & Lights Hire",
    quantity: 1,
    price: 0,
    finishTime: basePerformance?.paLightsFinishTime || "",
    arrivalTime: basePerformance?.arrivalTime || "",
    type: "flat",
  };

  const lateStayConfig = getExtraConfigFromAnyShape(
    extrasCatalog,
    "late_stay_60min_per_band_member",
  );
  const lateStayPricePerHour = Number(lateStayConfig?.price || 0) || 0;
  const lateStayFeeGross =
    lateStayPricePerHour > 0 && performerCount > 0
      ? Math.ceil(lateStayPricePerHour * performerCount * 1.33)
      : 0;

  const options = [
    paOption,
    {
      key: "late_stay_60min_per_band_member",
      name: "Late Stay Fee",
      quantity: 1,
      price: lateStayFeeGross,
      finishTime: "",
      arrivalTime: "",
      type: "late_stay",
      meta: {
        performerCount,
        netPerBandMember: lateStayPricePerHour,
      },
    },
  ];

  const otherKeys = [
    "sound_engineering_for_another_act with your acts PA",
    "wired_mic for speeches",
    "wireless_mic for speeches",
    "background_music_playlist",
    "up_to_3_hours_manned_playlist",
    "up_to_3_hours_band_member_DJ",
    "extra_30min_performance_per_band_member",
    "extra_40min_performance_per_band_member",
    "extra_60min_performance_per_band_member",
    "early_arrival_60min_per_band_member",
    "extra_song_request_per_band_member",
    "speedy_setup (60mins) - roadie and engineer duties only (travel added on top later for additional team member)",
  ];

  otherKeys.forEach((key) => {
    const config = getExtraConfigFromAnyShape(extrasCatalog, key);
    if (!config) return;

    const basePrice = Number(config?.price || 0) || 0;
    const complimentary = Boolean(config?.complimentary);
    const grossPrice = complimentary ? 0 : Math.ceil(basePrice * 1.33);

    options.push({
      key,
      name: key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      quantity: 1,
      price: grossPrice,
      finishTime: "",
      arrivalTime: "",
      type: "flat",
    });
  });

  return options;
};

const INVOICE_COMPANIES = {
  TSC: {
    label: "The Supreme Collective",
    vatRate: 0,
  },
  BMM: {
    label: "Bamboo Music Management",
    vatRate: 0.2,
  },
};

const BMM_VAT_REGISTRATION_DATE_ISO = "2026-02-07";

const toISODateInput = (value) => {
  if (!value) return "";
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? ""
    : parsed.toISOString().slice(0, 10);
};

const getEditableBookingDate = (row) =>
  toISODateInput(
    row?.bookingDateISO ||
      row?.bookingDate ||
      row?.invoiceDateISO ||
      row?.invoiceDate ||
      row?.payments?.boardInvoiceCreatedAt ||
      row?.createdAt,
  );

const getVatRateForBookingDate = (invoiceCompany, bookingDateISO) => {
  if (String(invoiceCompany || "TSC").toUpperCase() !== "BMM") return 0;
  if (!bookingDateISO) return INVOICE_COMPANIES.BMM.vatRate;

  return bookingDateISO < BMM_VAT_REGISTRATION_DATE_ISO
    ? 0
    : INVOICE_COMPANIES.BMM.vatRate;
};

const buildEditStateFromRow = (row) => {
  const gross = getDisplayGross(row);
  const depositFromBackend = getDisplayDeposit(row);
  const deposit =
    depositFromBackend != null
      ? depositFromBackend
      : agentTakesDeposit(row) && gross
        ? Math.ceil((Number(gross) - 50) * 0.2) + 50
        : 0;

  const performance = {
    ...(row?.actsSummary?.[0]?.performance || {}),
    ...(row?.performanceTimes || {}),
  };

  const split = getAccountingSplit(row, gross, depositFromBackend ?? deposit);

  const invoiceCompany = String(
    row?.invoiceCompany || row?.accounting?.invoiceCompany || "TSC",
  ).toUpperCase();

  const defaultVatRate = INVOICE_COMPANIES[invoiceCompany]?.vatRate ?? 0;
  const bookingDateISO = getEditableBookingDate(row);
  const vatRate = bookingDateISO
    ? getVatRateForBookingDate(invoiceCompany, bookingDateISO)
    : Number(row?.accounting?.vatRate ?? defaultVatRate);

  const commissionGross = clamp0(split?.commissionGross);
  const passThroughGross = clamp0(split?.passThroughGross);

  // This is the “core” gross excluding extras/manual adjustments
  const coreGross = commissionGross + passThroughGross;

  return {
    _id: row?._id,
    bookingRef: getDisplayBookingRef(row),
    clientFirstNames: getClientFirstNames(row),
    contactRole: row?.contactRole || "direct_client",
    siteAutomationsEnabled: row?.siteAutomationsEnabled !== false,
    playlistService:
      row?.bookingDetails?.playlistService ||
      (row?.bookingDetails?.djServicesBooked ? "pro_dj" : ""),
    eventSheetLink: row?.eventSheetLink || "",
    draftSetlistLink: row?.draftSetlistLink || "",
    whatsappGroupLink: row?.whatsappGroupLink || "",
    clientAddress: row?.clientAddress || "",
    extrasBillingName: row?.extrasBillingName || "",
    extrasBillingEmail: row?.extrasBillingEmail || "",
    extrasBillingAddress: row?.extrasBillingAddress || "",
    actName: getDisplayActName(row),
    actTscName: getDisplayActTscName(row),
    eventDate: getDisplayEventDate(row),
    eventDateISO: String(getDisplayEventDate(row) || "").slice(0, 10),
    bookingDateISO,
    invoiceDateISO: bookingDateISO,
    invoiceDueDateISO: String(
      row?.invoiceDueDateISO ||
        row?.invoiceDueDate ||
        row?.dueDateISO ||
        row?.dueDate ||
        "",
    ).slice(0, 10),
    songSuggestionsDueDateISO: String(row?.songSuggestionsDueDateISO || "").slice(0, 10),
    baseGross: Number(row.originalBookingTotal ?? coreGross ?? 0),
    depositAmount: Number(deposit || 0),
    eventType: row?.eventType || "",
    venueAddress: getDisplayAddress(row),
    arrivalTime: performance?.arrivalTime || getDisplayArrivalTime(row) || "",
    startTime: performance?.startTime || "",
    finishTime: performance?.finishTime || getDisplayFinishTime(row) || "",
    paLightsFinishTime: performance?.paLightsFinishTime || "",
    paLightsFinishDayOffset:
      Number(performance?.paLightsFinishDayOffset || 0) || 0,
    extras: getExtrasFromRow(row),
    lateStayAppliesTo: "whole_band",
    selectedLateStayMembers: [],
    assignedMusicians: getBookingMemberTags(row),
    assignedMusiciansText: formatBookingMemberTags(row),
    manualAdjustmentLabel: "",
    manualAdjustmentAmount: "",
    notes: row?.notes || "",
    invoiceCompany,
    vatRate,
    commissionGross,
    passThroughGross,
    coreGross,
  };
};

const getRolesFromLineupLabel = (value = "") => {
  const text=String(value).match(/\(([^)]+)\)/)?.[1]||String(value).split(':')[1]||'';
  return text.replace(/,?\s*with up to.*$/i,'').split(/,|\s+and\s+|\s*&\s*/).flatMap(raw=>{
    const value=raw.trim();if(!value)return[];
    const m=value.match(/^(\d+)\s*x\s*(.+)$/i);return Array(Math.min(20,Number(m?.[1]||1))).fill(m?.[2]||value);
  });
};
const ALLOCATION_DUTY_OPTIONS = [
  "Band leading",
  "DJ with mixing console/decks",
  "Sound engineering",
  "PA provision",
  "Lighting provision",
];

const getBookingRoleSlots = (row = {}) => {
  const explicit = Array.isArray(row.lineupComposition)
    ? row.lineupComposition
    : [];
  const lineupMembers =
    row?.actsSummary?.[0]?.lineup?.bandMembers ||
    row?.actsSummary?.[0]?.bandMembers ||
    [];
  const assignedRoles = getBookingMemberTags(row).map(
    (member) => member?.role || member?.instrument || "",
  );
  const labelRoles = getRolesFromLineupLabel(
    row?.lineupSelected || row?.actsSummary?.[0]?.lineupLabel || "",
  );
  const roles = explicit.length
    ? explicit
    : lineupMembers.length
      ? lineupMembers.map((member) => member?.instrument || member?.role || "")
      : labelRoles.length
        ? labelRoles
        : assignedRoles;
  const counts = new Map();
  return effectiveLineupRoles(row, roles)
    .map(normaliseAllocationRole)
    .filter((role) => role && !["manager", "admin"].includes(role.toLowerCase()))
    .map((role) => {
      const count = (counts.get(role.toLowerCase()) || 0) + 1;
      counts.set(role.toLowerCase(), count);
      const matchingMembers = lineupMembers.filter(
        (member) =>
          normaliseAllocationRole(member?.instrument || member?.role).toLowerCase() ===
          role.toLowerCase(),
      );
      const sourceMember = matchingMembers[count - 1] || matchingMembers[0];
      return {
        role,
        roleSlotId: `${role.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${count}`,
        originalBandMemberId: sourceMember?._id || "",
        fee: Number(sourceMember?.fee || sourceMember?.gigFee || 0) || 0,
        // additionalRoles describes what the musician is capable of providing,
        // not what this booking has purchased. Booking duties must be selected
        // explicitly and then persisted on the assignment.
        duties: [],
      };
    });
};

function RoleAllocationCell({ row }) {
  const slots = useMemo(() => getBookingRoleSlots(row), [row]);
  const [assignments, setAssignments] = useState(() => getBookingMemberTags(row));
  const [isExpanded, setIsExpanded] = useState(false);
  const [activeSlot, setActiveSlot] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [offerHistory, setOfferHistory] = useState([]);
  const [originalSuggestions, setOriginalSuggestions] = useState({});
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState("");
  const [error, setError] = useState("");
  const [slotDrafts, setSlotDrafts] = useState({});
  const [allocationHolds,setAllocationHolds]=useState(row?.allocationHolds||[]);
  const [holdDrafts,setHoldDrafts]=useState({});
  const isHeld=slot=>allocationHolds.find(h=>h.active&&h.roleSlotId===slot.roleSlotId&&(!h.until||new Date(h.until)>new Date()));
  const saveHold=async(slot,active)=>{
    const draft=holdDrafts[slot.roleSlotId]||{};
    setSending(slot.roleSlotId);setError('');
    try{
      const response=await fetch(`${API_BASE}/allocations/bookings/${row.bookingBoardItemId||row._id}/hold`,{method:'POST',headers:{...buildAuthHeaders(),'Content-Type':'application/json'},credentials:'include',body:JSON.stringify({roleSlotId:slot.roleSlotId,active,reason:draft.reason||'',until:draft.until?new Date(draft.until).toISOString():null})});
      const data=await response.json();if(!response.ok||!data.success)throw Error(data.message||'Could not save allocation hold');
      setAllocationHolds(data.allocationHolds||[]);
      window.dispatchEvent(new Event('booking-updated'));
    }catch(e){setError(e.message);}finally{setSending('');}
  };
  const [newContact, setNewContact] = useState({ name: "", email: "", phone: "" });
  const [whatsappGroupLink, setWhatsappGroupLink] = useState(
    row?.whatsappGroupLink || "",
  );
  const [sharingWhatsappGroup, setSharingWhatsappGroup] = useState(false);
  const [whatsappGroupMessage, setWhatsappGroupMessage] = useState("");

  useEffect(() => {
    setAssignments(getBookingMemberTags(row));
    setAllocationHolds(row?.allocationHolds||[]);
    setWhatsappGroupLink(row?.whatsappGroupLink || "");
  }, [row]);

  useEffect(() => {
    if (!isExpanded || !row?._id || !slots.length) return;
    let cancelled = false;

    Promise.all(
      slots.map(async (slot) => {
        const params = new URLSearchParams({
          bookingBoardItemId: String(row._id),
          role: slot.role,
          roleSlotId: slot.roleSlotId,
        });
        const response = await fetch(
          `${API_BASE}/allocations/role-candidates?${params.toString()}`,
          { headers: buildAuthHeaders(), credentials: "include" },
        );
        const json = await response.json().catch(() => null);
        const candidates = response.ok && Array.isArray(json?.candidates)
          ? json.candidates
          : [];
        return [
          slot.roleSlotId,
          candidates.find((candidate) => candidate.source === "primary") || null,
        ];
      }),
    ).then((entries) => {
      if (!cancelled) setOriginalSuggestions(Object.fromEntries(entries));
    }).catch(() => {
      if (!cancelled) setOriginalSuggestions({});
    });

    return () => {
      cancelled = true;
    };
  }, [isExpanded, row?._id, slots]);

  const getSlotDraft = (slot, assignment) =>
    slotDrafts[slot.roleSlotId] || {
      fee: Number(assignment?.fee ?? slot.fee ?? 0) || 0,
      duties: Array.from(new Set(
        assignment ? (assignment?.duties || []) : (slot.duties || []),
      )),
    };

  const updateSlotDraft = (slot, assignment, changes) => {
    setSlotDrafts((current) => ({
      ...current,
      [slot.roleSlotId]: {
        ...getSlotDraft(slot, assignment),
        ...changes,
      },
    }));
  };

  const findAssignment = (slot, slotIndex) => {
    const exact = assignments.find(
      (member) => member?.roleSlotId === slot.roleSlotId,
    );
    if (exact) return exact;

    const sameRole = assignments.filter(
      (member) => allocationMatchesRoleSlot(member, slot),
    );

    if (sameRole.length === 1) return sameRole[0];

    const sameOrdinal = sameRole.find((member) => {
      const memberOrdinal = String(member?.roleSlotId || "").match(/-(\d+)$/)?.[1];
      const slotOrdinal = String(slot?.roleSlotId || "").match(/-(\d+)$/)?.[1];
      return memberOrdinal && slotOrdinal && memberOrdinal === slotOrdinal;
    });
    if (sameOrdinal) return sameOrdinal;

    // Legacy allocations did not have slot IDs. Only use the positional
    // fallback when every matching allocation is legacy; otherwise an exact
    // assignment from one repeated role would leak into its sibling card.
    if (sameRole.some((member) => member?.roleSlotId)) return undefined;
    return sameRole[slotIndex];
  };

  const loadCandidates = async (slot, search = "") => {
    setActiveSlot(slot.roleSlotId);
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        bookingBoardItemId: String(row?._id || row?.bookingRef || ""),
        role: slot.role,
        roleSlotId: slot.roleSlotId,
      });
      if (search.trim()) params.set("query", search.trim());
      const response = await fetch(
        `${API_BASE}/allocations/role-candidates?${params.toString()}`,
        { headers: buildAuthHeaders(), credentials: "include" },
      );
      const json = await response.json().catch(() => null);
      if (!response.ok || json?.success === false) {
        throw new Error(json?.message || "Could not load musicians");
      }
      setResults(Array.isArray(json?.candidates) ? json.candidates : []);
      setOfferHistory(Array.isArray(json?.offerHistory) ? json.offerHistory : []);
    } catch (candidateError) {
      setResults([]);
      setOfferHistory([]);
      setError(candidateError?.message || "Could not load musicians");
    } finally {
      setLoading(false);
    }
  };

  const sendOffer = async (slot, candidate) => {
    if(isHeld(slot)){setError("Release this role’s hold before sending requests.");return;}
    if (candidate?.available === false) return;
    const assignment = assignments.find(
      (member) => member?.roleSlotId === slot.roleSlotId,
    );
    const draft = getSlotDraft(slot, assignment);
    if (!(Number(draft.fee) > 0)) {
      setError("Enter a fee above £0 before sending an allocation request.");
      return;
    }
    setSending(slot.roleSlotId);
    setError("");
    try {
      const response = await fetch(`${API_BASE}/allocations/offer-role`, {
        method: "POST",
        headers: { ...buildAuthHeaders(), "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          bookingBoardItemId: row?._id,
          role: slot.role,
          roleSlotId: slot.roleSlotId,
          originalBandMemberId: slot.originalBandMemberId || undefined,
          musicianId: candidate._id || undefined,
          contact: candidate.isNewContact
            ? {
                name: candidate.name,
                email: candidate.email,
                phone: candidate.phone,
              }
            : undefined,
          candidateSource: candidate.source,
          fee: Number(draft.fee || 0) || 0,
          duties: draft.duties || [],
          arrivalTime: getDisplayArrivalTime(row),
          finishTime: getDisplayFinishTime(row),
        }),
      });
      const json = await response.json().catch(() => null);
      if (!response.ok || json?.success === false) {
        throw new Error(json?.message || "Could not send the availability request");
      }
      const savedMusician = json?.musician || candidate;
      const next = {
        musicianId: savedMusician._id,
        name: savedMusician.name || candidate.name,
        email: savedMusician.email || candidate.email,
        phone: savedMusician.phone || candidate.phone,
        role: slot.role,
        instrument: slot.role,
        roleSlotId: slot.roleSlotId,
        status: "offered",
        fee: Number(draft.fee || 0) || 0,
        totalFee: Number(draft.fee || 0) || 0,
        duties: draft.duties || [],
        candidateSource: candidate.source,
        offerRequestId: json.requestId,
      };
      setAssignments((current) => {
        const remaining = current.filter(
          (member) => member?.roleSlotId !== slot.roleSlotId,
        );
        return [...remaining, next];
      });
      setActiveSlot("");
      setResults([]);
      setQuery("");
      setNewContact({ name: "", email: "", phone: "" });
    } catch (offerError) {
      setError(offerError?.message || "Could not send the availability request");
    } finally {
      setSending("");
    }
  };

  const confirmCandidate = async (slot, candidate) => {
    if(isHeld(slot)){setError("Release this role’s hold before allocating a musician.");return;}
    const assignment = assignments.find(
      (member) => member?.roleSlotId === slot.roleSlotId,
    );
    const draft = getSlotDraft(slot, assignment);
    if (!(Number(draft.fee) > 0)) {
      setError("Enter a fee above £0 before manually accepting an allocation.");
      return;
    }
    const displayName =
      candidate?.name || assignment?.name || "this musician";
    if (
      !window.confirm(
        `Manually accept the fee and duties for ${displayName}? This confirms them on the booking and sends their confirmation and shared calendar invitation.`,
      )
    ) {
      return;
    }

    setSending(slot.roleSlotId);
    setError("");
    try {
      const response = await fetch(`${API_BASE}/allocations/confirm-role`, {
        method: "POST",
        headers: { ...buildAuthHeaders(), "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          bookingBoardItemId: row?._id,
          role: slot.role,
          roleSlotId: slot.roleSlotId,
          originalBandMemberId: slot.originalBandMemberId || undefined,
          musicianId: candidate._id,
          fee: Number(draft.fee || 0) || 0,
          duties: draft.duties || [],
          currency: "GBP",
        }),
      });
      const json = await response.json().catch(() => null);
      if (!response.ok || json?.success === false) {
        throw new Error(json?.message || "Could not confirm musician");
      }
      setAssignments((current) => [
        ...current.filter((member) => member?.roleSlotId !== slot.roleSlotId),
        json.musician,
      ]);
      setActiveSlot("");
      setResults([]);
      setQuery("");
    } catch (confirmError) {
      setError(confirmError?.message || "Could not confirm musician");
    } finally {
      setSending("");
    }
  };

  const shareWhatsappGroup = async () => {
    const link = whatsappGroupLink.trim();
    if (!/^https:\/\/chat\.whatsapp\.com\//i.test(link)) {
      setWhatsappGroupMessage("Paste the WhatsApp group invite link first.");
      return;
    }
    setSharingWhatsappGroup(true);
    setWhatsappGroupMessage("");
    try {
      const response = await fetch(
        `${API_BASE}/board/bookings/${row?._id}/whatsapp-group`,
        {
          method: "POST",
          headers: { ...buildAuthHeaders(), "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ whatsappGroupLink: link }),
        },
      );
      const json = await response.json().catch(() => null);
      if (!response.ok || json?.success === false) {
        throw new Error(json?.message || "Could not share the WhatsApp group");
      }
      setWhatsappGroupMessage(json?.message || "WhatsApp group shared with the band.");
    } catch (shareError) {
      setWhatsappGroupMessage(
        shareError?.message || "Could not share the WhatsApp group",
      );
    } finally {
      setSharingWhatsappGroup(false);
    }
  };

  if (!slots.length) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
        <div className="font-semibold">Lineup roles needed</div>
        <div className="mt-1 text-[11px]">Add a lineup to create role slots</div>
      </div>
    );
  }

  const allocationRows = (() => {
    const seen = new Map();
    return slots.map((slot) => {
      const roleKey = slot.role.toLowerCase();
      const roleIndex = seen.get(roleKey) || 0;
      seen.set(roleKey, roleIndex + 1);
      return {
        slot,
        roleIndex,
        assignment: findAssignment(slot, roleIndex),
      };
    });
  })();
  const isConfirmedAllocation = (assignment) =>
    ["accepted", "confirmed"].includes(
      String(assignment?.status || "").toLowerCase(),
    );
  const hasPendingCalendarDecline = (assignment) =>
    Boolean(assignment?.calendarCancellationConfirmationPending) ||
    assignment?.calendarStatus === "decline_confirmation_pending";
  const confirmedCount = allocationRows.filter(({ assignment }) =>
    isConfirmedAllocation(assignment),
  ).length;
  const outstandingRows = allocationRows.filter(
    ({ assignment }) => !isConfirmedAllocation(assignment),
  );
  const pendingRows = outstandingRows.filter(
    ({ assignment }) => String(assignment?.status || "").toLowerCase() === "offered",
  );
  const unfilledRows = outstandingRows.filter(
    ({ assignment }) => String(assignment?.status || "").toLowerCase() !== "offered",
  );
  const allAllocated = outstandingRows.length === 0;
  const declinePendingRows = allocationRows.filter(({ assignment }) =>
    hasPendingCalendarDecline(assignment),
  );
  const hasDeclinePending = declinePendingRows.length > 0;
  const needsManagerApproval = Boolean(row?.allocation?.managerApprovalRequired);
  const noneAllocated = confirmedCount === 0;
  const outstandingRoleCounts = unfilledRows.reduce((counts, { slot }) => {
    counts.set(slot.role, (counts.get(slot.role) || 0) + 1);
    return counts;
  }, new Map());

  const roleSeen = new Map();
  return (
    <div className="w-full min-w-0 space-y-2">
      <button
        type="button"
        className={`flex w-full items-start justify-between gap-3 rounded-lg border p-3 text-left transition-colors ${
          needsManagerApproval
            ? "border-red-300 bg-red-50 text-red-950 hover:bg-red-100"
            : hasDeclinePending
              ? "border-orange-300 bg-orange-50 text-orange-950 hover:bg-orange-100"
              : allAllocated
            ? "border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
            : "border-amber-200 bg-amber-50 text-amber-950 hover:bg-amber-100"
        }`}
        onClick={() => setIsExpanded((current) => !current)}
        aria-expanded={isExpanded}
      >
        <span className="min-w-0">
          <span className="block text-xs font-semibold">
            {needsManagerApproval
              ? "Vocalist change requires client approval"
              : hasDeclinePending
                ? "Decline awaiting confirmation"
                : allAllocated
              ? "Lineup allocated"
              : noneAllocated
                ? "Full band needs to be allocated"
                : "Roles to be allocated"}
          </span>
          {!allAllocated && outstandingRoleCounts.size > 0 ? (
            <span className="mt-1 block whitespace-normal text-[11px] leading-4">
              <span className="font-medium">Unfilled: </span>
              {Array.from(outstandingRoleCounts.entries())
                .map(([role, count]) => (count > 1 ? `${role} × ${count}` : role))
                .join(", ")}
            </span>
          ) : null}
          {pendingRows.length > 0 ? (
            <span className="mt-1 block whitespace-normal text-[11px] leading-4">
              <span className="font-medium">Awaiting replies: </span>
              {pendingRows
                .map(({ slot, assignment }) =>
                  `${assignment?.name || "Musician"} (${slot.role})`,
                )
                .join(", ")}
            </span>
          ) : null}
          {hasDeclinePending ? (
            <span className="mt-1 block whitespace-normal text-[11px] font-medium leading-4">
              {declinePendingRows
                .map(({ slot, assignment }) =>
                  `${assignment?.name || "Musician"} (${slot.role})`,
                )
                .join(", ")}
            </span>
          ) : null}
          {needsManagerApproval ? (
            <span className="mt-1 block whitespace-normal text-[11px] leading-4">
              {row?.allocation?.managerApprovalReason ||
                "No replacement vocalist has been contacted."}
            </span>
          ) : null}
          <span className="mt-1 block text-[10px] opacity-75">
            {confirmedCount} confirmed
            {pendingRows.length ? ` • ${pendingRows.length} awaiting reply` : ""}
            {unfilledRows.length ? ` • ${unfilledRows.length} unfilled` : ""}
            {allocationHolds.filter(h=>h.active&&(!h.until||new Date(h.until)>new Date())).length ? " • allocations on hold" : ""}
          </span>
          {(getDisplayArrivalTime(row) || getDisplayFinishTime(row)) ? (
            <span className="mt-1 block text-[10px] font-medium opacity-90">
              Offer includes
              {getDisplayArrivalTime(row) ? ` • arrival ${getDisplayArrivalTime(row)}` : ""}
              {getDisplayFinishTime(row) ? ` • finish ${getDisplayFinishTime(row)}` : ""}
            </span>
          ) : null}
        </span>
        <span className="shrink-0 text-sm" aria-hidden="true">
          {isExpanded ? "▴" : "▾"}
        </span>
      </button>

      {isExpanded ? slots.map((slot) => {
        const roleIndex = roleSeen.get(slot.role.toLowerCase()) || 0;
        roleSeen.set(slot.role.toLowerCase(), roleIndex + 1);
        const assignment = findAssignment(slot, roleIndex);
        const status = assignment?.status || "unfilled";
        const hold=isHeld(slot);
        const holdDraft=holdDrafts[slot.roleSlotId]||{};
        const declineAwaitingConfirmation = hasPendingCalendarDecline(assignment);
        const isOpen = activeSlot === slot.roleSlotId;
        const draft = getSlotDraft(slot, assignment);
        const originalSuggestion = originalSuggestions[slot.roleSlotId];
        return (
          <div key={slot.roleSlotId} className="relative rounded-lg border border-gray-300 bg-white p-3">
            <div className="mb-2 text-sm font-semibold leading-tight text-gray-800">
              {slot.role}
            </div>
            <div className="flex min-w-0 items-center justify-between gap-3 text-xs">
              <button
                type="button"
                className="min-w-0 flex-1 truncate text-left text-gray-700 underline decoration-dotted underline-offset-4 hover:text-black"
                onClick={() => loadCandidates(slot, "")}
              >
                {assignment?.name || "Choose musician"}
              </button>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                declineAwaitingConfirmation
                  ? "bg-orange-100 text-orange-900"
                  : status === "accepted" || status === "confirmed"
                  ? "bg-green-100 text-green-800"
                  : status === "offered"
                    ? "bg-amber-100 text-amber-800"
                    : status === "posted_to_job_board"
                      ? "bg-purple-100 text-purple-800"
                      : "bg-gray-100 text-gray-600"
              }`}>
                {declineAwaitingConfirmation
                  ? "Decline awaiting confirmation"
                  : status === "offered"
                  ? "Awaiting reply"
                  : status === "accepted"
                    ? "confirmed"
                    : status.replaceAll("_", " ")}
              </span>
            </div>
            {!isConfirmedAllocation(assignment) ? (
              <details className="mt-3 rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-950">
                <summary className="cursor-pointer font-semibold">{hold?'Allocation on hold':'Hold this allocation'}</summary>
                {hold ? <div className="mt-2 space-y-2"><p>{hold.reason}</p><p>{hold.until?`Held until ${new Date(hold.until).toLocaleString('en-GB')}`:'Held until you release it'}. Automatic deputy searches are paused.</p><button type="button" className="rounded border border-amber-800 px-2 py-1" disabled={sending===slot.roleSlotId} onClick={()=>saveHold(slot,false)}>Release hold</button></div> : <div className="mt-2 space-y-2"><label className="block">Reason<input className="mt-1 w-full rounded border bg-white p-2" value={holdDraft.reason||''} onChange={e=>setHoldDrafts(d=>({...d,[slot.roleSlotId]:{...holdDraft,reason:e.target.value}}))}/></label><label className="block">End hold automatically (optional)<input type="datetime-local" className="mt-1 w-full rounded border bg-white p-2" value={holdDraft.until||''} onChange={e=>setHoldDrafts(d=>({...d,[slot.roleSlotId]:{...holdDraft,until:e.target.value}}))}/></label><p>Pauses requests, reminders and the seven-day deputy board escalation for this role. Existing public listings will close while held; applications are retained.</p><button type="button" className="rounded bg-black px-3 py-1.5 text-white disabled:opacity-50" disabled={!holdDraft.reason?.trim()||sending===slot.roleSlotId} onClick={()=>saveHold(slot,true)}>Hold allocation</button></div>}
              </details>
            ):null}
            {!assignment && originalSuggestion ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-950">
                <span>
                  <span className="font-semibold">Original musician: </span>
                  {originalSuggestion.name}
                  {!originalSuggestion.available && originalSuggestion.unavailableReason
                    ? ` • ${originalSuggestion.unavailableReason}`
                    : ""}
                </span>
                <button
                  type="button"
                  disabled={!originalSuggestion.available || sending === slot.roleSlotId}
                  onClick={() => sendOffer(slot, originalSuggestion)}
                  className="rounded bg-blue-700 px-3 py-1.5 font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {sending === slot.roleSlotId ? "Sending…" : "Offer to original musician"}
                </button>
              </div>
            ) : null}
            <div className="mt-3 grid grid-cols-[90px_minmax(0,1fr)] items-center gap-2 border-t pt-3 text-xs">
              <label className="font-medium text-gray-600">Fee</label>
              <div className="flex items-center gap-1">
                <span>£</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={draft.fee || ""}
                  onChange={(event) =>
                    updateSlotDraft(slot, assignment, {
                      fee: Number(event.target.value || 0) || 0,
                    })
                  }
                  placeholder="0.00"
                  className="min-w-0 flex-1 rounded border px-2 py-1.5"
                />
              </div>
              <span className="self-start font-medium text-gray-600">Duties</span>
              <div className="flex flex-wrap gap-1.5">
                {ALLOCATION_DUTY_OPTIONS.map((duty) => {
                  const selected = draft.duties.includes(duty);
                  return (
                    <button
                      key={duty}
                      type="button"
                      onClick={() =>
                        updateSlotDraft(slot, assignment, {
                          duties: selected
                            ? draft.duties.filter((item) => item !== duty)
                            : [...draft.duties, duty],
                        })
                      }
                      className={`rounded-full border px-2 py-1 text-[10px] ${selected ? "border-blue-700 bg-blue-700 text-white" : "border-gray-300 bg-white text-gray-600"}`}
                    >
                      {duty}
                    </button>
                  );
                })}
              </div>
              {assignment?.musicianId && !isConfirmedAllocation(assignment) ? (
                <span />
              ) : null}
              {assignment?.musicianId && !isConfirmedAllocation(assignment) ? (
                <button
                  type="button"
                  disabled={sending === slot.roleSlotId}
                  onClick={() =>
                    confirmCandidate(slot, { _id: assignment.musicianId })
                  }
                  className="justify-self-start rounded border border-emerald-700 px-2.5 py-1.5 font-medium text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
                >
                  {sending === slot.roleSlotId
                    ? "Accepting…"
                    : "Manually accept fee & duties"}
                </button>
              ) : null}
            </div>
            {isOpen ? (
              <div className="absolute inset-x-0 top-full z-30 mt-2 w-full rounded-xl border border-gray-200 bg-white p-3 shadow-2xl">
                <form
                  className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    loadCandidates(slot, query);
                  }}
                >
                  <input
                    autoFocus
                    className="min-w-0 rounded-lg border px-3 py-2 text-sm"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={`Search ${slot.role.toLowerCase()} players`}
                  />
                  <button className="rounded-lg bg-black px-4 py-2 text-sm text-white" type="submit">Search</button>
                  <button className="col-span-2 justify-self-end px-1 text-xs text-gray-500 hover:text-black" type="button" onClick={() => setActiveSlot("")}>Close chooser</button>
                </form>
                {error ? <div className="mb-2 text-xs text-red-600">{error}</div> : null}
                {offerHistory.length > 0 ? (
                  <div className="mb-3 rounded-lg border border-gray-200 bg-gray-50 p-2 text-[10px] text-gray-700">
                    <div className="mb-1 font-semibold text-gray-900">Request history</div>
                    <div className="space-y-1">
                      {offerHistory.map((item) => (
                        <div key={item.requestId || `${item.musicianId}-${item.sentAt}`} className="flex flex-wrap justify-between gap-x-3">
                          <span>{item.name}</span>
                          <span className="font-medium capitalize">
                            {item.reply === "yes" ? "Confirmed" : item.reply === "unavailable" ? "Already booked / unavailable" : item.reply === "no" ? "Declined" : String(item.status || "sent").replaceAll("_", " ")}
                            {item.passedOnAt ? " · passed on" : ""}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
                <div className="max-h-56 overflow-y-auto divide-y">
                  {loading ? <div className="p-3 text-xs text-gray-500">Checking availability…</div> : null}
                  {!loading && !error && results.length === 0 ? (
                    <div className="p-3 text-xs text-gray-500">No matching musicians found.</div>
                  ) : null}
                  {!loading && results.map((candidate) => (
                    <button
                      key={candidate._id}
                      type="button"
                      disabled={!candidate.available || sending === slot.roleSlotId}
                      onClick={() => sendOffer(slot, candidate)}
                      className={`flex w-full items-center justify-between gap-4 p-3 text-left text-xs ${
                        candidate.available ? "hover:bg-blue-50" : "cursor-not-allowed bg-gray-50 text-gray-400"
                      }`}
                    >
                      <span>
                        <span className="block font-medium">{candidate.name}</span>
                        <span className="block text-[11px] text-gray-600">
                          {candidate.email || "No email address"}
                        </span>
                        <span className="block text-[10px]">
                          {candidate.source === "primary" ? "Usual band member" : candidate.source === "act_deputy" ? "Act deputy" : "Musician directory"}
                          {candidate.unavailableReason ? ` • ${candidate.unavailableReason}` : ""}
                        </span>
                      </span>
                      <span className="flex shrink-0 gap-2">
                        {candidate.available ? (
                          <>
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(event) => {
                                event.stopPropagation();
                                sendOffer(slot, candidate);
                              }}
                              className="rounded border px-2 py-1 hover:bg-white"
                            >
                              Send request
                            </span>
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(event) => {
                                event.stopPropagation();
                                confirmCandidate(slot, candidate);
                              }}
                              className="rounded bg-emerald-700 px-2 py-1 text-white"
                            >
                              Manually accept
                            </span>
                          </>
                        ) : "Unavailable"}
                      </span>
                    </button>
                  ))}
                </div>
                <form
                  className="mt-3 space-y-2 border-t pt-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const name = newContact.name.trim();
                    const email = newContact.email.trim();
                    const phone = newContact.phone.trim();
                    if (!name || !email || !phone) {
                      setError("Enter their name, email address and mobile number.");
                      return;
                    }
                    sendOffer(slot, {
                      name,
                      email,
                      phone,
                      source: "manual",
                      isNewContact: true,
                      available: true,
                    });
                  }}
                >
                  <div className="text-xs font-semibold text-gray-700">
                    Not registered yet? Invite a new musician
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <input
                      className="min-w-0 rounded border px-2 py-2 text-xs"
                      value={newContact.name}
                      onChange={(event) =>
                        setNewContact((current) => ({ ...current, name: event.target.value }))
                      }
                      placeholder="Full name"
                    />
                    <input
                      type="email"
                      className="min-w-0 rounded border px-2 py-2 text-xs"
                      value={newContact.email}
                      onChange={(event) =>
                        setNewContact((current) => ({ ...current, email: event.target.value }))
                      }
                      placeholder="Email address"
                    />
                    <input
                      type="tel"
                      className="min-w-0 rounded border px-2 py-2 text-xs"
                      value={newContact.phone}
                      onChange={(event) =>
                        setNewContact((current) => ({ ...current, phone: event.target.value }))
                      }
                      placeholder="Mobile number"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={sending === slot.roleSlotId}
                    className="rounded bg-[#087f9c] px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
                  >
                    {sending === slot.roleSlotId ? "Sending…" : "Create contact & send request"}
                  </button>
                  <p className="text-[10px] leading-4 text-gray-500">
                    They can accept the gig immediately. After acceptance, we’ll send a fresh link to complete their profile.
                  </p>
                </form>
              </div>
            ) : null}
          </div>
        );
      }) : null}
      {isExpanded ? <BookingWhatsappHandovers bookingId={row._id} groupLink={row.whatsappGroupLink} apiBase={API_BASE} authHeaders={buildAuthHeaders}/> : null}
      {isExpanded && allAllocated ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
          <div className="text-xs font-semibold text-emerald-950">
            WhatsApp band group
          </div>
          <p className="mt-1 text-[11px] leading-4 text-emerald-900">
            Create the group in WhatsApp, then paste its invite link here. We’ll send it and the latest event-sheet PDF to every confirmed band member.
          </p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input
              type="url"
              value={whatsappGroupLink}
              onChange={(event) => setWhatsappGroupLink(event.target.value)}
              placeholder="https://chat.whatsapp.com/…"
              className="min-w-0 flex-1 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs"
            />
            <button
              type="button"
              disabled={sharingWhatsappGroup || !whatsappGroupLink.trim()}
              onClick={shareWhatsappGroup}
              className="rounded-lg bg-emerald-800 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {sharingWhatsappGroup ? "Sending…" : "Save link & send to band"}
            </button>
          </div>
          {whatsappGroupMessage ? (
            <p className="mt-2 text-[11px] text-emerald-950">
              {whatsappGroupMessage}
            </p>
          ) : null}
          {row?.whatsappGroupInviteSentAt ? (
            <p className="mt-1 text-[10px] text-emerald-800">
              Last shared {new Date(row.whatsappGroupInviteSentAt).toLocaleString("en-GB")}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function BookingUpdateModal({ row, value, onClose, onChange, onSave, saving }) {
  const [musicianSearchQuery, setMusicianSearchQuery] = useState("");
  const [musicianSearchResults, setMusicianSearchResults] = useState([]);
  const [searchingMusicians, setSearchingMusicians] = useState(false);
  const [musicianSearchError, setMusicianSearchError] = useState("");
  const [sendingOfferIndex, setSendingOfferIndex] = useState(null);
  const [expandedMusicianRoles, setExpandedMusicianRoles] = useState({});

  if (!row || !value) return null;

  const assignedMusicians = Array.isArray(value?.assignedMusicians)
    ? value.assignedMusicians
    : [];

  const roleOptions = [
    "Vocals",
    "BVs",
    "Guitar",
    "Bass",
    "Drums",
    "Keys",
    "Saxophone",
    "DJ",
    "PA & lights",
    "Sound engineering",
    "Manned playlist",
    "Ceremony music",
  ];

  const updateAssignedMusician = (index, patch) => {
    onChange({
      ...value,
      assignedMusicians: assignedMusicians.map((member, memberIndex) =>
        memberIndex === index ? { ...member, ...patch } : member,
      ),
    });
  };

  const removeAssignedMusician = (index) => {
    onChange({
      ...value,
      assignedMusicians: assignedMusicians.filter(
        (_, memberIndex) => memberIndex !== index,
      ),
    });
  };

  const toggleAssignedMusicianRole = (index, role) => {
    const member = assignedMusicians[index] || {};
    const currentRoles = String(member?.role || member?.instrument || "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    const nextRoles = currentRoles.includes(role)
      ? currentRoles.filter((item) => item !== role)
      : [...currentRoles, role];
    const nextValue = nextRoles.join(", ");

    updateAssignedMusician(index, {
      role: nextValue,
      instrument: nextValue,
    });
  };

  const addAssignedMusician = (musician) => {
    const musicianId = String(
      musician?.musicianId || musician?._id || musician?.id || "",
    ).trim();
    const email = String(musician?.email || musician?.userEmail || "")
      .trim()
      .toLowerCase();
    const name = String(
      musician?.name ||
        [musician?.firstName, musician?.lastName].filter(Boolean).join(" ") ||
        email ||
        musicianId ||
        "",
    ).trim();

    if (!name && !email && !musicianId) return;

    const alreadyAdded = assignedMusicians.some((member) => {
      const existingId = String(
        member?.musicianId || member?._id || member?.id || "",
      );
      const existingEmail = String(member?.email || "").toLowerCase();
      return (
        (musicianId && existingId === musicianId) ||
        (email && existingEmail === email) ||
        (!musicianId && !email && member?.name === name)
      );
    });

    if (alreadyAdded) return;

    onChange({
      ...value,
      assignedMusicians: [
        ...assignedMusicians,
        {
          name,
          firstName: musician?.firstName || "",
          lastName: musician?.lastName || "",
          musicianId,
          email,
          phone: musician?.phone || musician?.phoneNumber || "",
          role: musician?.instrument || musician?.role || "",
          instrument: musician?.instrument || musician?.role || "",
          fee: 0,
          totalFee: 0,
          currency: "GBP",
          paymentStatus: "not_due",
          status: "selected",
          earlyArrivalMinutes: 0,
          earlyArrivalTime: "",
          source: "manual",
        },
      ],
    });
  };

  const sendAssignedMusicianOffer = async (index) => {
    const member = assignedMusicians[index] || {};
    const role = String(member?.role || member?.instrument || "").trim();
    const musicianId = String(member?.musicianId || "").trim();
    if (!musicianId || !role) {
      setMusicianSearchError(
        "Choose a musician and enter their role before sending the request.",
      );
      return;
    }
    if (!(Number(member?.fee || member?.totalFee || 0) > 0)) {
      setMusicianSearchError(
        "Enter a fee above £0 before sending an allocation request.",
      );
      return;
    }

    setSendingOfferIndex(index);
    setMusicianSearchError("");
    try {
      const response = await fetch(`${API_BASE}/allocations/offer-role`, {
        method: "POST",
        headers: buildAuthHeaders(),
        credentials: "include",
        body: JSON.stringify({
          bookingBoardItemId: row?._id,
          musicianId,
          role,
          roleSlotId:
            member?.roleSlotId ||
            `manual-${musicianId}-${role.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          fee: Number(member?.fee || member?.totalFee || 0) || 0,
          currency: member?.currency || "GBP",
          earlyArrivalMinutes:
            Number(member?.earlyArrivalMinutes || 0) || 0,
          earlyArrivalTime: member?.earlyArrivalTime || "",
          candidateSource: "manual",
        }),
      });
      const json = await response.json().catch(() => null);
      if (!response.ok || json?.success === false) {
        throw new Error(json?.message || "Could not send availability request");
      }
      updateAssignedMusician(index, {
        status: "offered",
        source: "booking_role_offer",
        offerRequestId: json?.requestId || "",
        roleSlotId: json?.roleSlotId || member?.roleSlotId || "",
        offeredAt: new Date().toISOString(),
      });
    } catch (offerError) {
      setMusicianSearchError(
        offerError?.message || "Could not send availability request",
      );
    } finally {
      setSendingOfferIndex(null);
    }
  };

  const searchMusicians = useCallback(
    async (event) => {
      event?.preventDefault?.();
      event?.stopPropagation?.();

      const query = String(musicianSearchQuery || "").trim();
      if (!query) {
        setMusicianSearchError(
          "Search for a musician by name, email, phone or instrument.",
        );
        return;
      }

      try {
        setSearchingMusicians(true);
        setMusicianSearchError("");
        setMusicianSearchResults([]);

        const params = new URLSearchParams({ query });
        const res = await fetch(
          `${API_BASE}/musician/search?${params.toString()}`,
          {
            method: "GET",
            headers: buildAuthHeaders(),
            credentials: "include",
          },
        );

        const json = await res.json().catch(() => null);

        if (!res.ok || json?.success === false) {
          throw new Error(
            json?.message || `Musician search failed with status ${res.status}`,
          );
        }

        const results = Array.isArray(json?.musicians)
          ? json.musicians
          : Array.isArray(json?.results)
            ? json.results
            : Array.isArray(json?.data)
              ? json.data
              : [];

        setMusicianSearchResults(results);

        if (!results.length) {
          setMusicianSearchError("No musicians found for that search.");
        }
      } catch (error) {
        console.error("❌ Failed to search musicians:", error);
        setMusicianSearchResults([]);
        setMusicianSearchError(
          error?.message || "Failed to search musicians. Please try again.",
        );
      } finally {
        setSearchingMusicians(false);
      }
    },
    [musicianSearchQuery],
  );

  const extrasTotal = (value.extras || []).reduce((sum, extra) => {
    return sum + Number(extra?.price || 0) * Number(extra?.quantity || 1);
  }, 0);

  const manualAdjustmentAmount = Number(value.manualAdjustmentAmount || 0) || 0;
  const recalculatedGross =
    Number(value.baseGross || 0) + extrasTotal + manualAdjustmentAmount;
  const recalculatedBalance = Math.max(
    0,
    recalculatedGross - Number(value.depositAmount || 0),
  );

  const bandExtraOptions = getBandExtraOptions(row);
  const lineupMemberOptions = getLineupMemberOptions(row);
  const selectedLateStayMembers = Array.isArray(value.selectedLateStayMembers)
    ? value.selectedLateStayMembers
    : [];

  const updateExtra = (id, patch) => {
    onChange({
      ...value,
      extras: (value.extras || []).map((extra) =>
        extra.id === id ? { ...extra, ...patch } : extra,
      ),
    });
  };

  const addExtra = (seed = {}) => {
    const next = {
      id: `extra-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      key: seed.key || "",
      name: seed.name || "",
      quantity: Number(seed.quantity || 1) || 1,
      price: Number(seed.price || 0) || 0,
      passThroughGross: Number(seed.passThroughGross || 0) || 0,
      managementGross: Number(seed.managementGross || 0) || 0,
      paidAmount: Number(seed.paidAmount || 0) || 0,
      paidAt: seed.paidAt ? String(seed.paidAt).slice(0, 10) : "",
      addsMusician: seed.addsMusician === true,
      musicianRole: seed.musicianRole || "",
      refundableDeposit: Boolean(seed.refundableDeposit),
      finishTime: seed.finishTime || "",
      arrivalTime: seed.arrivalTime || value.arrivalTime || "",
      category: seed.category || "",
      pricingMode: seed.pricingMode || "flat",
      appliedMinutes: Number(seed.appliedMinutes || 0) || 0,
      billableMemberCount: Number(seed.billableMemberCount || 0) || 0,
      payoutMemberIds: Array.isArray(seed.payoutMemberIds)
        ? seed.payoutMemberIds
        : [],
      payoutMemberNames: Array.isArray(seed.payoutMemberNames)
        ? seed.payoutMemberNames
        : [],
      paLateStay: seed.paLateStay || null,
      includeOnMainInvoice: seed.includeOnMainInvoice !== false,
      includeOnExtrasInvoice: seed.includeOnExtrasInvoice !== false,
    };

    onChange({
      ...value,
      extras: [...(value.extras || []), next],
    });
  };

  const removeExtra = (id) => {
    onChange({
      ...value,
      extras: (value.extras || []).filter((extra) => extra.id !== id),
    });
  };

  const upsertNamedExtra = (seed = {}) => {
    const targetKey = String(seed.key || "")
      .trim()
      .toLowerCase();
    const targetName = String(seed.name || "")
      .trim()
      .toLowerCase();

    const existing = (value.extras || []).find((extra) => {
      const extraKey = String(extra?.key || "")
        .trim()
        .toLowerCase();
      const extraName = String(extra?.name || "")
        .trim()
        .toLowerCase();
      return (
        (targetKey && extraKey === targetKey) ||
        (targetName && extraName === targetName)
      );
    });

    if (existing) {
      onChange({
        ...value,
        extras: (value.extras || []).map((extra) =>
          extra.id === existing.id
            ? {
                ...extra,
                ...seed,
                id: existing.id,
              }
            : extra,
        ),
      });
      return;
    }

    addExtra(seed);
  };

  const applyLateStayFee = (minutes) => {
    const lateStayOption = bandExtraOptions.find(
      (option) => option.key === "late_stay_60min_per_band_member",
    );
    if (!lateStayOption) return;

    const mins = Number(minutes || 0) || 0;
    if (mins <= 0) return;

    const netPerBandMember =
      Number(lateStayOption?.meta?.netPerBandMember || 0) || 0;
    const wholeBandCount =
      Number(lateStayOption?.meta?.performerCount || 0) || 0;

    const chosenMembers =
      value.lateStayAppliesTo === "selected_members"
        ? lineupMemberOptions
            .filter((member) => selectedLateStayMembers.includes(member.id))
            .slice(0, 2)
        : [];

    const chosenPersistableIds = chosenMembers
      .map((member) => member.persistableId)
      .filter(Boolean);

    const billableMemberCount =
      value.lateStayAppliesTo === "selected_members"
        ? chosenMembers.length
        : wholeBandCount;

    const gross =
      netPerBandMember > 0 && billableMemberCount > 0
        ? Math.ceil(netPerBandMember * billableMemberCount * (mins / 60) * 1.33)
        : Number(lateStayOption.price || 0) || 0;

    upsertNamedExtra({
      key: "late_stay_60min_per_band_member",
      name: `Late Stay Fee (${mins} mins)`,
      quantity: 1,
      price: gross,
      finishTime: value.paLightsFinishTime || value.finishTime || "",
      arrivalTime: "",
      category: "late_stay",
      pricingMode:
        value.lateStayAppliesTo === "selected_members"
          ? "per_specific_members"
          : "per_band_member",
      appliedMinutes: mins,
      billableMemberCount,
      payoutMemberIds: chosenPersistableIds,
      payoutMemberNames: chosenMembers.map((member) => member.name),
      paLateStay: {
        enabled: true,
        onlySpecificMembers: value.lateStayAppliesTo === "selected_members",
        memberCount: billableMemberCount,
        memberIds: chosenPersistableIds,
        memberNames: chosenMembers.map((member) => member.name),
        additionalMinutesBeyondBand: mins,
        basedOnExtraKey: "late_stay_60min_per_band_member",
      },
    });
  };

  const applyPaLightsUntil1am = () => {
    const nextFinish = "01:00";
    const nextOffset = 1;

    onChange({
      ...value,
      paLightsFinishTime: nextFinish,
      paLightsFinishDayOffset: nextOffset,
    });

    upsertNamedExtra({
      key: "pa_and_lights_hire",
      name: "PA & Lights Hire",
      quantity: 1,
      price: 0,
      finishTime: nextFinish,
      arrivalTime: value.arrivalTime || "",
      category: "pa_hire",
      pricingMode: "flat",
    });

    const bandFinish = value.finishTime || "00:00";
    const [bandHours, bandMins] = String(bandFinish).split(":").map(Number);
    const [paHours, paMins] = nextFinish.split(":").map(Number);

    const bandTotal =
      (Number.isNaN(bandHours) ? 0 : bandHours) * 60 +
      (Number.isNaN(bandMins) ? 0 : bandMins);

    const paTotal =
      (Number.isNaN(paHours) ? 0 : paHours) * 60 +
      (Number.isNaN(paMins) ? 0 : paMins) +
      1440;

    const diff = Math.max(0, paTotal - bandTotal);

    if (diff > 0) {
      applyLateStayFee(diff);
    }
  };

  const selectedInvoiceCompany = String(
    value.invoiceCompany || "TSC",
  ).toUpperCase();
  const vatRateForDisplay = Number(
    value.vatRate ?? INVOICE_COMPANIES[selectedInvoiceCompany]?.vatRate ?? 0,
  );
  const vatDisplay = calcVatFromVatInclusiveGross(
    Number(value.commissionGross || 0),
    vatRateForDisplay,
  ).vat.toFixed(2);

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-5xl p-5">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-xl font-semibold">Update booking</h2>
            <div className="text-sm text-gray-600 mt-1">
              {value.clientFirstNames || "—"} • {value.bookingRef || "—"} •{" "}
              {value.actTscName || value.actName || "—"}
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {Number(row?.depositInvoice?.gross || 0) > 0 ? (
              <a
                className="rounded bg-amber-100 px-3 py-2 text-sm font-medium text-amber-950 hover:bg-amber-200"
                href={`${API_BASE}/invoices/board-invoice/${row._id}?invoiceType=deposit`}
                target="_blank"
                rel="noreferrer"
                download
              >
                Download deposit invoice
              </a>
            ) : null}
            <button className="px-3 py-2 border rounded" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
          <div>
            <label className="block text-xs text-gray-600 mb-1">Client</label>
            <input
              className="border rounded px-3 py-2 w-full"
              value={value.clientFirstNames || ""}
              readOnly
            />
          </div>
          <div>
            <label className="block text-xs text-gray-600 mb-1">Contact type</label>
            <select className="border rounded px-3 py-2 w-full" value={value.contactRole || "direct_client"} onChange={(e) => onChange({ ...value, contactRole: e.target.value })}>
              <option value="direct_client">Direct client</option>
              <option value="agent">Agent / planner (main contact)</option>
              <option value="end_client_via_agent">End client booked via agent</option>
            </select>
          </div>
          <div className="md:col-span-2 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Website automations
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  {value.siteAutomationsEnabled !== false
                    ? "On — this website can send the scheduled client emails for this booking."
                    : "Off — keep this booking managed in Monday.com during the transition."}
                </p>
              </div>
              <SiteAutomationsToggle
                value={value.siteAutomationsEnabled}
                onChange={(enabled) =>
                  onChange({ ...value, siteAutomationsEnabled: enabled })
                }
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-gray-600 mb-1">Music service</label>
            <select className="border rounded px-3 py-2 w-full" value={value.playlistService || ""} onChange={(e) => onChange({ ...value, playlistService: e.target.value })}>
              <option value="">Not recorded</option>
              <option value="spotify_playlist">Spotify Playlist</option>
              <option value="manned_playlist">Manned Playlist</option>
              <option value="pro_dj">Pro DJ Service</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="text-xs text-gray-600">Event sheet link<input className="mt-1 border rounded px-3 py-2 w-full" value={value.eventSheetLink || ""} onChange={(e) => onChange({ ...value, eventSheetLink: e.target.value })} /></label>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs text-gray-600 mb-1">
              Main invoice billing address
            </label>
            <textarea
              rows={3}
              className="border rounded px-3 py-2 w-full"
              placeholder="Address used for the main invoice"
              value={value.clientAddress || ""}
              onChange={(e) =>
                onChange({ ...value, clientAddress: e.target.value })
              }
            />
          </div>

          <div className="md:col-span-2 border-t pt-4 mt-2">
            <h3 className="font-medium">Extras invoice billing override</h3>
            <p className="text-xs text-gray-500 mt-1">
              Optional. Leave blank to use the main client billing details.
            </p>
          </div>

          <div>
            <label className="block text-xs text-gray-600 mb-1">
              Extras billed to
            </label>
            <input
              className="border rounded px-3 py-2 w-full"
              placeholder="Person or company name"
              value={value.extrasBillingName || ""}
              onChange={(e) =>
                onChange({ ...value, extrasBillingName: e.target.value })
              }
            />
          </div>

          <div>
            <label className="block text-xs text-gray-600 mb-1">
              Extras billing email
            </label>
            <input
              type="email"
              className="border rounded px-3 py-2 w-full"
              placeholder="payer@example.com"
              value={value.extrasBillingEmail || ""}
              onChange={(e) =>
                onChange({ ...value, extrasBillingEmail: e.target.value })
              }
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs text-gray-600 mb-1">
              Extras billing address
            </label>
            <textarea
              rows={3}
              className="border rounded px-3 py-2 w-full"
              placeholder="Address used only for extras invoices and receipts"
              value={value.extrasBillingAddress || ""}
              onChange={(e) =>
                onChange({ ...value, extrasBillingAddress: e.target.value })
              }
            />
          </div>
          <div>
            <label className="block text-xs text-gray-600 mb-1">
              Booking ref
            </label>
            <input
              className="border rounded px-3 py-2 w-full"
              value={value.bookingRef || ""}
              readOnly
            />
          </div>
          <div>
            <label className="block text-xs text-gray-600 mb-1">
              Invoice company
            </label>
            <select
              className="border rounded px-3 py-2 w-full"
              value={value.invoiceCompany || "TSC"}
              onChange={(e) => {
                const invoiceCompany = e.target.value;
                const vatRate = getVatRateForBookingDate(
                  invoiceCompany,
                  value.bookingDateISO,
                );
                onChange({
                  ...value,
                  invoiceCompany,
                  vatRate,
                });
              }}
            >
              <option value="TSC">The Supreme Collective — no VAT</option>
              <option value="BMM">
                Bamboo Music Management — VAT registered
              </option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-gray-600 mb-1">
              Booking / invoice issue date
            </label>
            <input
              type="date"
              className="border rounded px-3 py-2 w-full"
              value={value.bookingDateISO || ""}
              onChange={(e) => {
                const bookingDateISO = e.target.value;
                onChange({
                  ...value,
                  bookingDateISO,
                  invoiceDateISO: bookingDateISO,
                  vatRate: getVatRateForBookingDate(
                    value.invoiceCompany,
                    bookingDateISO,
                  ),
                });
              }}
            />
            <p className="mt-1 text-xs text-gray-500">
              Used as both the booking date and invoice issue date, and to
              decide whether BMM VAT applies.
            </p>
          </div>

          <div>
            <label className="block text-xs text-gray-600 mb-1">
              Invoice due date
            </label>
            <input
              type="date"
              className="border rounded px-3 py-2 w-full"
              value={value.invoiceDueDateISO || ""}
              onChange={(e) =>
                onChange({ ...value, invoiceDueDateISO: e.target.value })
              }
            />
          </div>

          <div>
            <label className="block text-xs text-gray-600 mb-1">
              Song suggestions due
            </label>
            <input
              type="date"
              className="border rounded px-3 py-2 w-full"
              value={value.songSuggestionsDueDateISO || ""}
              onChange={(e) =>
                onChange({ ...value, songSuggestionsDueDateISO: e.target.value })
              }
            />
            <p className="mt-1 text-xs text-gray-500">
              Source of truth for song-request reminder automations.
            </p>
          </div>

          <div>
            <label className="block text-xs text-gray-600 mb-1">Arrival</label>
            <input
              type="time"
              step="300"
              className="border rounded px-3 py-2 w-full"
              value={value.arrivalTime || ""}
              onChange={(e) =>
                onChange({ ...value, arrivalTime: e.target.value })
              }
            />
          </div>
          <div>
            <label className="block text-xs text-gray-600 mb-1">
              Performance start
            </label>
            <input
              type="time"
              step="300"
              className="border rounded px-3 py-2 w-full"
              value={value.startTime || ""}
              onChange={(e) =>
                onChange({ ...value, startTime: e.target.value })
              }
            />
          </div>
          <div>
            <label className="block text-xs text-gray-600 mb-1">
              Band finish
            </label>
            <input
              type="time"
              step="300"
              className="border rounded px-3 py-2 w-full"
              value={value.finishTime || ""}
              onChange={(e) =>
                onChange({ ...value, finishTime: e.target.value })
              }
            />
          </div>
          <div>
            <label className="block text-xs text-gray-600 mb-1">
              PA/lights finish
            </label>
            <input
              type="time"
              step="300"
              className="border rounded px-3 py-2 w-full"
              value={value.paLightsFinishTime || ""}
              onChange={(e) =>
                onChange({ ...value, paLightsFinishTime: e.target.value })
              }
            />
          </div>
          <div>
            <label className="block text-xs text-gray-600 mb-1">
              PA/lights next day offset
            </label>
            <select
              className="border rounded px-3 py-2 w-full"
              value={value.paLightsFinishDayOffset || 0}
              onChange={(e) =>
                onChange({
                  ...value,
                  paLightsFinishDayOffset: Number(e.target.value || 0),
                })
              }
            >
              <option value={0}>Same day</option>
              <option value={1}>Next day</option>
            </select>
          </div>
        </div>

        <div className="mb-5 border rounded-lg p-4">
          <div className="font-medium mb-3">Accounting split</div>
          <div className="text-xs text-gray-600 mb-3">
            Invoice will be generated as{" "}
            <strong>
              {INVOICE_COMPANIES[selectedInvoiceCompany]?.label ||
                selectedInvoiceCompany}
            </strong>
            {vatRateForDisplay > 0
              ? ` with VAT calculated at ${(vatRateForDisplay * 100).toFixed(0)}% on the commission bucket.`
              : " with no VAT applied."}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-gray-600 mb-1">
                Band fee (pass-through) £
              </label>
              <input
                type="number"
                step="0.01"
                className="border rounded px-3 py-2 w-full"
                value={value.passThroughGross ?? 0}
                onChange={(e) => {
                  const passThroughGross = clamp0(e.target.value);
                  const commissionGross = clamp0(value.commissionGross);
                  onChange({
                    ...value,
                    passThroughGross,
                    baseGross: passThroughGross + commissionGross,
                  });
                }}
              />
              <div className="text-[11px] text-gray-500 mt-1">
                Keep this the same if you’re only discounting your commission.
              </div>
            </div>

            <div>
              <label className="block text-xs text-gray-600 mb-1">
                Commission (gross, VAT-inc) £
              </label>
              <input
                type="number"
                step="0.01"
                className="border rounded px-3 py-2 w-full"
                value={value.commissionGross ?? 0}
                onChange={(e) => {
                  const commissionGross = clamp0(e.target.value);
                  const passThroughGross = clamp0(value.passThroughGross);
                  onChange({
                    ...value,
                    commissionGross,
                    baseGross: passThroughGross + commissionGross,
                  });
                }}
              />
              <div className="text-[11px] text-gray-500 mt-1">
                This is your VAT-able bucket.
              </div>
            </div>

            <div>
              <label className="block text-xs text-gray-600 mb-1">
                VAT (from commission)
              </label>
              <input
                className="border rounded px-3 py-2 w-full bg-gray-50"
                readOnly
                value={vatDisplay}
              />
            </div>

            <div>
              <label className="block text-xs text-gray-600 mb-1">
                Core gross (commission + band)
              </label>
              <input
                className="border rounded px-3 py-2 w-full bg-gray-50"
                readOnly
                value={Number(
                  (value.passThroughGross || 0) + (value.commissionGross || 0),
                ).toFixed(2)}
              />
            </div>
          </div>
        </div>

        <div className="mb-5 p-4 border rounded-lg bg-gray-50">
          <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
            <h3 className="font-medium">Extras</h3>
            <div className="flex gap-2 flex-wrap">
              <button
                type="button"
                className="px-3 py-2 border rounded bg-white"
                onClick={() => addExtra()}
              >
                + Add manual extra
              </button>
              <button
                type="button"
                className="px-3 py-2 border rounded bg-white"
                onClick={() =>
                  upsertNamedExtra({
                    key: "pa_and_lights_hire",
                    name: "PA & Lights Hire",
                    quantity: 1,
                    price: 0,
                    finishTime: value.paLightsFinishTime || "",
                    arrivalTime: value.arrivalTime || "",
                    category: "pa_hire",
                    pricingMode: "flat",
                  })
                }
              >
                + Add PA & lights hire
              </button>
              <button
                type="button"
                className="px-3 py-2 border rounded bg-white"
                onClick={applyPaLightsUntil1am}
              >
                + Add PA hire + late stay until 1am
              </button>
            </div>
          </div>

          {bandExtraOptions.length > 0 && (
            <div className="mb-4">
              <div className="text-xs font-medium text-gray-600 mb-2">
                Band-provided extras
              </div>
              <div className="flex gap-2 flex-wrap">
                {bandExtraOptions.map((extra, idx) => {
                  if (extra.key === "late_stay_60min_per_band_member") {
                    const lateStayChoices = [30, 60, 90, 120, 150, 180];
                    return (
                      <div
                        key={`${extra.key}-${idx}`}
                        className="flex items-center gap-2 border rounded bg-white px-3 py-2"
                      >
                        <span className="text-sm">Late Stay Fee</span>
                        <select
                          className="border rounded px-2 py-1 text-sm"
                          defaultValue="60"
                          onChange={(e) =>
                            applyLateStayFee(Number(e.target.value || 0))
                          }
                        >
                          {lateStayChoices.map((mins) => (
                            <option key={mins} value={mins}>
                              {mins} mins
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="px-3 py-1 border rounded text-sm"
                          onClick={() => applyLateStayFee(60)}
                        >
                          Add
                        </button>
                      </div>
                    );
                  }

                  if (extra.key === "pa_and_lights_hire") {
                    return (
                      <div
                        key={`${extra.key}-${idx}`}
                        className="flex items-center gap-2 border rounded bg-white px-3 py-2"
                      >
                        <span className="text-sm">PA & Lights Hire</span>
                        <button
                          type="button"
                          className="px-3 py-1 border rounded text-sm"
                          onClick={() => upsertNamedExtra(extra)}
                        >
                          Add
                        </button>
                        <button
                          type="button"
                          className="px-3 py-1 border rounded text-sm"
                          onClick={applyPaLightsUntil1am}
                        >
                          Add + late stay to 1am
                        </button>
                      </div>
                    );
                  }

                  return (
                    <button
                      key={`${extra.key}-${idx}`}
                      type="button"
                      className="px-3 py-2 border rounded bg-white text-sm"
                      onClick={() => upsertNamedExtra(extra)}
                    >
                      Add {extra.name}
                      {typeof extra.price === "number"
                        ? ` (£${extra.price})`
                        : ""}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mb-4 border rounded-lg bg-white p-3">
            <div className="text-sm font-medium mb-2">Late stay applies to</div>
            <div className="flex flex-wrap gap-4 mb-3">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="lateStayAppliesTo"
                  checked={
                    (value.lateStayAppliesTo || "whole_band") === "whole_band"
                  }
                  onChange={() =>
                    onChange({
                      ...value,
                      lateStayAppliesTo: "whole_band",
                      selectedLateStayMembers: [],
                    })
                  }
                />
                Whole band
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="lateStayAppliesTo"
                  checked={value.lateStayAppliesTo === "selected_members"}
                  onChange={() =>
                    onChange({
                      ...value,
                      lateStayAppliesTo: "selected_members",
                      selectedLateStayMembers: Array.isArray(
                        value.selectedLateStayMembers,
                      )
                        ? value.selectedLateStayMembers.slice(0, 2)
                        : [],
                    })
                  }
                />
                Selected members
              </label>
            </div>

            {value.lateStayAppliesTo === "selected_members" && (
              <div>
                <div className="text-xs text-gray-600 mb-2">
                  Choose up to 2 names from the lineup
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {lineupMemberOptions.map((member) => {
                    const checked = selectedLateStayMembers.includes(member.id);
                    const disableUnchecked =
                      !checked && selectedLateStayMembers.length >= 2;

                    return (
                      <label
                        key={member.id}
                        className={`flex items-center gap-2 border rounded px-3 py-2 text-sm ${
                          disableUnchecked ? "opacity-50" : ""
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disableUnchecked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...selectedLateStayMembers, member.id].slice(
                                  0,
                                  2,
                                )
                              : selectedLateStayMembers.filter(
                                  (id) => id !== member.id,
                                );

                            onChange({
                              ...value,
                              selectedLateStayMembers: next,
                            });
                          }}
                        />
                        <span>{member.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-3">
            {(value.extras || []).length === 0 && (
              <div className="text-sm text-gray-500">No extras added yet.</div>
            )}

            {(value.extras || []).map((extra) => (
              <div
                key={extra.id}
                className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end border rounded-lg p-3 bg-white"
              >
                <div className="md:col-span-3">
                  <label className="block text-xs text-gray-600 mb-1">
                    Extra name
                  </label>
                  <input
                    className="border rounded px-3 py-2 w-full"
                    value={extra.name || ""}
                    onChange={(e) =>
                      updateExtra(extra.id, { name: e.target.value })
                    }
                  />
                </div>
                <div className="md:col-span-12 flex flex-wrap items-center gap-3 text-sm">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={extra.addsMusician === true}
                      onChange={e => updateExtra(extra.id, { addsMusician: e.target.checked })} />
                    Adds a musician (quantity = extra players)
                  </label>
                  {extra.addsMusician && <input className="border rounded px-3 py-2"
                    aria-label="Additional musician role" placeholder={extra.name || "Musician role"}
                    value={extra.musicianRole || ""}
                    onChange={e => updateExtra(extra.id, { musicianRole: e.target.value })} />}
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs text-gray-600 mb-1">
                    Key
                  </label>
                  <input
                    className="border rounded px-3 py-2 w-full"
                    value={extra.key || ""}
                    onChange={(e) =>
                      updateExtra(extra.id, { key: e.target.value })
                    }
                  />
                </div>
                <div className="md:col-span-1">
                  <label className="block text-xs text-gray-600 mb-1">
                    Qty
                  </label>
                  <input
                    type="number"
                    min="1"
                    className="border rounded px-3 py-2 w-full"
                    value={extra.quantity ?? 1}
                    onChange={(e) =>
                      updateExtra(extra.id, {
                        quantity: Number(e.target.value || 1),
                      })
                    }
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs text-gray-600 mb-1">
                    Price (£)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="border rounded px-3 py-2 w-full"
                    value={extra.price ?? 0}
                    onChange={(e) =>
                      updateExtra(extra.id, {
                        price: Number(e.target.value || 0),
                      })
                    }
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs text-gray-600 mb-1">
                    Pass-through £
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="border rounded px-3 py-2 w-full"
                    value={extra.passThroughGross ?? 0}
                    onChange={(e) =>
                      updateExtra(extra.id, {
                        ...balanceExtraFeeSplit(extra, 'passThroughGross', e.target.value),
                      })
                    }
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs text-gray-600 mb-1">
                    Management fee £
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="border rounded px-3 py-2 w-full"
                    value={extra.managementGross ?? 0}
                    onChange={(e) =>
                      updateExtra(extra.id, {
                        ...balanceExtraFeeSplit(extra, 'managementGross', e.target.value),
                      })
                    }
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs text-gray-600 mb-1">Already paid (£)
                    <input type="number" min="0" max={Number(extra.price || 0) * (Number(extra.quantity || 1) || 1)} step="0.01" className="mt-1 border rounded px-3 py-2 w-full"
                      value={extra.paidAmount ?? 0} onChange={event => updateExtra(extra.id, { paidAmount: Number(event.target.value || 0) })} />
                  </label>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs text-gray-600 mb-1">Payment date
                    <input type="date" className="mt-1 border rounded px-3 py-2 w-full" value={extra.paidAt || ''}
                      onChange={event => updateExtra(extra.id, { paidAt: event.target.value })} />
                  </label>
                </div>
                <p className="md:col-span-12 text-xs text-gray-500">Fee splits and payments apply to this whole line, including quantity. Entering either fee calculates the other. A recorded payment reduces the extras invoice balance without marking the other extras paid.</p>
                <div className="md:col-span-2">
                  <label className="flex items-center gap-2 text-xs text-gray-700 border rounded px-3 py-2">
                    <input
                      type="checkbox"
                      checked={Boolean(extra.refundableDeposit)}
                      onChange={(e) =>
                        updateExtra(extra.id, {
                          refundableDeposit: e.target.checked,
                        })
                      }
                    />
                    Refundable deposit
                  </label>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs text-gray-600 mb-1">
                    Arrival
                  </label>
                  <input
                    type="time"
                    step="300"
                    className="border rounded px-3 py-2 w-full"
                    value={extra.arrivalTime || ""}
                    onChange={(e) =>
                      updateExtra(extra.id, { arrivalTime: e.target.value })
                    }
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs text-gray-600 mb-1">
                    Finish
                  </label>
                  <input
                    type="time"
                    step="300"
                    className="border rounded px-3 py-2 w-full"
                    value={extra.finishTime || ""}
                    onChange={(e) =>
                      updateExtra(extra.id, { finishTime: e.target.value })
                    }
                  />
                </div>
                <div className="md:col-span-12">
                  {Array.isArray(extra.payoutMemberNames) &&
                    extra.payoutMemberNames.length > 0 && (
                      <div className="text-xs text-gray-600 mb-2">
                        Applies to: {extra.payoutMemberNames.join(", ")}
                      </div>
                    )}
                  <div className="flex justify-end">
                    <button
                      type="button"
                      className="text-sm underline text-red-600"
                      onClick={() => removeExtra(extra.id)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mb-5 grid grid-cols-1 gap-4">
          <div className="border rounded-lg p-4">
            <div className="mb-5 border rounded-lg p-4 bg-white">
              <div className="font-medium mb-2">
                Tagged band members / musicians
              </div>
              <p className="text-xs text-gray-500 mb-3">
                Search for musicians, add them to the booking, then enter the
                fee they should see on their gig card.
              </p>

              <form
                onSubmit={searchMusicians}
                className="flex flex-col gap-2 sm:flex-row sm:items-center mb-3"
              >
                <input
                  className="border rounded px-3 py-2 w-full"
                  value={musicianSearchQuery}
                  onChange={(e) => setMusicianSearchQuery(e.target.value)}
                  placeholder="Search by name, email, phone or instrument"
                />
                <button
                  type="submit"
                  disabled={searchingMusicians}
                  className="rounded bg-black px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  {searchingMusicians ? "Searching…" : "Search"}
                </button>
              </form>

              {musicianSearchError ? (
                <div className="mb-3 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  {musicianSearchError}
                </div>
              ) : null}

              {musicianSearchResults.length > 0 ? (
                <div className="mb-4 max-h-48 overflow-y-auto rounded border divide-y">
                  {musicianSearchResults.map((musician) => {
                    const musicianId = String(
                      musician?._id ||
                        musician?.musicianId ||
                        musician?.id ||
                        "",
                    );
                    const name =
                      musician?.name ||
                      [musician?.firstName, musician?.lastName]
                        .filter(Boolean)
                        .join(" ") ||
                      musician?.email ||
                      "Musician";

                    return (
                      <button
                        key={musicianId || musician?.email || name}
                        type="button"
                        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-gray-50"
                        onClick={() => addAssignedMusician(musician)}
                      >
                        <span>
                          <span className="block text-sm font-medium text-gray-900">
                            {name}
                          </span>
                          <span className="block text-xs text-gray-500">
                            {[
                              musician?.email,
                              musician?.phone,
                              musician?.instrument || musician?.role,
                            ]
                              .filter(Boolean)
                              .join(" • ") || "No extra details"}
                          </span>
                        </span>
                        <span className="shrink-0 rounded-full bg-[#ff6667] px-3 py-1 text-xs font-medium text-white">
                          Add
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}

              <div className="space-y-2">
                {assignedMusicians.length === 0 ? (
                  <div className="rounded border border-dashed p-3 text-sm text-gray-500">
                    No musicians tagged yet.
                  </div>
                ) : (
                  assignedMusicians.map((member, index) => (
                    <div
                      key={`${member?.musicianId || member?.email || member?.name || index}-${index}`}
                      className="rounded-lg border-2 border-gray-200 bg-gray-50/60 p-4"
                    >
                      <div className="mb-4 flex flex-col gap-3 border-b border-gray-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <div className="text-xs font-medium uppercase tracking-wide text-gray-500">Musician</div>
                          <div className="truncate text-base font-semibold text-gray-900">
                            {member?.name || member?.email || member?.musicianId || "Musician"}
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={
                              sendingOfferIndex === index ||
                              member?.status === "offered" ||
                              member?.status === "accepted" ||
                              member?.status === "confirmed"
                            }
                            className="rounded bg-[#087f9c] px-3 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
                            onClick={() => sendAssignedMusicianOffer(index)}
                          >
                            {sendingOfferIndex === index
                              ? "Sending…"
                              : member?.status === "accepted" || member?.status === "confirmed"
                                ? "Accepted"
                                : member?.status === "offered"
                                  ? "Request sent"
                                  : "Send availability request"}
                          </button>
                          <button
                            type="button"
                            className="rounded border bg-white px-3 py-2 text-sm text-red-600 hover:bg-red-50"
                            onClick={() => removeAssignedMusician(index)}
                          >
                            Remove
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-[minmax(14rem,2fr)_minmax(14rem,1.4fr)_minmax(12rem,1.25fr)_minmax(11rem,1fr)] xl:items-end">
                      <div>
                        <label className="block text-xs text-gray-600 mb-1">
                          Role / instrument
                        </label>
                        <input
                          className="border rounded px-3 py-2 w-full"
                          value={member?.role || member?.instrument || ""}
                          onChange={(e) =>
                            updateAssignedMusician(index, {
                              role: e.target.value,
                              instrument: e.target.value,
                            })
                          }
                          placeholder="e.g. Vocalist, Guitar, DJ"
                        />
                        <button
                          type="button"
                          className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#087f9c] hover:underline"
                          aria-expanded={Boolean(expandedMusicianRoles[index])}
                          onClick={() =>
                            setExpandedMusicianRoles((current) => ({
                              ...current,
                              [index]: !current[index],
                            }))
                          }
                        >
                          {expandedMusicianRoles[index] ? "Hide roles & duties" : "Show roles & duties"}
                          <span aria-hidden="true">{expandedMusicianRoles[index] ? "▴" : "▾"}</span>
                        </button>
                        {expandedMusicianRoles[index] ? <div className="mt-2 flex flex-wrap gap-1.5">
                          {roleOptions.map((role) => {
                            const selected = String(
                              member?.role || member?.instrument || "",
                            )
                              .split(",")
                              .map((item) => item.trim())
                              .includes(role);

                            return (
                              <button
                                key={role}
                                type="button"
                                onClick={() =>
                                  toggleAssignedMusicianRole(index, role)
                                }
                                className={`rounded-full border px-2 py-1 text-[11px] font-medium transition ${
                                  selected
                                    ? "border-[#ff6667] bg-[#ff6667] text-white"
                                    : "border-gray-300 bg-white text-gray-600 hover:border-[#ff6667]"
                                }`}
                              >
                                {role}
                              </button>
                            );
                          })}
                        </div> : null}
                      </div>
                      <div>
                        <label className="block text-xs text-gray-600 mb-1">
                          Gig fee
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            className="min-w-0 flex-1 border rounded px-3 py-2"
                            value={member?.fee ?? ""}
                            onChange={(e) => {
                              const fee = Number(e.target.value || 0) || 0;
                              updateAssignedMusician(index, {
                                fee,
                                totalFee: fee,
                              });
                            }}
                            placeholder="0.00"
                          />
                          <select
                            className="w-24 shrink-0 rounded border bg-white px-2 py-2"
                            value={member?.currency || "GBP"}
                            onChange={(e) =>
                              updateAssignedMusician(index, {
                                currency: e.target.value,
                              })
                            }
                          >
                            <option value="GBP">GBP</option>
                            <option value="EUR">EUR</option>
                            <option value="USD">USD</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-gray-600 mb-1">
                          Early arrival
                        </label>
                        <select
                          className="border rounded px-3 py-2 w-full bg-white"
                          value={Number(member?.earlyArrivalMinutes || 0)}
                          onChange={(e) =>
                            updateAssignedMusician(index, {
                              earlyArrivalMinutes: Number(e.target.value || 0),
                            })
                          }
                        >
                          <option value={0}>Normal arrival</option>
                          <option value={15}>15 mins early</option>
                          <option value={30}>30 mins early</option>
                          <option value={45}>45 mins early</option>
                          <option value={60}>60 mins early</option>
                          <option value={90}>90 mins early</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-gray-600 mb-1">
                          Payment
                        </label>
                        <select
                          className="border rounded px-3 py-2 w-full"
                          value={member?.paymentStatus || "not_due"}
                          onChange={(e) =>
                            updateAssignedMusician(index, {
                              paymentStatus: e.target.value,
                            })
                          }
                        >
                          <option value="not_due">Not due</option>
                          <option value="pending">Pending</option>
                          <option value="paid">Paid</option>
                          <option value="held">Held</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                      </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="font-medium mb-3">Optional manual adjustment</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-gray-600 mb-1">
                  Label
                </label>
                <input
                  className="border rounded px-3 py-2 w-full"
                  value={value.manualAdjustmentLabel || ""}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      manualAdjustmentLabel: e.target.value,
                    })
                  }
                  placeholder="e.g. goodwill discount or manual hire fee"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-600 mb-1">
                  Amount (£)
                </label>
                <input
                  type="number"
                  step="0.01"
                  className="border rounded px-3 py-2 w-full"
                  value={value.manualAdjustmentAmount || ""}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      manualAdjustmentAmount: e.target.value,
                    })
                  }
                  placeholder="0.00"
                />
              </div>
            </div>
          </div>

          <div className="border rounded-lg p-4 bg-gray-50">
            <div className="font-medium mb-3">Updated totals preview</div>
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span>Current/base gross</span>
                <strong>
                  £
                  {Number(value.baseGross || 0).toLocaleString("en-GB", {
                    maximumFractionDigits: 2,
                    minimumFractionDigits: 2,
                  })}
                </strong>
              </div>
              <div className="flex items-center justify-between">
                <span>Extras total</span>
                <strong>
                  £
                  {Number(extrasTotal || 0).toLocaleString("en-GB", {
                    maximumFractionDigits: 2,
                    minimumFractionDigits: 2,
                  })}
                </strong>
              </div>
              <div className="flex items-center justify-between">
                <span>Manual adjustment</span>
                <strong>
                  £
                  {Number(manualAdjustmentAmount || 0).toLocaleString("en-GB", {
                    maximumFractionDigits: 2,
                    minimumFractionDigits: 2,
                  })}
                </strong>
              </div>
              <div className="flex items-center justify-between border-t pt-2">
                <span>New gross total</span>
                <strong>
                  £
                  {Number(recalculatedGross || 0).toLocaleString("en-GB", {
                    maximumFractionDigits: 2,
                    minimumFractionDigits: 2,
                  })}
                </strong>
              </div>
              <div className="flex items-center justify-between">
                <span>Deposit / part payment received</span>
                <strong>
                  £
                  {Number(value.depositAmount || 0).toLocaleString("en-GB", {
                    maximumFractionDigits: 2,
                    minimumFractionDigits: 2,
                  })}
                </strong>
              </div>
              <div className="flex items-center justify-between">
                <span>Estimated new balance</span>
                <strong>
                  £
                  {Number(recalculatedBalance || 0).toLocaleString("en-GB", {
                    maximumFractionDigits: 2,
                    minimumFractionDigits: 2,
                  })}
                </strong>
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="px-4 py-2 border rounded"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            className="px-4 py-2 rounded bg-black text-white disabled:opacity-50"
            disabled={saving}
            onClick={onSave}
          >
            {saving ? "Saving…" : "Save booking update"}
          </button>
        </div>
      </div>
    </div>
  );
}

// --- Agent selector (managed list shared with automation rules)
const AGENTS = AGENT_OPTIONS;

function AgentCell({ value, onSave }) {
  return (
    <select className="border rounded px-2 py-1 w-44" value={normalizeAgent(value)} onChange={(e) => onSave(e.target.value)}>
      {AGENTS.map((agent) => <option key={agent} value={agent}>{agent}</option>)}
    </select>
  );
}

function ContactTypeCell({ value, onSave }) {
  return (
    <select
      className="border rounded px-2 py-1 w-44"
      value={value || "direct_client"}
      onChange={(event) => onSave(event.target.value)}
      title="Who receives client-facing booking automations for this row"
    >
      <option value="direct_client">Direct client</option>
      <option value="agent">Agent / planner</option>
      <option value="end_client_via_agent">End client via agent</option>
    </select>
  );
}

function SiteAutomationsToggle({ value, onChange, compact = false }) {
  const enabled = value !== false;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={`${enabled ? "Turn off" : "Turn on"} website automations for this booking`}
      title={
        enabled
          ? "Website automations are on"
          : "Website automations are off — Monday.com is managing this booking"
      }
      onClick={() => onChange(!enabled)}
      className={`flex items-center gap-2 rounded-full border px-2.5 py-1.5 text-left text-xs font-semibold transition ${
        enabled
          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
          : "border-amber-300 bg-amber-50 text-amber-900"
      } ${compact ? "w-full justify-start whitespace-normal" : "shrink-0"}`}
    >
      <span
        aria-hidden="true"
        className={`relative h-5 w-9 shrink-0 rounded-full transition ${
          enabled ? "bg-emerald-500" : "bg-slate-300"
        }`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${
            enabled ? "left-[18px]" : "left-0.5"
          }`}
        />
      </span>
      <span>{enabled ? "Website on" : "Monday.com"}</span>
    </button>
  );
}

const normaliseBookingMemberTag = (raw = "") => {
  const text = String(raw || "").trim();
  if (!text) return null;

  const objectIdMatch = text.match(/[0-9a-fA-F]{24}/);
  const emailMatch = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);

  const feeMatch = text.match(
    /(?:gig\s*)?fee\s*[:=-]?\s*£?\s*(\d+(?:\.\d{1,2})?)|£\s*(\d+(?:\.\d{1,2})?)/i,
  );

  const fee = Number(feeMatch?.[1] || feeMatch?.[2] || 0) || 0;

  const cleanedName = text
    .replace(/[<(].*?[>)]/g, "")
    .replace(/[0-9a-fA-F]{24}/g, "")
    .replace(
      /(?:[-–—|,]?\s*(?:gig\s*)?fee\s*[:=-]?\s*£?\s*\d+(?:\.\d{1,2})?|[-–—|,]?\s*£\s*\d+(?:\.\d{1,2})?)/gi,
      "",
    )
    .trim();

  return {
    name: cleanedName || text,
    musicianId: objectIdMatch?.[0] || "",
    email: emailMatch?.[0]?.toLowerCase() || "",
    fee,
    totalFee: fee,
  };
};

const parseBookingMemberTags = (value = "") =>
  String(value || "")
    .split(/\n|,/)
    .map(normaliseBookingMemberTag)
    .filter(Boolean);

const getBookingMemberTags = (row = {}) => {
  const source = [
    row.assignedMusicians,
    row.bookingMusicians,
    row.bandLineup,
    row.musicians,
    row.actsSummary?.[0]?.assignedMusicians,
  ].find((items) => Array.isArray(items) && items.length) || [];

  if (!Array.isArray(source)) return [];

  return source
    .map((member) => {
      if (typeof member === "string") return normaliseBookingMemberTag(member);

      const musicianId = String(
        member?.musicianId || member?.userId || member?._id || member?.id || "",
      ).trim();

      const email = String(member?.email || member?.userEmail || "")
        .trim()
        .toLowerCase();

      const name = String(
        member?.name ||
          [member?.firstName, member?.lastName].filter(Boolean).join(" ") ||
          member?.label ||
          email ||
          musicianId ||
          "",
      ).trim();

      const fee =
        Number(
          member?.fee ||
            member?.totalFee ||
            member?.gigFee ||
            member?.payoutAmount ||
            member?.baseFee ||
            0,
        ) || 0;

      if (!name && !email && !musicianId) return null;

      return {
        ...member,
        name,
        email,
        musicianId,
        fee,
        totalFee: fee,
        currency: String(member?.currency || "GBP").toUpperCase(),
        role: String(member?.role || member?.instrument || "").trim(),
        instrument: String(member?.instrument || member?.role || "").trim(),
        earlyArrivalMinutes:
          Number(member?.earlyArrivalMinutes || 0) || 0,
        earlyArrivalTime: String(member?.earlyArrivalTime || "").trim(),
        status: member?.status || "selected",
        paymentStatus: member?.paymentStatus || "not_due",
        source: member?.source || "manual",
      };
    })
    .filter(Boolean);
};

const formatBookingMemberTags = (row = {}) =>
  getBookingMemberTags(row)
    .map((member) => {
      const extras = [member.email, member.musicianId]
        .filter(Boolean)
        .join(" | ");

      const identity = extras ? `${member.name} (${extras})` : member.name;
      const fee = Number(member.fee || member.totalFee || 0) || 0;

      const currency = String(member?.currency || "GBP").toUpperCase();
      const symbol = currency === "EUR" ? "€" : currency === "USD" ? "$" : "£";
      return fee ? `${identity} - ${symbol}${fee}` : identity;
    })
    .filter(Boolean)
    .join("\n");

const getReceiptUrl = (row) => {
  const hasReceipt =
    row?.receiptPdfUrl ||
    row?.receiptUrl ||
    row?.payments?.boardReceiptPdfUrl ||
    row?.payments?.receiptPdfUrl;
  const bookingBoardItemId = getBookingBoardItemId(row);

  return hasReceipt && bookingBoardItemId
    ? `${API_BASE}/invoices/board-receipt/${bookingBoardItemId}`
    : "";
};

const getExtrasReceiptUrl = (row) => {
  const hasExtrasReceipt =
    row?.extrasReceiptPdfUrl ||
    row?.extrasReceiptUrl ||
    row?.payments?.extrasReceiptPdfUrl;
  const bookingBoardItemId = getBookingBoardItemId(row);

  return hasExtrasReceipt && bookingBoardItemId
    ? `${API_BASE}/invoices/board-receipt/${bookingBoardItemId}?invoiceType=extras`
    : "";
};

const todayISODate = () => new Date().toISOString().slice(0, 10);

const getSortableEventDate = (row) => {
  const raw =
    row?.eventDateISO ||
    row?.eventDate ||
    row?.date ||
    row?.bookingDetails?.eventDate ||
    row?.bookingDateISO ||
    row?.eventSheet?.eventDate ||
    row?.eventSheet?.answers?.event_date ||
    row?.eventSheet?.complete?.event_date ||
    "";

  if (!raw) return "";

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }

  const rawString = String(raw).trim();

  if (/^\d{4}-\d{2}-\d{2}/.test(rawString)) {
    return rawString.slice(0, 10);
  }

  const parsed = new Date(rawString);
  if (Number.isNaN(parsed.getTime())) return "";

  return parsed.toISOString().slice(0, 10);
};

const isPastClientRow = (row) => {
  const eventDate = getSortableEventDate(row);
  return Boolean(eventDate && eventDate < todayISODate());
};

const isCancelledBookingRow = (row) =>
  String(row?.bookingStatus || row?.status || "").toLowerCase() === "cancelled";

const hasSortableEventDate = (row) => Boolean(getSortableEventDate(row));

const isEnquiryRow = (row) => {
  const status = String(
    row?.status ||
      row?.bookingStatus ||
      row?.pipelineStatus ||
      row?.enquiryStatus ||
      row?.allocation?.status ||
      "",
  ).toLowerCase();

  if (status.includes("enquiry") || status.includes("lead")) return true;

  const hasBookingRef = Boolean(
    String(row?.bookingRef || row?.bookingId || "").trim(),
  );
  const hasBookingDate = Boolean(
    String(row?.bookingDateISO || row?.bookingDate || "").trim(),
  );
  const hasInvoiceOrPayment = Boolean(
    row?.invoiceUrl ||
    row?.invoicePdfUrl ||
    row?.paymentLink ||
    row?.balanceInvoiceUrl ||
    row?.payments?.boardInvoicePdfUrl,
  );

  return !hasBookingRef && !hasBookingDate && !hasInvoiceOrPayment;
};

export default function BookingBoard() {
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState("");

  // sorting ui state
  const [sortBy, setSortBy] = useState("eventDateISO");

  const [sortDir, setSortDir] = useState("asc");

  // manual add row
  const [newRow, setNewRow] = useState({
    bookerName: "", // NEW
    clientFirstNames: "", // already there
    bookingRef: "",
    eventDateISO: "",
    invoiceDueDateISO: "",
    songSuggestionsDueDateISO: "",
    eventType: "",

    enquiryDateISO: "",
    bookingDateISO: "",
    agent: "Direct",
    siteAutomationsEnabled: true,
    clientEmail: "",
    actName: "",
    actTscName: "",
    actId: "",
    lineupId: "",
    bandSize: "",
    lineupComposition: [],
    lineupSlots: [],
    lineupMode: "standard",
    address: "",
    county: "",
    grossValue: "",
    lineupSelected: "",
    arrivalTime: "",
    finishTime: "", // already added earlier
    commissionGross: "",
    passThroughGross: "",
    paymentLink: "",
    invoiceUrl: "",
    vatRate: 0, // (since you're not VAT registered yet)
    currency: "GBP",
  });
  const [adding, setAdding] = useState(false);
  const [manualActSearch, setManualActSearch] = useState("");
  const [manualActResults, setManualActResults] = useState([]);
  const [manualActLoading, setManualActLoading] = useState(false);
  const [selectedManualAct, setSelectedManualAct] = useState(null);
  const [importingContract, setImportingContract] = useState(false);
  const [contractImportWillOverwrite, setContractImportWillOverwrite] =
    useState(false);
  const [hideInternalTests, setHideInternalTests] = useState(true);
  const [editingRow, setEditingRow] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [creatingPayLinkId, setCreatingPayLinkId] = useState(null);
  const [syncingFinanceId, setSyncingFinanceId] = useState(null);
  const [receiptOptions, setReceiptOptions] = useState(null);
  const [savingReceipt, setSavingReceipt] = useState(false);
  const [sendReceiptWhenPaid, setSendReceiptWhenPaid] = useState({});
  const [includeExtrasInMainInvoice, setIncludeExtrasInMainInvoice] = useState({});
  const [collapsedSections, setCollapsedSections] = useState({
    enquiries: true,
    "upcoming-bookings": false,
    "missing-event-date": true,
    "past-clients": true,
    "cancelled-bookings": true,
  });
  const [expandedRows, setExpandedRows] = useState({});
  const [rowSaveState, setRowSaveState] = useState({});
  const [introEmailPreview, setIntroEmailPreview] = useState(null);
  const [introEmailLoading, setIntroEmailLoading] = useState(false);
  const [introEmailSending, setIntroEmailSending] = useState(false);
  const [cancellingBookingId, setCancellingBookingId] = useState("");
  const [reviewEditor, setReviewEditor] = useState(null);
  const [savingReview, setSavingReview] = useState(false);

  const toggleExpandedRow = (rowId) => {
    setExpandedRows((prev) => ({
      ...prev,
      [rowId]: !prev[rowId],
    }));
  };

  const getCompactRowSummary = (r) => {
    const bookingRef = getDisplayBookingRef(r);
    const eventDate = getDisplayEventDate(r);
    const gross = getDisplayGross(r);
    const actName = getDisplayActTscName(r) || getDisplayActName(r);
    const arrivalTime = getDisplayArrivalTime(r);
    const finishTime = getDisplayFinishTime(r);

    return {
      bookingRef,
      eventDate,
      gross,
      actName,
      arrivalTime,
      finishTime,
    };
  };

  const buildHeaders = () => {
    const token = getAuthToken();
    return {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}`, token } : {}),
    };
  };

  const manualLineupOptions = useMemo(() => {
    const lineups = Array.isArray(selectedManualAct?.lineups)
      ? selectedManualAct.lineups
      : [];
    return lineups
      .map((lineup, index) => {
        const id = String(
          lineup?.lineupId || lineup?._id || lineup?.id || lineup?.uuid || "",
        );
        const label = String(
          lineup?.actSize
          || lineup?.act_size
          || lineup?.name
          || lineup?.lineupName
          || `Lineup ${index + 1}`,
        );
        const bandSize =
          Number(label.match(/\d+/)?.[0])
          || lineup?.bandMembers?.filter?.((member) => member?.instrument)?.length
          || 0;
        const composition = (lineup?.bandMembers || [])
          .filter((member) => !/manager|management/i.test(String(member?.instrument || member?.role || "")))
          .map((member) => member?.instrument || member?.role || "")
          .filter(Boolean);
        return id ? { id, label, bandSize, composition } : null;
      })
      .filter(Boolean);
  }, [selectedManualAct]);

  const selectManualAct = (act) => {
    const displayName = String(act?.tscName || act?.name || "");
    setSelectedManualAct(act);
    setManualActSearch(displayName);
    setManualActResults([]);
    setNewRow((current) => ({
      ...current,
      actId: String(act?._id || ""),
      actName: current.actName || act?.name || displayName,
      actTscName: displayName,
      lineupId: "",
      lineupSelected: "",
      bandSize: "",
      lineupComposition: [],
      lineupSlots: [],
      lineupMode: "standard",
    }));
  };

  useEffect(() => {
    if (!adding) return undefined;

    const term = manualActSearch.trim();
    const selectedName = String(
      selectedManualAct?.tscName || selectedManualAct?.name || "",
    );
    if (
      term.length < 2
      || (newRow.actId && selectedName.toLowerCase() === term.toLowerCase())
    ) {
      setManualActResults([]);
      return undefined;
    }

    const timer = window.setTimeout(async () => {
      setManualActLoading(true);
      try {
        const query = new URLSearchParams({
          q: term,
          limit: "25",
          page: "1",
          fields: "_id,name,tscName,lineups",
          _cb: String(Date.now()),
        });
        const response = await fetch(`${API_BASE}/act/list?${query.toString()}`, {
          headers: buildHeaders(),
          credentials: "include",
        });
        const payload = await response.json();
        const acts =
          (Array.isArray(payload?.acts) && payload.acts)
          || (Array.isArray(payload?.items) && payload.items)
          || (Array.isArray(payload?.data) && payload.data)
          || [];
        setManualActResults(acts);
      } catch (error) {
        console.error("Manual booking act search failed", error);
        setManualActResults([]);
      } finally {
        setManualActLoading(false);
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [adding, manualActSearch, newRow.actId, selectedManualAct]);

  const openIntroEmailPreview = async (row) => {
    setIntroEmailLoading(true);
    try {
      const bookingBoardItemId = getBookingBoardItemId(row);
      const response = await fetch(
        `${API_BASE}/board/bookings/${bookingBoardItemId}/intro-email/preview`,
        { headers: buildHeaders(), credentials: "include" },
      );
      const payload = await response.json();
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.message || "Could not prepare the intro email.");
      }
      setIntroEmailPreview({ row, ...payload.preview });
    } catch (error) {
      window.alert(error.message);
    } finally {
      setIntroEmailLoading(false);
    }
  };

  const sendIntroEmail = async () => {
    const bookingBoardItemId = getBookingBoardItemId(introEmailPreview?.row);
    if (!bookingBoardItemId || introEmailPreview.sentAt) return;
    setIntroEmailSending(true);
    try {
      const response = await fetch(
        `${API_BASE}/board/bookings/${bookingBoardItemId}/intro-email/send`,
        {
          method: "POST",
          headers: buildHeaders(),
          credentials: "include",
          body: JSON.stringify({}),
        },
      );
      const payload = await response.json();
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.message || "Could not send the intro email.");
      }
      setIntroEmailPreview((current) => ({
        ...current,
        sentAt: payload.sentAt,
        sentTo: payload.sentTo,
      }));
      await fetchRows();
    } catch (error) {
      window.alert(error.message);
    } finally {
      setIntroEmailSending(false);
    }
  };

  const fetchRows = async (overrides = {}) => {
    const nextQ = overrides.q ?? q;
    const nextSortBy = overrides.sortBy ?? sortBy;
    const nextSortDir = overrides.sortDir ?? sortDir;

    const params = new URLSearchParams();
    params.set("q", nextQ.trim());
    params.set("sortBy", nextSortBy);
    params.set("sortDir", nextSortDir);

    const url = `${API_BASE}/board/bookings?${params.toString()}`;

    try {
      const res = await fetch(url, {
        headers: buildHeaders(),
        credentials: "include",
      });

      const raw = await res.text();
      let json = null;

      try {
        json = JSON.parse(raw);
      } catch {}

      if (json?.success) setRows(json.rows || []);
      else setRows([]);
    } catch (e) {
      console.error("Board load failed", e);
      setRows([]);
    }
  };

  useEffect(() => {
    fetchRows({ sortBy, sortDir });
  }, [sortBy, sortDir]);

  const mergedRows = useMemo(() => {
    const map = new Map();

    for (const row of rows) {
      const key = getMergeKey(row);
      const existing = map.get(key);
      map.set(key, chooseBetterRow(existing, row));
    }

    return [...map.values()];
  }, [rows]);

  const visibleRows = useMemo(
    () =>
      mergedRows.filter((row) =>
        hideInternalTests ? !isInternalTestBooking(row) : true,
      ),
    [mergedRows, hideInternalTests],
  );

  const enquiryRows = useMemo(
    () => visibleRows.filter((row) => !isCancelledBookingRow(row) && isEnquiryRow(row)),
    [visibleRows],
  );

  const cancelledRows = useMemo(
    () =>
      visibleRows
        .filter((row) => isCancelledBookingRow(row))
        .sort((a, b) =>
          String(b?.cancellation?.cancelledAt || "").localeCompare(
            String(a?.cancellation?.cancelledAt || ""),
          ),
        ),
    [visibleRows],
  );

  const missingDateRows = useMemo(
    () =>
      visibleRows.filter(
        (row) => !isCancelledBookingRow(row) && !isEnquiryRow(row) && !hasSortableEventDate(row),
      ),
    [visibleRows],
  );

  const upcomingRows = useMemo(
    () =>
      visibleRows
        .filter(
          (row) =>
            !isEnquiryRow(row) &&
            !isCancelledBookingRow(row) &&
            hasSortableEventDate(row) &&
            !isPastClientRow(row),
        )
        .sort((a, b) =>
          getSortableEventDate(a).localeCompare(getSortableEventDate(b)),
        ),
    [visibleRows],
  );

  const pastRows = useMemo(
    () =>
      visibleRows
        .filter(
          (row) =>
            !isEnquiryRow(row) &&
            !isCancelledBookingRow(row) &&
            hasSortableEventDate(row) &&
            isPastClientRow(row),
        )
        .sort((a, b) =>
          getSortableEventDate(b).localeCompare(getSortableEventDate(a)),
        ),
    [visibleRows],
  );

  useEffect(() => {
    window.bookingBoardDebug = {
      rows,
      mergedRows,
      visibleRows,
      enquiryRows,
      missingDateRows,
      upcomingRows,
      pastRows,
      cancelledRows,
      counts: {
        rows: rows.length,
        mergedRows: mergedRows.length,
        visibleRows: visibleRows.length,
        enquiries: enquiryRows.length,
        missingDates: missingDateRows.length,
        upcoming: upcomingRows.length,
        past: pastRows.length,
        cancelled: cancelledRows.length,
      },
    };
  }, [
    rows,
    mergedRows,
    visibleRows,
    enquiryRows,
    missingDateRows,
    upcomingRows,
    pastRows,
    cancelledRows,
  ]);

  const boardSections = useMemo(
    () => [
      {
        key: "enquiries",
        title: "Enquiries",
        count: enquiryRows.length,
        rows: enquiryRows,
        accentClass: "border-l-sky-500",
        titleClass: "text-sky-700",
        emptyText: "No enquiries to show.",
      },
      {
        key: "upcoming-bookings",
        title: "Upcoming Bookings",
        count: upcomingRows.length,
        rows: upcomingRows,
        accentClass: "border-l-emerald-500",
        titleClass: "text-emerald-700",
        emptyText: "No upcoming bookings to show.",
      },
      {
        key: "missing-event-date",
        title: "Missing Event Date",
        count: missingDateRows.length,
        rows: missingDateRows,
        accentClass: "border-l-amber-500",
        titleClass: "text-amber-700",
        emptyText:
          "No bookings are missing event dates. These rows are real bookings, but they need an event date before they can move into Upcoming Bookings or Past Clients.",
      },
      {
        key: "past-clients",
        title: "Past Clients",
        count: pastRows.length,
        rows: pastRows,
        accentClass: "border-l-orange-500",
        titleClass: "text-orange-700",
        emptyText: `No past clients to show. Past clients are events before ${todayISODate()}.`,
      },
      {
        key: "cancelled-bookings",
        title: "Cancelled Bookings",
        count: cancelledRows.length,
        rows: cancelledRows,
        accentClass: "border-l-rose-500",
        titleClass: "text-rose-700",
        emptyText: "No cancelled bookings to show.",
      },
    ],
    [enquiryRows, upcomingRows, missingDateRows, pastRows, cancelledRows],
  );

  const toggleSection = (sectionKey) => {
    setCollapsedSections((prev) => ({
      ...prev,
      [sectionKey]: !prev[sectionKey],
    }));
  };

  const onInlineEdit = async (id, patch) => {
    const url = `${API_BASE}/board/bookings/${id}`;
    const previousRow = rows.find((row) => String(row._id) === String(id));
    setRows((prev) =>
      prev.map((row) =>
        String(row._id) === String(id) ? { ...row, ...patch } : row,
      ),
    );
    setRowSaveState((prev) => ({ ...prev, [id]: "saving" }));
    try {
      const res = await fetch(url, {
        method: "PATCH",
        headers: buildHeaders(),
        credentials: "include",
        body: JSON.stringify(patch),
      });
      const raw = await res.text();
      let json = null;
      try {
        json = JSON.parse(raw);
      } catch {}
      if (json?.success) {
        setRows((prev) => prev.map((r) => (r._id === id ? json.row : r)));
        setRowSaveState((prev) => ({ ...prev, [id]: "saved" }));
        window.setTimeout(
          () => setRowSaveState((prev) => ({ ...prev, [id]: "" })),
          1400,
        );
        return true;
      }

      throw new Error(json?.message || `Update failed (${res.status})`);
    } catch (e) {
      console.error("PATCH failed", e);
      if (previousRow) {
        setRows((prev) =>
          prev.map((row) =>
            String(row._id) === String(id) ? previousRow : row,
          ),
        );
      }
      setRowSaveState((prev) => ({ ...prev, [id]: "error" }));
      window.alert(e.message || "This booking could not be updated.");
      return false;
    }
  };

  const cancelBooking = async (row) => {
    const confirmedMusicians = [
      ...(row?.assignedMusicians || []),
      ...(row?.bookingMusicians || []),
      ...(row?.bandLineup || []),
    ].filter((member, index, all) => {
      const active = ["accepted", "confirmed"].includes(
        String(member?.status || "").toLowerCase(),
      );
      const identity = String(member?.email || member?.musicianId || member?.name || "");
      return active && identity && all.findIndex((candidate) =>
        String(candidate?.email || candidate?.musicianId || candidate?.name || "") === identity,
      ) === index;
    });
    const names = confirmedMusicians.map((member) => member?.name || member?.firstName).filter(Boolean);
    const feeInput = window.prompt(
      "Cancellation fee due to each confirmed musician (£). Enter 0 when no fee applies:",
      "0",
    );
    if (feeInput === null) return;
    const cancellationFeeAmount = Number(String(feeInput).replace(/[£,]/g, ""));
    if (!Number.isFinite(cancellationFeeAmount) || cancellationFeeAmount < 0) {
      window.alert("Enter a valid cancellation fee of 0 or more.");
      return;
    }
    const reason = window.prompt(
      "Optional internal cancellation note:",
      "Client cancelled",
    );
    if (reason === null) return;
    const confirmed = window.confirm(
      `Cancel ${getDisplayActTscName(row) || getDisplayActName(row) || "this booking"} on ${getDisplayEventDate(row) || "the booked date"}?\n\n${names.length ? `This will send the approved cancellation WhatsApp to: ${names.join(", ")}.` : "No confirmed musician WhatsApp recipients were found."}\nCancellation fee per confirmed musician: £${cancellationFeeAmount.toFixed(2)}.\n\nClient automations will be stopped and the booking will move to Cancelled Bookings.`,
    );
    if (!confirmed) return;

    setCancellingBookingId(String(row?._id || ""));
    try {
      const response = await fetch(`${API_BASE}/board/bookings/${row._id}/cancel`, {
        method: "POST",
        headers: buildHeaders(),
        credentials: "include",
        body: JSON.stringify({ cancellationFeeAmount, reason }),
      });
      const payload = await response.json();
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.message || "The booking could not be cancelled.");
      }
      setRows((current) => current.map((item) =>
        String(item?._id) === String(row?._id) ? payload.row : item,
      ));
      const failures = payload?.failedNotifications?.length || 0;
      window.alert(
        failures
          ? `${payload.message} Please contact the failed recipient${failures === 1 ? "" : "s"} manually.`
          : payload.message,
      );
    } catch (error) {
      window.alert(error.message || "The booking could not be cancelled.");
    } finally {
      setCancellingBookingId("");
    }
  };

  const openReviewEditor = (row, source = "other") => {
    const existing = row?.review || {};
    const existingSource =
      source === "google"
        ? "google"
        : ["internal", "trustpilot", "other"].includes(existing.source)
          ? existing.source
          : "other";
    setReviewEditor({
      row,
      source: existingSource,
      comment: existing.comment || "",
      rating: existing.rating || (existingSource === "google" ? 5 : ""),
      clientFirstName: existing.clientFirstName || getClientFirstNames(row) || "",
      clientLastName: existing.clientLastName || "",
    });
  };

  const recordBookingReview = async () => {
    const row = reviewEditor?.row;
    const existing = row?.review || {};
    const comment = String(reviewEditor?.comment || "").trim();
    const hasRating = String(reviewEditor?.rating ?? "").trim() !== "";
    const rating = hasRating ? Number(reviewEditor.rating) : null;
    if (!row || !comment) {
      window.alert("Please enter the review text.");
      return;
    }
    if (
      (reviewEditor.source === "google" && !hasRating) ||
      (hasRating && (!Number.isFinite(rating) || rating < 1 || rating > 5))
    ) {
      window.alert(
        reviewEditor.source === "google"
          ? "Please choose a rating from 1 to 5 stars for a Google review."
          : "Please choose a rating from 1 to 5 stars, or clear the rating.",
      );
      return;
    }

    setSavingReview(true);
    try {
      const response = await fetch(
        `${API_BASE}/board/bookings/${row._id}/review`,
        {
          method: "PUT",
          headers: buildHeaders(),
          credentials: "include",
          body: JSON.stringify({
            reviewId: existing.reviewId || "",
            comment,
            rating,
            clientFirstName: String(reviewEditor.clientFirstName || "").trim(),
            clientLastName: String(reviewEditor.clientLastName || "").trim(),
            clientEmail: getPrimaryEmail(row),
            source: reviewEditor.source,
            eventDate: row.eventDateISO || "",
            eventType: row.eventType || "",
            eventLocation: row.county || row.address || "",
            actId: row.actId || row.actsSummary?.[0]?.actId || "",
          }),
        },
      );
      const json = await response.json();
      if (!response.ok || !json?.success) {
        throw new Error(json?.message || "Could not save feedback.");
      }

      await fetchRows();
      setReviewEditor(null);
      window.alert(
        `Review saved and linked to ${json.linkedMusicianCount || 0} confirmed musician${json.linkedMusicianCount === 1 ? "" : "s"}${json.linkedAct ? " and the act profile" : ""}.`,
      );
    } catch (error) {
      console.error("Review save failed", error);
      window.alert(error.message || "Could not save the review.");
    } finally {
      setSavingReview(false);
    }
  };

  const openEditModal = (row) => {
    setEditingRow(row);
    setEditForm(buildEditStateFromRow(row));
  };

  const saveBookingUpdate = async () => {
    if (!editingRow || !editForm?._id) return;

    const cleanedExtras = (editForm.extras || [])
      .map((extra) => ({
        key: String(extra?.key || "").trim(),
        name: String(extra?.name || extra?.key || "Extra").trim(),
        quantity: Number(extra?.quantity || 1) || 1,
        price: Number(extra?.price || 0) || 0,
        passThroughGross: Number(extra?.passThroughGross || 0) || 0,
        managementGross: Number(extra?.managementGross || 0) || 0,
        paidAmount: Number(extra?.paidAmount || 0) || 0,
        paidAt: extra?.paidAt ? String(extra.paidAt).slice(0, 10) : "",
        addsMusician: extra?.addsMusician === true,
        musicianRole: extra?.musicianRole || "",
        refundableDeposit: Boolean(extra?.refundableDeposit),
        finishTime: extra?.finishTime || "",
        arrivalTime: extra?.arrivalTime || "",
        category: extra?.category || "",
        pricingMode: extra?.pricingMode || "flat",
        appliedMinutes: Number(extra?.appliedMinutes || 0) || 0,
        billableMemberCount: Number(extra?.billableMemberCount || 0) || 0,
        payoutMemberIds: Array.isArray(extra?.payoutMemberIds)
          ? extra.payoutMemberIds.filter((id) => isValidObjectIdString(id))
          : [],
        payoutMemberNames: Array.isArray(extra?.payoutMemberNames)
          ? extra.payoutMemberNames
          : [],

        paLateStay: extra?.paLateStay
          ? {
              ...extra.paLateStay,
              memberIds: Array.isArray(extra?.paLateStay?.memberIds)
                ? extra.paLateStay.memberIds.filter((id) =>
                    isValidObjectIdString(id),
                  )
                : [],
              memberNames: Array.isArray(extra?.paLateStay?.memberNames)
                ? extra.paLateStay.memberNames
                : [],
            }
          : null,
        includeOnMainInvoice: extra?.includeOnMainInvoice !== false,
        includeOnExtrasInvoice: extra?.includeOnExtrasInvoice !== false,
      }))
      .filter(
        (extra) =>
          extra.name ||
          extra.key ||
          extra.price ||
          extra.finishTime ||
          extra.arrivalTime,
      );

    const invalidPayment = cleanedExtras.find(extra => extra.paidAmount < 0 || extra.paidAmount > extra.price * extra.quantity || (extra.paidAmount > 0 && !/^\d{4}-\d{2}-\d{2}$/.test(extra.paidAt)));
    if (invalidPayment) {
      window.alert(`Enter a payment date and an amount between £0 and the full line total for ${invalidPayment.name}.`);
      return;
    }
    cleanedExtras.forEach(extra => { extra.paidAt = extra.paidAmount > 0 && extra.paidAt ? `${extra.paidAt}T12:00:00.000Z` : null; });

    const assignedMusicians = Array.isArray(editForm.assignedMusicians)
      ? editForm.assignedMusicians
          .map((member) => {
            const fee =
              Number(
                member?.fee ||
                  member?.totalFee ||
                  member?.gigFee ||
                  member?.payoutAmount ||
                  0,
              ) || 0;

            return {
              ...member,
              name: String(member?.name || "").trim(),
              email: String(member?.email || "")
                .trim()
                .toLowerCase(),
              musicianId: String(
                member?.musicianId || member?._id || member?.id || "",
              ).trim(),
              role: String(member?.role || member?.instrument || "").trim(),
              instrument: String(
                member?.instrument || member?.role || "",
              ).trim(),
              fee,
              totalFee: fee,
              currency: String(member?.currency || "GBP").toUpperCase(),
              earlyArrivalMinutes:
                Number(member?.earlyArrivalMinutes || 0) || 0,
              earlyArrivalTime: String(member?.earlyArrivalTime || "").trim(),
              paymentStatus: member?.paymentStatus || "not_due",
              status: member?.status || "selected",
              source: member?.source || "manual",
            };
          })
          .filter((member) => member.name || member.email || member.musicianId)
      : parseBookingMemberTags(editForm.assignedMusiciansText);

    const extrasTotal = cleanedExtras.reduce(
      (sum, extra) =>
        sum + Number(extra.price || 0) * Number(extra.quantity || 1),
      0,
    );

    const manualAdjustmentAmount =
      Number(editForm.manualAdjustmentAmount || 0) || 0;

    const newGross = Math.max(
      0,
      Number(editForm.baseGross || 0) + extrasTotal + manualAdjustmentAmount,
    );

    const invoiceCompany = String(
      editForm.invoiceCompany || "TSC",
    ).toUpperCase();
    const bookingDateISO = editForm.bookingDateISO || "";
    const vatRate = getVatRateForBookingDate(invoiceCompany, bookingDateISO);

    const commissionGross = clamp0(editForm.commissionGross);
    const passThroughGross = clamp0(editForm.passThroughGross);
    const { vat: commissionVat, net: commissionNet } =
      calcVatFromVatInclusiveGross(commissionGross, vatRate);

    const depositAmount = Number(editForm.depositAmount || 0) || 0;
    const newBalance = Math.max(0, newGross - depositAmount);

    const currentActsSummary = Array.isArray(editingRow?.actsSummary)
      ? editingRow.actsSummary
      : [];
    const firstAct = currentActsSummary[0] || {};
    const nextPerformance = {
      ...(firstAct?.performance || {}),
      ...(editingRow?.performanceTimes || {}),
      arrivalTime: editForm.arrivalTime ?? "",
      startTime: editForm.startTime ?? "",
      finishTime: editForm.finishTime ?? "",
      paLightsFinishTime: editForm.paLightsFinishTime ?? "",
      paLightsFinishDayOffset:
        Number(editForm.paLightsFinishDayOffset || 0) || 0,
    };
    const existingEventDate =
      editingRow?.eventDateISO ||
      editingRow?.eventDate ||
      editingRow?.date ||
      editingRow?.bookingDetails?.eventDate ||
      editingRow?.eventSheet?.eventDate ||
      "";

    const patch = {
      ...(editForm.eventDateISO || existingEventDate
        ? { eventDateISO: editForm.eventDateISO || existingEventDate }
        : {}),
      invoiceCompany,
      bookingDateISO,
      invoiceDateISO: bookingDateISO,
      invoiceDueDateISO: editForm.invoiceDueDateISO || "",
      songSuggestionsDueDateISO: editForm.songSuggestionsDueDateISO || "",
      eventType: normalizeEventType(editForm.eventType),
      contactRole: editForm.contactRole || "direct_client",
      siteAutomationsEnabled: editForm.siteAutomationsEnabled !== false,
      eventSheetLink: String(editForm.eventSheetLink || "").trim(),
      draftSetlistLink: String(editForm.draftSetlistLink || "").trim(),
      whatsappGroupLink: String(editForm.whatsappGroupLink || "").trim(),
      clientAddress: String(editForm.clientAddress || "").trim(),
      extrasBillingName: String(editForm.extrasBillingName || "").trim(),
      extrasBillingEmail: String(editForm.extrasBillingEmail || "")
        .trim()
        .toLowerCase(),
      extrasBillingAddress: String(
        editForm.extrasBillingAddress || "",
      ).trim(),
      totals: {
        ...(editingRow?.totals || {}),
        fullAmount: Number(newGross.toFixed(2)),
        depositAmount: Number(depositAmount.toFixed(2)),
      },
      // The board API persists this value into payments.depositAmount and
      // payments.depositChargedAmount. Keeping it top-level in the request
      // prevents modal edits from being discarded when totals are sanitised.
      depositAmount: Number(depositAmount.toFixed(2)),
      originalBookingTotal: Number(Number(editForm.baseGross || 0).toFixed(2)),
      grossValue: Number(newGross.toFixed(2)),
      extras: cleanedExtras,
      manualAdjustment: {
        label: String(editForm.manualAdjustmentLabel || ""),
        amount: Number(manualAdjustmentAmount.toFixed(2)),
      },
      manualAdjustmentLabel: String(editForm.manualAdjustmentLabel || ""),
      manualAdjustmentAmount: Number(manualAdjustmentAmount.toFixed(2)),
      amount: Number(
        editingRow?.amount || editingRow?.totals?.chargedAmount || 0,
      ),
      assignedMusicians,
      bookingMusicians: assignedMusicians,
      bandLineup: assignedMusicians,
      fee: Number(newGross.toFixed(2)),
      balanceAmountPence: Math.round(newBalance * 100),
      performanceTimes: nextPerformance,
      bookingDetails: {
        ...(editingRow?.bookingDetails || {}),
        playlistService: editForm.playlistService || "",
        djServicesBooked: editForm.playlistService === "pro_dj",
        extras: cleanedExtras,
        lateStayAppliesTo: editForm.lateStayAppliesTo || "whole_band",
        selectedLateStayMembers: Array.isArray(editForm.selectedLateStayMembers)
          ? editForm.selectedLateStayMembers
          : [],
        assignedMusicians,
      },
      accounting: {
        invoiceCompany,
        paymentStage: String(editingRow?.accounting?.paymentStage || ""),
        vatRate,
        commissionGross: Number(commissionGross.toFixed(2)),
        commissionVat: Number(commissionVat.toFixed(2)),
        commissionNet: Number(commissionNet.toFixed(2)),
        passThroughGross: Number(passThroughGross.toFixed(2)),
        currency: String(
          editingRow?.accounting?.currency ||
            editingRow?.totals?.currency ||
            "GBP",
        ),
      },
      notes: [
        editingRow?.notes || "",
        editForm.manualAdjustmentLabel && manualAdjustmentAmount
          ? `Manual adjustment: ${editForm.manualAdjustmentLabel} (£${manualAdjustmentAmount.toFixed(2)})`
          : "",
      ]
        .filter(Boolean)
        .join("\n"),
      actsSummary: currentActsSummary.length
        ? currentActsSummary.map((act, index) => {
            if (index !== 0) return act;
            return {
              ...act,
              selectedExtras: cleanedExtras,
              assignedMusicians,
              performance: {
                ...(act?.performance || {}),
                ...nextPerformance,
              },
            };
          })
        : currentActsSummary,
    };

    try {
      setSavingEdit(true);
      const res = await fetch(`${API_BASE}/board/bookings/${editForm._id}`, {
        method: "PATCH",
        headers: buildHeaders(),
        credentials: "include",
        body: JSON.stringify(patch),
      });
      const raw = await res.text();
      let json = null;
      try {
        json = JSON.parse(raw);
      } catch {}
      if (json?.success && json?.row) {
        setRows((prev) =>
          prev.map((row) => (row._id === json.row._id ? json.row : row)),
        );
        setEditingRow(null);
        setEditForm(null);
      } else {
        console.error("Booking update save response:", json || raw);
        window.alert(json?.message || "Booking update could not be saved.");
      }
    } catch (error) {
      console.error("save booking update failed", error);
      window.alert(error?.message || "Booking update failed.");
    } finally {
      setSavingEdit(false);
    }
  };

  // --- Helpers for deposit, band size, booking details summary ---
  const calcDeposit = (gross) => {
    if (!gross) return null;
    const n = Math.ceil((Number(gross) - 50) * 0.2) + 50;
    return n > 0 ? n : null;
  };

  const extractBandSize = (row) => {
    if (Number(row?.bandSize)) return Number(row.bandSize);
    if (Number(row?.actsSummary?.[0]?.bandSize))
      return Number(row.actsSummary[0].bandSize);

    const lineupLabel = String(
      row?.lineupSelected ||
        row?.actsSummary?.[0]?.lineupLabel ||
        row?.actsSummary?.[0]?.lineup?.actSize ||
        "",
    );

    const m = lineupLabel.match(/(\d+)\s*[- ]?\s*piece/i);
    return m ? Number(m[1]) : 0;
  };

  const summariseBookingDetails = (bd = {}, row) => {
    const bits = [];

    if (bd?.ceremony?.start || bd?.ceremony?.end) {
      bits.push(
        `Ceremony ${bd.ceremony.start || "?"}–${bd.ceremony.end || "?"}`,
      );
    }

    if (bd?.afternoon?.start || bd?.afternoon?.end) {
      bits.push(
        `Afternoon ${bd.afternoon.start || "?"}–${bd.afternoon.end || "?"}`,
      );
    }

    if (Array.isArray(bd?.evening?.sets) && bd.evening.sets.length) {
      bits.push(
        `Evening ${bd.evening.sets.map((s) => `${s.start || "?"}–${s.end || "?"}`).join(", ")}`,
      );
    }

    if (bd?.djServicesBooked) bits.push("DJ booked");

    const extras = Array.isArray(bd?.extras)
      ? bd.extras
      : Array.isArray(row?.actsSummary?.[0]?.selectedExtras)
        ? row.actsSummary[0].selectedExtras
        : [];

    if (extras.length) {
      const extrasLabel = extras
        .map((extra) => {
          const qty = Number(extra?.quantity || 1) || 1;
          const price = Number(extra?.price || 0) || 0;
          const finish = extra?.finishTime ? ` until ${extra.finishTime}` : "";
          return `${qty > 1 ? `${qty}x ` : ""}${extra?.name || extra?.key || "Extra"}${finish}${price ? ` (£${price})` : ""}`;
        })
        .join(", ");

      if (extrasLabel) bits.push(`Extras: ${extrasLabel}`);
    }

    const perf =
      row?.performanceTimes || row?.actsSummary?.[0]?.performance || {};
    if (perf?.startTime || perf?.finishTime) {
      bits.push(
        `Performance ${perf.startTime || "?"}–${perf.finishTime || "?"}`,
      );
    }

    const venueName = row?.eventSheet?.answers?.venue_name || row?.venue || "";
    if (venueName) bits.push(venueName);

    const firstSec = summariseEventSheetFirstSection(row);
    if (firstSec) bits.unshift(firstSec);

    return bits.join(" • ");
  };

  const syncBookingToFinance = async (row) => {
    const busyKey = String(row?._id || "");

    const eventDateISO = String(
      row?.eventDateISO || row?.eventDate || getDisplayEventDate(row) || "",
    ).slice(0, 10);

    const clientName = String(
      getClientFirstNames(row) ||
        row?.clientName ||
        row?.bookerName ||
        row?.clientFirstNames ||
        "",
    ).trim();

    const actName = String(
      getDisplayActTscName(row) ||
        getDisplayActName(row) ||
        row?.actTscName ||
        row?.actName ||
        row?.actsSummary?.[0]?.tscName ||
        row?.actsSummary?.[0]?.name ||
        "",
    ).trim();

    const grossValue =
      Number(getDisplayGross(row) || row?.grossValue || 0) || 0;

    const missing = [];
    if (!eventDateISO) missing.push("event date");
    if (!clientName) missing.push("client name");
    if (!actName) missing.push("act name");
    if (!grossValue) missing.push("gross value");

    if (missing.length) {
      window.alert(
        `Finance sync needs the following before it can continue: ${missing.join(
          ", ",
        )}.\n\nPlease add these to the booking board row, then try syncing again.`,
      );
      return;
    }

    try {
      setSyncingFinanceId(busyKey);

      const repairPatch = {
        eventDateISO,
        clientFirstNames: clientName,
        clientName,
        bookerName: row?.bookerName || clientName,
        actName,
        actTscName: row?.actTscName || actName,
        grossValue,
        fee: grossValue,
        totals: {
          ...(row?.totals || {}),
          fullAmount: grossValue,
        },
      };

      const patchRes = await fetch(`${API_BASE}/board/bookings/${row._id}`, {
        method: "PATCH",
        headers: buildHeaders(),
        credentials: "include",
        body: JSON.stringify(repairPatch),
      });

      const patchRaw = await patchRes.text();
      let patchJson = null;
      try {
        patchJson = JSON.parse(patchRaw);
      } catch {}

      if (!patchRes.ok || !patchJson?.success) {
        console.error(
          "Finance sync repair patch failed:",
          patchJson || patchRaw,
        );
        window.alert(
          patchJson?.message ||
            "Could not update the booking board row before syncing to finance.",
        );
        return;
      }

      const repairedRow = patchJson.row || { ...row, ...repairPatch };

      setRows((prev) =>
        prev.map((existingRow) =>
          existingRow._id === row._id ? repairedRow : existingRow,
        ),
      );

      const url = `${API_BASE}/finance/forecast/bookings/sync-from-board/${row._id}`;
      console.log("Sync finance URL:", url);

      const res = await fetch(url, {
        method: "POST",
        headers: buildHeaders(),
        credentials: "include",
      });

      const raw = await res.text();
      let json = null;

      try {
        json = JSON.parse(raw);
      } catch {
        console.error("Non-JSON sync response:", raw);
        window.alert(
          `Sync failed: backend returned non-JSON. Check route/API_BASE.`,
        );
        return;
      }

      if (!res.ok || !json?.success) {
        console.error("Finance sync failed:", json);
        window.alert(json?.message || "Could not sync booking to finance.");
        return;
      }

      window.alert("Booking synced to finance forecast.");
      await fetchRows();
    } catch (error) {
      console.error("sync finance failed", error);
      window.alert(error.message || "Sync failed.");
    } finally {
      setSyncingFinanceId(null);
    }
  };

  const createPayLinkForRow = async (row) => {
    const bookingRef = getDisplayBookingRef(row);

    // Total booking value (major units)
    const grossMajor = Number(getDisplayGross(row) || 0) || 0;

    // What they've already paid (major units).
    // Prefer explicit chargedAmount if present, otherwise fall back to deposit amount.
    const chargedMajor =
      Number(
        row?.totals?.chargedAmount ??
          row?.payments?.depositChargedAmount ??
          row?.payments?.depositAmount ??
          row?.amount ??
          0,
      ) || 0;

    // Remaining (major)
    const remainingMajor = Math.max(0, +(grossMajor - chargedMajor).toFixed(2));

    // Decide invoice stage:
    // - remaining > 0 AND they've already paid something -> BALANCE (invoice remaining)
    // - remaining > 0 AND they've paid nothing -> FULL (invoice gross)
    // - remaining == 0 -> nothing to invoice
    let stage = "";
    let invoiceMajor = 0;

    if (remainingMajor > 0 && chargedMajor > 0) {
      stage = "balance";
      invoiceMajor = remainingMajor;
    } else if (remainingMajor > 0) {
      stage = "full";
      invoiceMajor = grossMajor;
    } else {
      window.alert("No outstanding amount to invoice.");
      return;
    }

    // Pence
    const amountPence = Math.round(invoiceMajor * 100);
    const customerEmail = getPrimaryEmail(row);
    const customerName = getClientFirstNames(row);

    if (!bookingRef || !customerEmail || amountPence <= 0) {
      window.alert(
        "Missing booking ref, client email, or amount for invoice creation.",
      );
      return;
    }

    const busyKey = String(row?._id || bookingRef);

    try {
      setCreatingPayLinkId(busyKey);

      const res = await fetch(`${API_BASE}/invoices/create`, {
        method: "POST",
        headers: buildHeaders(),
        credentials: "include",
        body: JSON.stringify({
          bookingIdOrRef: bookingRef,
          stage,
          amountPence,
          currency: String(
            row?.totals?.currency || row?.payments?.currency || "GBP",
          ),
          customerEmail,
          customerName,
          metadata: {
            source: "admin_booking_board",
            rowId: String(row?._id || ""),
          },
        }),
      });

      const raw = await res.text();
      let json = null;
      try {
        json = JSON.parse(raw);
      } catch {}

      if (!json?.success) {
        console.error("create pay link failed", json || raw);
        window.alert(json?.message || "Failed to create pay link.");
        return;
      }

      // Refresh so payment/invoice links show
      await fetchRows();
    } catch (e) {
      console.error("createPayLinkForRow failed", e);
      window.alert(e?.message || "Failed to create pay link.");
    } finally {
      setCreatingPayLinkId(null);
    }
  };

  const getFirstValidEmail = (row) => {
    const raw =
      row?.clientEmails?.[0]?.email || row?.clientEmail || row?.userEmail || "";

    return (
      String(raw)
        .split(",")
        .map((e) => e.trim())
        .find((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) || ""
    );
  };

  const createInvoiceForRow = async (
    row,
    invoiceType = "main",
    { includeExtras = false } = {},
  ) => {
    try {
      const bookingBoardItemId = getBookingBoardItemId(row);
      if (!bookingBoardItemId) {
        window.alert("This booking is not linked to a Booking Board row yet.");
        return;
      }
      const res = await fetch(`${API_BASE}/invoices/create-board-invoice`, {
        method: "POST",
        headers: buildHeaders(),
        credentials: "include",
        body: JSON.stringify({
          documentType: "invoice",

          invoiceType,
          bookingId: bookingBoardItemId,
          includePaymentLink: false,
          includeExtras: invoiceType === "main" && includeExtras,
        }),
      });

      const raw = await res.text();
      let json = null;

      try {
        json = JSON.parse(raw);
      } catch {
        console.error("Non-JSON invoice response:", raw);
        window.alert("Invoice failed: backend returned non-JSON.");
        return;
      }

      if (!res.ok || !json?.success) {
        console.error("create invoice failed:", json || raw);
        window.alert(json?.message || "Could not create invoice.");
        return;
      }

      const updatedRow = json.row || json.booking || null;

      if (updatedRow?._id) {
        setRows((prev) =>
          prev.map((existingRow) =>
            existingRow._id === updatedRow._id ? updatedRow : existingRow,
          ),
        );
      } else {
        await fetchRows();
      }

      const apiRoot = String(API_BASE || "").replace(/\/api\/?$/, "");
      const previewUrl = json.previewUrl
        ? `${apiRoot}${json.previewUrl}${
            invoiceType === "main" && includeExtras
              ? `${String(json.previewUrl).includes("?") ? "&" : "?"}includeExtras=1`
              : ""
          }`
        : bookingBoardItemId
          ? `${API_BASE}/invoices/board-invoice/${bookingBoardItemId}${
              invoiceType !== "main" ? `?invoiceType=${invoiceType}` : ""
            }`
          : "";

      // Open the immutable PDF produced by this request. The live preview is
      // only a fallback because it is rebuilt from the current booking row and
      // can otherwise disagree with the just-generated invoice.
      const nextInvoiceUrl =
        json.invoiceUrl ||
        json.invoicePdfUrl ||
        updatedRow?.invoiceUrl ||
        updatedRow?.invoicePdfUrl ||
        updatedRow?.payments?.boardInvoicePdfUrl ||
        previewUrl ||
        "";

      if (nextInvoiceUrl) {
        window.open(nextInvoiceUrl, "_blank", "noopener,noreferrer");
      } else {
        window.alert("Invoice generated, but no invoice URL was returned.");
      }
    } catch (error) {
      console.error("create invoice failed", error);
      window.alert(error?.message || "Invoice failed.");
    }
  };

  const createReceiptForRow = async (row, receiptType = "main", options = null) => {
    const isExtrasReceipt = receiptType === "extras";
    const isDepositReceipt = receiptType === "deposit";

    const isPaid = isExtrasReceipt
      ? Boolean(
          row?.extrasPaid ||
          row?.extrasStatus === "paid" ||
          row?.payments?.extrasPaymentReceived ||
          row?.payments?.extrasInvoicePaid,
        )
      : isDepositReceipt
        ? String(row?.depositInvoice?.status || "").toLowerCase() === "paid"
      : isBookingPaid(row);

    if (!isPaid) {
      window.alert(
        isExtrasReceipt
          ? "Please mark the extras invoice as paid before generating an extras receipt."
          : isDepositReceipt
            ? "Please mark the deposit invoice as paid before generating its receipt."
          : "Please mark the invoice as paid before generating a receipt.",
      );
      return { success: false };
    }

    if (!options) {
      const storedPaidAt = isExtrasReceipt
        ? row?.payments?.extrasPaidAt || row?.extrasPaidAt
        : isDepositReceipt
          ? row?.depositInvoice?.paidAt
          : row?.payments?.paidAt || row?.paidAt || row?.payments?.invoicePaidAt || row?.payments?.balancePaymentReceivedAt;
      setReceiptOptions({
        row,
        receiptType,
        paymentDate: toDateInputValue(storedPaidAt),
        sendReceipt: Boolean(getPrimaryEmail(row)),
      });
      return { success: false };
    }

    try {
      setSavingReceipt(true);
      const bookingBoardItemId = getBookingBoardItemId(row);
      if (!bookingBoardItemId) {
        window.alert("This booking is not linked to a Booking Board row yet.");
        return { success: false };
      }
      const res = await fetch(`${API_BASE}/invoices/create-board-receipt`, {
        method: "POST",
        headers: buildHeaders(),
        credentials: "include",
        body: JSON.stringify({
          bookingId: bookingBoardItemId,
          documentType: "receipt",
          invoiceType: receiptType,
          paymentDate: options.paymentDate,
          sendReceipt: Boolean(options.sendReceipt),
        }),
      });

      const raw = await res.text();
      let json = null;

      try {
        json = JSON.parse(raw);
      } catch {
        console.error("Non-JSON receipt response:", {
          status: res.status,
          statusText: res.statusText,
          body: raw,
        });
        window.alert(
          `Receipt failed: backend returned non-JSON.\n\n${raw.slice(0, 250)}`,
        );
        return { success: false };
      }

      if (!res.ok || !json?.success) {
        console.error("create receipt failed", json || raw);
        window.alert(json?.message || "Could not create receipt.");
        return { success: false };
      }

      const updatedRow = json.row || json.booking || null;

      if (updatedRow?._id) {
        setRows((prev) =>
          prev.map((existingRow) =>
            existingRow._id === updatedRow._id ? updatedRow : existingRow,
          ),
        );
      } else {
        await fetchRows();
      }

      const apiRoot = String(API_BASE || "").replace(/\/api\/?$/, "");
      const previewUrl = json.previewUrl
        ? `${apiRoot}${json.previewUrl}`
        : bookingBoardItemId
          ? `${API_BASE}/invoices/board-receipt/${bookingBoardItemId}${
              isExtrasReceipt ? "?invoiceType=extras" : ""
            }`
          : "";

      const nextReceiptUrl = isExtrasReceipt
        ? previewUrl ||
          json.extrasReceiptUrl ||
          json.extrasReceiptPdfUrl ||
          updatedRow?.extrasReceiptUrl ||
          updatedRow?.extrasReceiptPdfUrl ||
          updatedRow?.payments?.extrasReceiptPdfUrl
        : previewUrl ||
          json.receiptUrl ||
          json.receiptPdfUrl ||
          updatedRow?.receiptUrl ||
          updatedRow?.receiptPdfUrl ||
          updatedRow?.payments?.receiptPdfUrl ||
          updatedRow?.payments?.boardReceiptPdfUrl;

      if (nextReceiptUrl && options.openReceipt !== false) {
        window.open(nextReceiptUrl, "_blank", "noopener,noreferrer");
      } else if (!nextReceiptUrl) {
        window.alert("Receipt generated, but no receipt URL was returned.");
      }
      setReceiptOptions(null);
      if (options.sendReceipt && json?.receiptEmailResult && !json.receiptEmailResult.ok) {
        window.alert(`The receipt was generated, but the email could not be sent: ${json.receiptEmailResult.error || json.receiptEmailResult.reason || "email delivery failed"}`);
        return { success: true, emailSent: false };
      }
      return {
        success: true,
        emailSent: options.sendReceipt
          ? json?.receiptEmailResult?.ok !== false
          : null,
      };
    } catch (error) {
      console.error("create receipt failed", error);
      window.alert(error?.message || "Receipt failed.");
      return { success: false };
    } finally {
      setSavingReceipt(false);
    }
  };

  const sendAnyPaidReceiptsForRow = async (row) => {
    const rowId = String(row?._id || getDisplayBookingRef(row));
    const email = getPrimaryEmail(row);
    if (!email) return { attempted: 0, sent: 0 };

    const extrasPaid = Boolean(
      row?.extrasPaid ||
      row?.extrasStatus === "paid" ||
      row?.payments?.extrasPaymentReceived ||
      row?.payments?.extrasInvoicePaid,
    );
    const receiptsToSend = [];

    if (isBookingPaid(row) && !getReceiptUrl(row)) {
      receiptsToSend.push({
        type: "main",
        paymentDate: toDateInputValue(
          row?.payments?.paidAt ||
            row?.paidAt ||
            row?.payments?.invoicePaidAt ||
            row?.payments?.balancePaymentReceivedAt,
        ),
      });
    }

    if (extrasPaid && !getExtrasReceiptUrl(row)) {
      receiptsToSend.push({
        type: "extras",
        paymentDate: toDateInputValue(
          row?.payments?.extrasPaidAt || row?.extrasPaidAt,
        ),
      });
    }

    if (
      String(row?.depositInvoice?.status || "").toLowerCase() === "paid" &&
      !row?.depositInvoice?.receiptUrl &&
      !row?.depositInvoice?.receiptPdfUrl
    ) {
      receiptsToSend.push({
        type: "deposit",
        paymentDate: toDateInputValue(row?.depositInvoice?.paidAt),
      });
    }

    if (!receiptsToSend.length) {
      return { attempted: 0, sent: 0 };
    }

    let sent = 0;
    for (const receipt of receiptsToSend) {
      const result = await createReceiptForRow(row, receipt.type, {
        paymentDate: receipt.paymentDate,
        sendReceipt: true,
        openReceipt: false,
      });
      if (result?.success && result.emailSent !== false) sent += 1;
    }

    if (sent === receiptsToSend.length) {
      setSendReceiptWhenPaid((prev) => ({ ...prev, [rowId]: false }));
      window.alert(
        sent === 1
          ? `Receipt emailed to ${email}.`
          : `${sent} receipts emailed to ${email}.`,
      );
    }

    return { attempted: receiptsToSend.length, sent };
  };

  const handleSendReceiptPreferenceChange = async (row, checked) => {
    const rowId = String(row?._id || getDisplayBookingRef(row));
    setSendReceiptWhenPaid((prev) => ({ ...prev, [rowId]: checked }));

    // If payment was already marked as received, ticking the box should send
    // any missing paid receipt immediately. If it is not paid yet, keep the
    // preference set so the relevant mark-paid action can send it afterwards.
    if (checked) await sendAnyPaidReceiptsForRow(row);
  };

  const markExtrasPaidForRow = async (row) => {
    const rowId = String(row?._id || getDisplayBookingRef(row));
    const now = new Date().toISOString();
    const patch = {
      extrasPaid: true,
      extrasStatus: "paid",
      extrasPaidAt: now,
      payments: {
        ...(row.payments || {}),
        extrasPaymentReceived: true,
        extrasInvoicePaid: true,
        extrasPaidAt: now,
      },
    };
    const saved = await onInlineEdit(row._id, patch);
    if (!saved || !sendReceiptWhenPaid[rowId]) return;

    await sendAnyPaidReceiptsForRow({ ...row, ...patch });
  };

  const markDepositPaidForRow = async (row) => {
    const rowId = String(row?._id || getDisplayBookingRef(row));
    const patch = {
      depositInvoice: {
        ...(row.depositInvoice || {}),
        status: "paid",
        paidAt: new Date().toISOString(),
      },
    };
    const saved = await onInlineEdit(row._id, patch);
    if (!saved || !sendReceiptWhenPaid[rowId]) return;

    await sendAnyPaidReceiptsForRow({ ...row, ...patch });
  };

  const markInvoicePaidForRow = async (row) => {
    const rowId = String(row?._id || getDisplayBookingRef(row));
    const email = getPrimaryEmail(row);
    const shouldSendReceipt = Boolean(sendReceiptWhenPaid[rowId] && email);
    const confirmed = window.confirm(
      `Mark invoice as paid for ${getDisplayBookingRef(row)}?${
        shouldSendReceipt
          ? `\n\nA receipt will be generated and emailed to ${email}.`
          : ""
      }`,
    );

    if (!confirmed) return;

    const now = new Date().toISOString();
    const grossValue = Number(getDisplayGross(row) || 0) || 0;
    const depositAmount = Number(getDisplayDeposit(row) || 0) || 0;

    const patch = {
      balancePaid: true,
      balanceStatus: "paid",
      balanceAmountPence: 0,
      payments: {
        ...(row.payments || {}),
        balancePaymentReceived: true,
        balancePaymentReceivedAt: now,
        invoicePaid: true,
        invoicePaidAt: now,
        invoicePaidManually: true,
      },
      totals: {
        ...(row.totals || {}),
        fullAmount: grossValue,
        depositAmount,
        chargedAmount: grossValue,
        balanceDue: 0,
      },
    };

    try {
      const res = await fetch(`${API_BASE}/board/bookings/${row._id}`, {
        method: "PATCH",
        headers: buildHeaders(),
        credentials: "include",
        body: JSON.stringify(patch),
      });

      const json = await res.json();

      if (!res.ok || !json?.success) {
        window.alert(json?.message || "Could not mark invoice as paid.");
        return;
      }

      const updatedRow = json.row || { ...row, ...patch };
      setRows((prev) =>
        prev.map((r) => (r._id === row._id ? updatedRow : r)),
      );
      setSendReceiptWhenPaid((prev) => ({ ...prev, [rowId]: false }));

      if (shouldSendReceipt) {
        const receiptResult = await createReceiptForRow(updatedRow, "main", {
          paymentDate: toDateInputValue(now),
          sendReceipt: true,
          openReceipt: false,
        });

        if (receiptResult?.success && receiptResult.emailSent !== false) {
          window.alert(
            `Invoice marked as paid and a receipt was emailed to ${email}. You can now sync to finance.`,
          );
        }
        return;
      }

      window.alert("Invoice marked as paid. You can now sync to finance.");
    } catch (error) {
      console.error("mark invoice paid failed", error);
      window.alert(error?.message || "Could not mark invoice as paid.");
    }
  };

  const createCardPaymentInvoiceForRow = async (row) => {
    const rowKey = String(row?._id || getBookingBoardItemId(row) || "");
    const includeExtras =
      includeExtrasInMainInvoice[rowKey] ??
      row?.mainInvoiceIncludesExtras === true;
    const confirmed = window.confirm(
      `Create a CARD PAYMENT invoice${
        includeExtras ? " including the selected extras" : ""
      }?\n\nMake sure you have updated the commission to include the card processing fee first.`,
    );

    if (!confirmed) return;

    try {
      const bookingBoardItemId = getBookingBoardItemId(row);
      if (!bookingBoardItemId) {
        window.alert("This booking is not linked to a Booking Board row yet.");
        return;
      }
      const res = await fetch(`${API_BASE}/invoices/create-board-invoice`, {
        method: "POST",
        headers: buildHeaders(),
        credentials: "include",
        body: JSON.stringify({
          bookingId: bookingBoardItemId,
          invoiceType: "main",
          includePaymentLink: true,
          includeExtras,
        }),
      });

      const json = await res.json();

      if (!json?.success) {
        window.alert(json?.message || "Could not create card payment invoice.");
        return;
      }

      const cardPaymentUrl =
        json.cardPaymentUrl ||
        json.paymentUrl ||
        json.row?.payments?.balanceInvoiceUrl ||
        "";

      const apiRoot = String(API_BASE || "").replace(/\/api\/?$/, "");
      const previewUrl = json.previewUrl
        ? `${apiRoot}${json.previewUrl}`
        : bookingBoardItemId
          ? `${API_BASE}/invoices/board-invoice/${bookingBoardItemId}`
          : "";

      if (cardPaymentUrl) {
        try {
          await navigator.clipboard.writeText(cardPaymentUrl);

          window.alert(
            "Card payment invoice generated.\n\nThe payment link has been copied to your clipboard.",
          );
        } catch {
          window.prompt(
            "Card payment invoice generated. Copy this payment link:",
            cardPaymentUrl,
          );
        }
      } else if (previewUrl) {
        window.alert(
          "Card payment invoice generated, but no Stripe payment link was returned.",
        );
      } else {
        window.alert(
          "Card payment invoice generated, but no Stripe payment link or invoice preview URL was returned.",
        );
      }
      await fetchRows();
    } catch (error) {
      console.error("create card payment invoice failed", error);
      window.alert(error.message || "Card payment invoice failed.");
    }
  };

  const postManualRow = async () => {
    try {
      if (!newRow.actId) {
        window.alert("Please choose the linked TSC act from the act search.");
        return;
      }
      if (!newRow.lineupId) {
        window.alert("Please choose the booked lineup for this act.");
        return;
      }

      if (newRow.lineupId === BESPOKE_LINEUP_ID && !buildBespokeLineupPatch(newRow.lineupSlots || []).bandSize) {
        window.alert("Add or restore at least one musician for the bespoke lineup.");
        return;
      }

      // --- accounting split for manual rows ---
      const grossValue = Number(newRow.grossValue || 0) || 0;
      const vatRateRaw = Number(newRow.vatRate);
      const vatRate = Number.isFinite(vatRateRaw) ? vatRateRaw : 0;
      const commissionGross = clamp0(newRow.commissionGross);
      const passThroughGross = clamp0(grossValue - commissionGross);

      const hasSplit = commissionGross > 0 || passThroughGross > 0;

      const { vat: commissionVat, net: commissionNet } =
        calcVatFromVatInclusiveGross(commissionGross, vatRate);

      const payload = {
        ...newRow,
        clientEmails: newRow.clientEmail ? [{ email: newRow.clientEmail }] : [],
        grossValue,

        // ✅ this is the important bit for your table + modal
        accounting: hasSplit
          ? {
              paymentStage: "",
              vatRate,
              commissionGross: Number(commissionGross.toFixed(2)),
              commissionVat: Number(commissionVat.toFixed(2)),
              commissionNet: Number(commissionNet.toFixed(2)),
              passThroughGross: Number(passThroughGross.toFixed(2)),
              currency: newRow.currency || "GBP",
            }
          : undefined,

        bookingDetails: newRow.bookingDetails || {},
        allocation: { status: "in_progress" },
        review: { requestedCount: 0, received: false },
        source: "manual",
        siteAutomationsEnabled: newRow.siteAutomationsEnabled !== false,
        invoiceDueDateISO: newRow.invoiceDueDateISO || "",
        songSuggestionsDueDateISO: newRow.songSuggestionsDueDateISO || "",
        enquiryDateISO: newRow.enquiryDateISO || "", // optional
        bookingDateISO: newRow.bookingDateISO || "", // optional
        arrivalTime: newRow.arrivalTime || "",
        finishTime: newRow.finishTime || "",
        paymentLink: String(newRow.paymentLink || "").trim(),
        invoiceUrl: String(newRow.invoiceUrl || "").trim(),
      };

      const res = await fetch(`${API_BASE}/board/bookings`, {
        method: "POST",
        headers: buildHeaders(),
        credentials: "include",
        body: JSON.stringify(payload),
      });

      const raw = await res.text();
      let json = null;
      try {
        json = JSON.parse(raw);
      } catch {}

      if (!res.ok || !json?.success) {
        throw new Error(
          json?.message || raw || `The booking could not be saved (${res.status}).`,
        );
      }

      if (json.success) {
        setRows((currentRows) => {
          const savedId = String(json.row?._id || "");
          const savedRef = String(json.row?.bookingRef || "")
            .trim()
            .toLowerCase();
          const existingIndex = currentRows.findIndex(
            (row) =>
              (savedId && String(row?._id || "") === savedId) ||
              (savedRef &&
                String(row?.bookingRef || "").trim().toLowerCase() ===
                  savedRef),
          );

          if (existingIndex === -1) return [...currentRows, json.row];

          return currentRows.map((row, index) =>
            index === existingIndex ? json.row : row,
          );
        });
        setAdding(false);
        setContractImportWillOverwrite(false);
        if (json.operation === "updated") {
          window.alert(
            `Booking ${json.row?.bookingRef || ""} was updated from the re-uploaded contract.`,
          );
        }
        setNewRow({
          bookerName: "",
          clientFirstNames: "",
          bookingRef: "",
          eventDateISO: "",
          invoiceDueDateISO: "",
          songSuggestionsDueDateISO: "",
          eventType: "",
          agent: "Direct",
          siteAutomationsEnabled: true,
          clientEmail: "",
          clientAddress: "",
          actName: "",
          actTscName: "",
          actId: "",
          lineupId: "",
          bandSize: "",
          lineupComposition: [],
          lineupSlots: [],
          lineupMode: "standard",
          address: "",
          county: "",
          grossValue: "",
          // 👇 reset the split fields too
          commissionGross: "",
          passThroughGross: "",
          vatRate: 0.2,
          lineupSelected: "",
          arrivalTime: "",
          finishTime: "",
          enquiryDateISO: "",
          bookingDateISO: "",
          paymentLink: "",
          invoiceUrl: "",
          currency: "GBP",
        });
        setSelectedManualAct(null);
        setManualActSearch("");
        setManualActResults([]);
      }
    } catch (e) {
      console.error("manual add failed", e);
      window.alert(
        e?.message || "The booking could not be saved. Please try again.",
      );
    }
  };

  const previewContractImport = async (formData) => {
    setImportingContract(true);
    try {
      const res = await fetch(`${API_BASE}/board/bookings/import-contract/preview`, {
        method: "POST",
        headers: buildAuthHeaders(),
        credentials: "include",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.message || "Could not read this contract.");
      }

      setNewRow((current) => {
        const merged = { ...current, ...json.draft };
        return {
          ...merged,
          passThroughGross: calculatedPassThroughInput(
            merged.grossValue,
            merged.commissionGross,
          ),
        };
      });
      setSelectedManualAct(null);
      setManualActSearch(
        String(json.draft?.actTscName || json.draft?.actName || ""),
      );
      const importedRef = String(json.draft?.bookingRef || "")
        .trim()
        .toLowerCase();
      const willOverwrite = rows.some(
        (row) =>
          String(row?.bookingRef || "").trim().toLowerCase() === importedRef,
      );
      setContractImportWillOverwrite(willOverwrite);
      setAdding(true);
      const missing = json.draft?.importMetadata?.incompleteFields || [];
      window.alert(
        willOverwrite
          ? `Booking PDFs imported for review. Saving will update the existing ${json.draft.bookingRef} booking rather than create a duplicate.${missing.length ? ` Still to add later: ${missing.join(", ")}.` : ""}`
          : missing.length
            ? `Booking PDFs imported for review. Still to add later: ${missing.join(", ")}.`
            : "Booking PDFs imported. Please review the details, then save the booking.",
      );
    } catch (error) {
      window.alert(error?.message || "Could not import this contract.");
    } finally {
      setImportingContract(false);
    }
  };

  return (
    <div className="min-w-0 bg-[#f6f7fb] p-3 sm:p-4">
      {/* Search + Sort */}
      <div className="flex gap-2 items-center mb-4 flex-wrap sticky top-0 z-20 rounded-xl border border-gray-200 bg-white/95 p-3 shadow-sm backdrop-blur">
        <input
          className="border rounded px-3 py-2 w-full max-w-xl"
          placeholder="Search name, ref, act, county…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              fetchRows({ page: 1, q });
            }
          }}
        />
        <button
          className="px-4 py-2 rounded bg-black text-white"
          onClick={() => {
            fetchRows({ page: 1, q });
          }}
        >
          Search
        </button>

        <div className="flex items-center gap-2 ml-auto">
          <span className="text-sm text-gray-600">Sort by</span>
          <select
            className="border rounded px-2 py-1"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
          >
            <option value="eventDateISO">Event date</option>
            <option value="clientFirstNames">Client name</option>
            <option value="createdAt">Booking date</option>
          </select>
          <select
            className="border rounded px-2 py-1"
            value={sortDir}
            onChange={(e) => setSortDir(e.target.value)}
          >
            <option value="asc">Asc</option>
            <option value="desc">Desc</option>
          </select>
          <label className="flex items-center gap-2 text-sm text-gray-600 ml-2">
            <input
              type="checkbox"
              checked={hideInternalTests}
              onChange={(e) => setHideInternalTests(e.target.checked)}
            />
            Hide internal tests
          </label>
          <button
            className="px-4 py-2 rounded border hover:bg-gray-100"
            onClick={() => setAdding((prev) => !prev)}
          >
            {adding ? "Close manual entry" : "+ Add manual entry"}
          </button>
        </div>
      </div>

      <BookingPdfImport importing={importingContract} onPreview={previewContractImport} />

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-5">
        <div className="rounded-lg border bg-white p-3">
          <div className="text-xs text-gray-500">Enquiries</div>
          <div className="text-xl font-semibold text-sky-700">
            {enquiryRows.length}
          </div>
        </div>
        <div className="rounded-lg border bg-white p-3">
          <div className="text-xs text-gray-500">Upcoming</div>
          <div className="text-xl font-semibold text-emerald-700">
            {upcomingRows.length}
          </div>
        </div>
        <div className="rounded-lg border bg-white p-3">
          <div className="text-xs text-gray-500">Missing Dates</div>
          <div className="text-xl font-semibold text-red-700">
            {missingDateRows.length}
          </div>
        </div>
        <div className="rounded-lg border bg-white p-3">
          <div className="text-xs text-gray-500">Past Clients</div>
          <div className="text-xl font-semibold text-orange-700">
            {pastRows.length}
          </div>
        </div>
        <div className="rounded-lg border bg-white p-3">
          <div className="text-xs text-gray-500">Total Records</div>
          <div className="text-xl font-semibold text-gray-900">
            {visibleRows.length}
          </div>
        </div>
      </div>

      <div className="space-y-4 mt-4">
        {boardSections.map((section) => (
          <section
            key={section.key}
            className={`border rounded-xl bg-white shadow-sm border-l-4 ${section.accentClass}`}
          >
            <div className="border-b bg-gray-50">
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-sky-400"
                onClick={() => toggleSection(section.key)}
                aria-expanded={!collapsedSections[section.key]}
                aria-controls={`booking-board-section-${section.key}`}
              >
                <div>
                  <h2 className={`text-xl font-semibold ${section.titleClass}`}>
                    <span className="inline-block w-5">
                      {collapsedSections[section.key] ? "▸" : "▾"}
                    </span>
                    {section.title} ({section.count})
                  </h2>
                {!collapsedSections[section.key] && (
                  <>
                    {section.key === "past-clients" && (
                      <p className="text-xs text-gray-500 mt-1">
                        Events before {todayISODate()}
                      </p>
                    )}
                  </>
                )}
                </div>
                <span className="shrink-0 text-xs font-medium text-gray-500">
                  {collapsedSections[section.key] ? "Expand" : "Collapse"}
                </span>
              </button>
            </div>

            <div
              id={`booking-board-section-${section.key}`}
              className={
                collapsedSections[section.key]
                  ? "hidden"
                  : "max-h-[78vh] min-h-[24rem] overflow-auto"
              }
            >
              {!collapsedSections[section.key] && section.rows.length > 0 ? (
                <div
                  className="sticky top-0 z-30 grid bg-slate-50 text-left text-[11px] uppercase tracking-wide text-gray-700"
                  style={{
                    gridTemplateColumns: BOOKING_BOARD_GRID_TEMPLATE,
                    minWidth: BOOKING_BOARD_WIDTH,
                    width: BOOKING_BOARD_WIDTH,
                  }}
                >
                  {BOOKING_BOARD_COLUMNS.map((label, index) => (
                    <div
                      key={label}
                      className={
                        index === 0
                          ? "sticky left-0 top-0 z-[70] bg-slate-50 px-3 py-2 border-b-2 border-r-2 border-slate-200 shadow-[4px_0_8px_-6px_rgba(15,23,42,0.45)]"
                          : "px-3 py-2 border-b-2 border-slate-200 whitespace-nowrap"
                      }
                    >
                      {label}
                    </div>
                  ))}
                </div>
              ) : null}
              <table
                className="table-fixed text-xs"
                style={{
                  minWidth: BOOKING_BOARD_WIDTH,
                  width: BOOKING_BOARD_WIDTH,
                }}
              >
                <colgroup>
                  <col style={{ width: 180 }} /> {/* Client */}
                  <col style={{ width: 145 }} /> {/* Ref */}
                  <col style={{ width: 115 }} /> {/* Event Date */}
                  <col style={{ width: 170 }} /> {/* Act */}
                  <col style={{ width: 100 }} /> {/* Gross */}
                  <col style={{ width: 140 }} /> {/* Times */}
                  <col style={{ width: 170 }} /> {/* Actions */}
                </colgroup>

                <thead className="hidden">
                  <tr>
                    <th className="sticky left-0 z-30 bg-gray-50 px-3 py-2 border-b shadow-[2px_0_0_0_rgba(229,231,235,1)]">
                      Client
                    </th>
                    <th className="px-3 py-2 border-b">Ref</th>
                    <th className="px-3 py-2 border-b">Event Date</th>
                    <th className="px-3 py-2 border-b">Act</th>
                    <th className="px-3 py-2 border-b">Gross</th>
                    <th className="px-3 py-2 border-b">Times</th>
                    <th className="px-3 py-2 border-b">Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {section.rows.map((r) => {
                    const rowId = String(r._id || getDisplayBookingRef(r));
                    const isExpanded = true;
                    const summary = getCompactRowSummary(r);
                    const clientFirstNames = getClientFirstNames(r);
                    const bookingRef = getDisplayBookingRef(r);
                    const eventDate = getDisplayEventDate(r);
                    const gross = getDisplayGross(r);
                    const balancePaid = isBookingPaid(r);
                    const depositFromBackend = getDisplayDeposit(r);
                    const deposit =
                      depositFromBackend != null
                        ? depositFromBackend
                        : agentTakesDeposit(r)
                          ? calcDeposit(gross)
                          : 0;
                    const balance = gross
                      ? Math.max(0, Math.round(gross - (deposit || 0)))
                      : null;
                    const split = getAccountingSplit(r, gross, deposit);

                    const commission = split?.commissionGross || 0;
                    const vat = split?.commissionVat || 0;
                    const hold = split?.passThroughGross || 0;
                    const fallbackEventSheetUrl = `${PUBLIC_SITE_BASE}/event-sheet/${encodeURIComponent(bookingRef || "")}`;
                    const contractUrl =
                      r?.contractUrl ||
                      r?.pdfUrl ||
                      (r?.contract && (r.contract.url || r.contract.href)) ||
                      "";
                    const normalizedContractUrl = normalizeUrl(contractUrl);
                    const paymentUrl = getPaymentUrl(r);

                    const invoiceUrl = getInvoiceUrl(r);
                    const receiptUrl = getReceiptUrl(r);
                    const extrasInvoiceUrl = getExtrasInvoiceUrl(r);

                    const extrasReceiptUrl = getExtrasReceiptUrl(r);
                    const extrasPaid = Boolean(
                      r?.extrasPaid ||
                      r?.extrasStatus === "paid" ||
                      r?.payments?.extrasPaymentReceived ||
                      r?.payments?.extrasInvoicePaid,
                    );
                    const actName = getDisplayActName(r);
                    const actTsc = getDisplayActTscName(r);
                    const address = getDisplayAddress(r);
                    const county = getDisplayCounty(r);
                    const arrivalTime = getDisplayArrivalTime(r);
                    const startTime = getDisplayStartTime(r);
                    const finishTime = getDisplayFinishTime(r);
                    const clientEmails = getDisplayClientEmails(r);
                    const performanceTimes =
                      r?.performanceTimes ||
                      r?.actsSummary?.[0]?.performance ||
                      {};
                    const bandPaid = Boolean(
                      r?.payments?.bandPaymentsSent ?? r?.bandPaymentsSent,
                    );

                    return (
                      <React.Fragment key={rowId}>
                        <tr className="hidden">
                          <td className="sticky left-0 z-20 bg-inherit px-3 py-2 shadow-[1px_0_0_0_rgba(229,231,235,1)]">
                            <div className="font-medium text-gray-900">
                              {clientFirstNames}
                            </div>
                            <div className="text-[11px] text-gray-500">
                              {getPrimaryEmail(r) || "No email"}
                            </div>
                          </td>
                          <td className="px-3 py-2">{summary.bookingRef}</td>
                          <td className="px-3 py-2">
                            {fmtShort(summary.eventDate)}
                          </td>
                          <td className="px-3 py-2">
                            {summary.actName || "—"}
                          </td>
                          <td className="px-3 py-2">
                            {summary.gross ? fmtBookingMoney(r, summary.gross) : "—"}
                          </td>
                          <td className="px-3 py-2">
                            <div className="text-[11px] text-gray-600">
                              {summary.arrivalTime
                                ? `Arrive ${summary.arrivalTime}`
                                : "Arrival —"}
                            </div>
                            <div className="text-[11px] text-gray-600">
                              {summary.finishTime
                                ? `Finish ${summary.finishTime}`
                                : "Finish —"}
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex gap-2">
                              <button
                                type="button"
                                className="px-3 py-1.5 border rounded hover:bg-gray-100"
                                onClick={() => toggleExpandedRow(rowId)}
                              >
                                {isExpanded ? "Hide" : "Edit details"}
                              </button>
                              <button
                                type="button"
                                className="px-3 py-1.5 border rounded hover:bg-gray-100"
                                onClick={() => openEditModal(r)}
                              >
                                Update
                              </button>
                            </div>
                          </td>
                        </tr>

                        {isExpanded ? (
                          <tr className="bg-white align-top border-b-2 border-slate-200">
                            <td colSpan={7} className="p-0">
                              <div className="overflow-visible">
                                <table
                                  className="table-fixed border-separate border-spacing-0 text-xs"
                                  style={{
                                    minWidth: BOOKING_BOARD_WIDTH,
                                    width: BOOKING_BOARD_WIDTH,
                                  }}
                                >
                                  <colgroup>
                                    {BOOKING_BOARD_COLUMN_WIDTHS.map(
                                      (width, index) => (
                                        <col
                                          key={`${BOOKING_BOARD_COLUMNS[index]}-${width}`}
                                          style={{ width }}
                                        />
                                      ),
                                    )}
                                  </colgroup>
                                  <thead className="hidden">
                                    <tr>
                                      {BOOKING_BOARD_COLUMNS.map((label, index) => (
                                        <th
                                          key={label}
                                          scope="col"
                                          className={
                                            index === 0
                                              ? "sticky left-0 z-30 w-[180px] min-w-[180px] max-w-[180px] bg-slate-50 px-3 py-2 border-b-2 border-r-2 border-slate-200 shadow-[4px_0_8px_-6px_rgba(15,23,42,0.45)]"
                                              : "px-3 py-2 border-b-2 border-slate-200 whitespace-nowrap"
                                          }
                                        >
                                          {label}
                                        </th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    <tr className="align-top">
                                      <td className="sticky left-0 z-40 w-[180px] min-w-[180px] max-w-[180px] bg-white px-3 py-2 border-r-2 border-slate-200 shadow-[6px_0_10px_-7px_rgba(15,23,42,0.65)]">
                                        <InlineInput
                                          value={clientFirstNames}
                                          placeholder="Client name"
                                          onCommit={(val) =>
                                            onInlineEdit(r._id, {
                                              clientFirstNames: val,
                                              clientName: val,
                                              bookerName: val,
                                            })
                                          }
                                        />
                                      </td>
                                      <td className="px-3 py-2">
                                        <ReadOnlyInput value={bookingRef} />
                                      </td>
                                      {/* Event Sheet */}
                                      <td className="px-2 py-2 whitespace-normal align-top">
                                        {r.eventSheetLink ? (
                                          <div className="flex flex-col items-start gap-1">
                                            <a
                                              className="text-blue-600 underline"
                                              href={brandedEventSheetUrl(r.eventSheetLink)}
                                              target="_blank"
                                              rel="noreferrer"
                                            >
                                              Open event sheet
                                            </a>
                                            <button
                                              type="button"
                                              className="text-xs text-blue-600 underline"
                                              onClick={async () => {
                                                const shareUrl = brandedEventSheetUrl(r.eventSheetLink);
                                                await navigator.clipboard.writeText(shareUrl);
                                                window.alert("Branded event sheet link copied.");
                                              }}
                                            >
                                              Copy branded link
                                            </button>
                                          </div>
                                        ) : (
                                          <button
                                            className="px-2 py-1 border rounded hover:bg-gray-100"
                                            onClick={() => {
                                              if (!PUBLIC_SITE_BASE) {
                                                window.alert(
                                                  "Event sheet fallback URL is not configured yet. Please set VITE_PUBLIC_SITE_URL to the live public site URL.",
                                                );
                                                return;
                                              }
                                              window.open(
                                                fallbackEventSheetUrl,
                                                "_blank",
                                                "noopener,noreferrer",
                                              );
                                            }}
                                          >
                                            Open event sheet
                                          </button>
                                        )}
                                        <BookingCancellationPolicyEditor row={r} onSave={onInlineEdit} />
                                      </td>
                                      <td className={cellClass}>
                                        <div className="flex items-center gap-2">
                                          <InlineInput
                                            value={r.draftSetlistLink || ""}
                                            placeholder="Paste draft setlist URL"
                                            onCommit={(val) => onInlineEdit(r._id, { draftSetlistLink: val })}
                                          />
                                          {r.draftSetlistLink ? (
                                            <a
                                              className="text-blue-600 underline"
                                              href={normalizeUrl(r.draftSetlistLink)}
                                              target="_blank"
                                              rel="noreferrer"
                                            >
                                              Open
                                            </a>
                                          ) : null}
                                        </div>
                                      </td>
                                      <td className={cellClass}>
                                        <div className="flex items-center gap-2">
                                          <InlineInput
                                            value={r.whatsappGroupLink || ""}
                                            placeholder="Paste WhatsApp group URL"
                                            onCommit={(val) => onInlineEdit(r._id, { whatsappGroupLink: val })}
                                          />
                                          {r.whatsappGroupLink ? (
                                            <a
                                              className="text-blue-600 underline"
                                              href={normalizeUrl(r.whatsappGroupLink)}
                                              target="_blank"
                                              rel="noreferrer"
                                            >
                                              Open
                                            </a>
                                          ) : null}
                                        </div>
                                      </td>
                                      {/* Contract */}
                                      <td className={cellClass}>
                                        {normalizedContractUrl ? (
                                          <a
                                            className="text-blue-600 underline"
                                            href={normalizedContractUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                          >
                                            Open
                                          </a>
                                        ) : (
                                          "—"
                                        )}
                                      </td>
                                      <td className={cellClass}>
                                        <InlineInput
                                          type="date"
                                          value={String(r.enquiryDateISO || r.createdAt || "").slice(0, 10)}
                                          onCommit={(val) => onInlineEdit(r._id, { enquiryDateISO: val })}
                                        />
                                      </td>
                                      <td className={cellClass}>
                                        <InlineInput
                                          type="date"
                                          value={String(r.bookingDateISO || r.createdAt || "").slice(0, 10)}
                                          onCommit={(val) => onInlineEdit(r._id, { bookingDateISO: val, invoiceDateISO: val })}
                                        />
                                      </td>
                                      <td className={cellClass}>
                                        <InlineInput
                                          type="date"
                                          value={String(
                                            getSortableEventDate(r) || "",
                                          ).slice(0, 10)}
                                          placeholder="Event date"
                                          onCommit={(val) =>
                                            onInlineEdit(r._id, {
                                              eventDateISO: val,
                                              eventDate: val,
                                              date: val,
                                            })
                                          }
                                        />
                                      </td>
                                      <td className={cellClass}>
                                        <InlineInput
                                          type="date"
                                          value={String(
                                            r.songSuggestionsDueDateISO || "",
                                          ).slice(0, 10)}
                                          placeholder="Song due date"
                                          onCommit={(val) =>
                                            onInlineEdit(r._id, {
                                              songSuggestionsDueDateISO: val,
                                            })
                                          }
                                        />
                                      </td>{" "}
                                      <td className={cellClass}>
                                        {gross ? (
                                          <div>
                                            <div>
                                              {" "}
                                              <InlineInput
                                                value={
                                                  gross ? fmtBookingMoney(r, gross) : ""
                                                }
                                                onCommit={(val) => {
                                                  const nextGross = parseMoneyInput(val);
                                                  onInlineEdit(r._id, {
                                                    grossValue: nextGross,
                                                    totals: { ...(r.totals || {}), fullAmount: nextGross },
                                                  });
                                                }}
                                              />
                                            </div>

                                            {(split?.commissionGross > 0 ||
                                              split?.passThroughGross > 0) && (
                                              <div className="text-[11px] text-gray-600 leading-4 mt-1">
                                                <span
                                                  title={`Source: ${split.source}`}
                                                >
                                                  Comm
                                                </span>
                                                : {fmtBookingMoney(r, split.commissionGross, 2)}
                                                {split?.commissionVat ? (
                                                  <>
                                                    {" "}
                                                    (VAT {fmtBookingMoney(r, split.commissionVat, 2)}
                                                    )
                                                  </>
                                                ) : null}
                                                {split?.passThroughGross ? (
                                                  <>
                                                    {" "}
                                                    • Held: {fmtBookingMoney(r, split.passThroughGross, 2)}
                                                  </>
                                                ) : null}
                                              </div>
                                            )}
                                          </div>
                                        ) : (
                                          "—"
                                        )}
                                      </td>
                                      <td className={cellClass}>
                                        {deposit != null ? (
                                          <div>
                                            <div>
                                              {" "}
                                              <InlineInput
                                                value={
                                                  deposit ? fmtBookingMoney(r, deposit) : ""
                                                }
                                                onCommit={(val) => {
                                                  const nextDeposit = parseMoneyInput(val);
                                                  onInlineEdit(r._id, {
                                                    depositAmount: nextDeposit,
                                                    totals: { ...(r.totals || {}), depositAmount: nextDeposit },
                                                    payments: {
                                                      ...(r.payments || {}),
                                                      depositAmount: nextDeposit,
                                                      depositChargedAmount: nextDeposit,
                                                    },
                                                  });
                                                }}
                                              />
                                            </div>

                                            {!split?.hasAccounting && (
                                              <div className="text-[11px] text-gray-500 leading-4 mt-1">
                                                {r?.source === "manual"
                                                  ? "Manual split"
                                                  : "Awaiting webhook split"}
                                              </div>
                                            )}
                                          </div>
                                        ) : (
                                          "—"
                                        )}
                                      </td>{" "}
                                      <td className={cellClass}>
                                        <InlineInput
                                          value={
                                            balance != null
                                              ? fmtBookingMoney(r, balance)
                                              : ""
                                          }
                                          onCommit={(val) => {
                                            const nextBalance = parseMoneyInput(val);
                                            onInlineEdit(r._id, {
                                              balanceAmountPence: Math.round(nextBalance * 100),
                                              totals: {
                                                ...(r.totals || {}),
                                                fullAmount: Number(gross || 0),
                                                chargedAmount: Math.max(0, Number(gross || 0) - nextBalance),
                                              },
                                            });
                                          }}
                                        />
                                      </td>
                                      <td className={cellClass}>
                                        {commission ? (
                                          <div className="leading-tight">
                                            <div>
                                              {" "}
                                              <InlineInput
                                                value={
                                                  commission
                                                    ? fmtBookingMoney(r, commission)
                                                    : ""
                                                }
                                                onCommit={(val) => {
                                                  const commissionGross = parseMoneyInput(val);
                                                  const vatSplit = calcVatFromVatInclusiveGross(
                                                    commissionGross,
                                                    split?.vatRate ?? 0.2,
                                                  );
                                                  onInlineEdit(r._id, {
                                                    netCommission: vatSplit.net,
                                                    accounting: {
                                                      ...(r.accounting || {}),
                                                      commissionGross,
                                                      commissionVat: vatSplit.vat,
                                                      commissionNet: vatSplit.net,
                                                    },
                                                  });
                                                }}
                                              />
                                            </div>
                                            {split?.hasAccounting ? (
                                              <div className="text-[11px] text-gray-500">
                                                from accounting
                                              </div>
                                            ) : (
                                              <div className="text-[11px] text-gray-500">
                                                estimated
                                              </div>
                                            )}
                                          </div>
                                        ) : (
                                          "—"
                                        )}
                                      </td>
                                      <td className={cellClass}>
                                        {vat ? fmtBookingMoney(r, vat) : "—"}
                                      </td>
                                      <td className={cellClass}>
                                        <InlineInput
                                          value={hold ? fmtBookingMoney(r, hold) : ""}
                                          onCommit={(val) =>
                                            onInlineEdit(r._id, {
                                              accounting: {
                                                ...(r.accounting || {}),
                                                passThroughGross: parseMoneyInput(val),
                                              },
                                            })
                                          }
                                        />
                                      </td>
                                      <td className={cellClass}>
                                        <AgentCell
                                          value={r.agent || "Direct"}
                                          onSave={(val) =>
                                            onInlineEdit(r._id, { agent: val })
                                          }
                                        />
                                      </td>
                                      <td className={cellClass}>
                                        <ContactTypeCell
                                          value={r.contactRole || "direct_client"}
                                          onSave={(val) =>
                                            onInlineEdit(r._id, {
                                              contactRole: val,
                                              clientEmails: (r.clientEmails || []).map((entry, index) =>
                                                index === 0 ? { ...entry, role: val } : entry,
                                              ),
                                            })
                                          }
                                        />
                                      </td>
                                      <td className={cellClass}>
                                        <SiteAutomationsToggle
                                          compact
                                          value={r.siteAutomationsEnabled}
                                          onChange={(enabled) =>
                                            onInlineEdit(r._id, {
                                              siteAutomationsEnabled: enabled,
                                            })
                                          }
                                        />
                                        <div
                                          className={`mt-1 max-w-[160px] whitespace-normal text-[10px] leading-4 ${
                                            r.siteAutomationsEnabled !== false
                                              ? "text-emerald-700"
                                              : "text-amber-700"
                                          }`}
                                        >
                                          {r.siteAutomationsEnabled !== false
                                            ? "Scheduled emails use this site"
                                            : "Emails remain in Monday.com"}
                                        </div>
                                      </td>
                                      <td className={cellClass}>
                                        <InlineInput
                                          value={clientEmails[0]?.email || ""}
                                          placeholder="Client email"
                                          onCommit={(val) =>
                                            onInlineEdit(r._id, {
                                              clientEmail: val,
                                              userEmail: val,
                                              clientEmails: val
                                                ? [{ email: val, role: r.contactRole || "direct_client" }]
                                                : [],
                                            })
                                          }
                                        />
                                      </td>
                                      <td className={cellClass}>
                                        <InlineInput
                                          value={r.clientAddress || ""}
                                          placeholder="Billing address"
                                          onCommit={(val) =>
                                            onInlineEdit(r._id, {
                                              clientAddress: val,
                                            })
                                          }
                                        />
                                      </td>
                                      <td className={cellClass}>
                                        <select
                                          className={inputClass}
                                          value={normalizeEventType(r.eventType)}
                                          onChange={(event) =>
                                            onInlineEdit(r._id, {
                                              eventType: event.target.value,
                                            })
                                          }
                                        >
                                          <option value="">Select event type</option>
                                          {EVENT_TYPE_OPTIONS.map((option) => (
                                            <option key={option} value={option}>
                                              {option}
                                            </option>
                                          ))}
                                        </select>
                                        {rowSaveState[r._id] && (
                                          <div
                                            className={`mt-1 text-[10px] ${
                                              rowSaveState[r._id] === "error"
                                                ? "text-red-600"
                                                : "text-gray-500"
                                            }`}
                                          >
                                            {rowSaveState[r._id] === "saving"
                                              ? "Saving…"
                                              : rowSaveState[r._id] === "saved"
                                                ? "Saved"
                                                : "Not saved"}
                                          </div>
                                        )}
                                      </td>
                                      <td className={cellClass}>
                                        <InlineInput
                                          value={actName || ""}
                                          placeholder="Act"
                                          onCommit={(val) =>
                                            onInlineEdit(r._id, {
                                              actName: val,
                                            })
                                          }
                                        />
                                      </td>
                                      <td className={cellClass}>
                                        <InlineInput
                                          value={actTsc || ""}
                                          placeholder="Act tscName"
                                          onCommit={(val) =>
                                            onInlineEdit(r._id, {
                                              actTscName: val,
                                            })
                                          }
                                        />
                                      </td>
                                      <td className={cellClass}>
                                        <InlineInput
                                          value={address || ""}
                                          placeholder="Venue address"
                                          onCommit={(val) =>
                                            onInlineEdit(r._id, {
                                              address: val,
                                            })
                                          }
                                        />
                                      </td>
                                      <td className={cellClass}>
                                        <InlineInput
                                          value={county || ""}
                                          placeholder="County"
                                          onCommit={(val) =>
                                            onInlineEdit(r._id, { county: val })
                                          }
                                        />
                                      </td>
                                      <td className={cellClass}>
                                        <InlineInput
                                          type="number"
                                          value={extractBandSize(r) || ""}
                                          placeholder="Band size"
                                          onCommit={(val) => onInlineEdit(r._id, { bandSize: Number(val || 0) || 0 })}
                                        />
                                      </td>
                                      <td className={cellClass}>
                                        <LineupCompositionEditor
                                          row={r}
                                          onCommit={(patch) =>
                                            onInlineEdit(r._id, patch)
                                          }
                                        />
                                      </td>
                                      <td className={cellClass}>
                                        <div className="flex flex-col gap-2 min-w-[150px]">
                                          <InlineInput
                                            type="time"
                                            value={arrivalTime || ""}
                                            placeholder="Arrival"
                                            onCommit={(val) =>
                                              onInlineEdit(r._id, {
                                                performanceTimes: {
                                                  ...performanceTimes,
                                                  arrivalTime: val,
                                                },
                                              })
                                            }
                                          />
                                          <InlineInput
                                            type="time"
                                            value={startTime || ""}
                                            placeholder="Start"
                                            onCommit={(val) =>
                                              onInlineEdit(r._id, {
                                                performanceTimes: {
                                                  ...performanceTimes,
                                                  startTime: val,
                                                },
                                              })
                                            }
                                          />
                                          <InlineInput
                                            type="time"
                                            value={finishTime || ""}
                                            placeholder="Finish"
                                            onCommit={(val) =>
                                              onInlineEdit(r._id, {
                                                performanceTimes: {
                                                  ...performanceTimes,
                                                  finishTime: val,
                                                },
                                              })
                                            }
                                          />
                                        </div>
                                      </td>
                                      <td className={cellClass}>
                                        <div className="text-xs leading-5">
                                          <input
                                            readOnly
                                            value={summariseBookingDetails(
                                              r.bookingDetails,
                                              r,
                                            )}
                                            className={`${inputClass} min-w-0 bg-gray-50 text-gray-600`}
                                          />
                                        </div>
                                      </td>
                                      <td className={cellClass}>
                                        <select
                                          className={inputClass}
                                          value={r.bookingDetails?.djServicesBooked ? "yes" : "no"}
                                          onChange={(event) =>
                                            onInlineEdit(r._id, {
                                              bookingDetails: {
                                                ...(r.bookingDetails || {}),
                                                djServicesBooked: event.target.value === "yes",
                                              },
                                            })
                                          }
                                        >
                                          <option value="no">No</option>
                                          <option value="yes">Yes</option>
                                        </select>
                                      </td>
                                      <td className={cellClass}>
                                        <RoleAllocationCell row={r} />
                                      </td>
                                      <td className={cellClass}>
                                        <div className="flex flex-col items-start gap-1">
                                          {(r.review?.nonGoogleReceivedAt || (r.review?.receivedAt && r.review?.source !== "google")) && (
                                            <Tag>⭐ Non-Google review received</Tag>
                                          )}
                                          {r.review?.googleReceivedAt && (
                                            <Tag>Google review received</Tag>
                                          )}
                                          {r.review?.doNotRequest && (
                                            <Tag>Review request blocked</Tag>
                                          )}
                                          {!r.review?.received && !r.review?.doNotRequest && (
                                          <button
                                            className="text-xs underline"
                                            onClick={() =>
                                              onInlineEdit(r._id, {
                                                review: {
                                                  ...(r.review || {}),
                                                  requestedCount:
                                                    (r.review?.requestedCount ||
                                                      0) + 1,
                                                  lastRequestedAt:
                                                    new Date().toISOString(),
                                                },
                                              })
                                            }
                                          >
                                            Send request
                                          </button>
                                        )}
                                          <select
                                            className="w-full rounded border border-gray-200 bg-white px-2 py-1 text-[11px]"
                                            value={r.review?.doNotRequest ? "blocked" : "allowed"}
                                            onChange={(event) => {
                                              const blocked = event.target.value === "blocked";
                                              const reason = blocked
                                                ? window.prompt(
                                                    "Optional note explaining why a review should not be requested:",
                                                    r.review?.doNotRequestReason || "",
                                                  ) ?? r.review?.doNotRequestReason ?? ""
                                                : "";
                                              onInlineEdit(r._id, {
                                                review: {
                                                  ...(r.review || {}),
                                                  doNotRequest: blocked,
                                                  doNotRequestReason: reason,
                                                },
                                              });
                                            }}
                                          >
                                            <option value="allowed">Review request allowed</option>
                                            <option value="blocked">Do not request review</option>
                                          </select>
                                          {r.review?.doNotRequestReason && (
                                            <span className="max-w-[150px] whitespace-normal text-[10px] text-amber-700">
                                              {r.review.doNotRequestReason}
                                            </span>
                                          )}
                                          <button
                                            className="text-xs font-medium text-blue-700 underline"
                                            onClick={() => openReviewEditor(r, "other")}
                                          >
                                            {r.review?.comment && r.review?.source !== "google"
                                              ? "Edit non-Google review"
                                              : "Add non-Google review"}
                                          </button>
                                          <label className="flex items-center gap-1 text-[11px] text-gray-700">
                                            <input
                                              type="checkbox"
                                              checked={Boolean(r.review?.googleReceivedAt)}
                                              onChange={() => openReviewEditor(r, "google")}
                                            />
                                            Google review received
                                          </label>
                                          {r.review?.googleReceivedAt && (
                                            <button
                                              type="button"
                                              className="text-xs font-medium text-blue-700 underline"
                                              onClick={() => openReviewEditor(r, "google")}
                                            >
                                              Edit Google review
                                            </button>
                                          )}
                                        </div>
                                      </td>
                                      <td className={cellClass}>
                                        {balancePaid ? (
                                          <span className="inline-block text-xs px-2 py-1 rounded-full bg-green-100 text-green-800 border border-green-200">
                                            Paid
                                          </span>
                                        ) : (
                                          <span className="inline-block text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-800 border border-gray-200">
                                            —
                                          </span>
                                        )}
                                      </td>
                                      <td className={cellClass}>
                                        {bandPaid ? (
                                          <span className="inline-block text-xs px-2 py-1 rounded-full bg-green-100 text-green-800 border border-green-200">
                                            Paid
                                          </span>
                                        ) : (
                                          <span className="inline-block text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-800 border border-gray-200">
                                            —
                                          </span>
                                        )}
                                      </td>
                                      <td className={cellClass}>
                                        <div className="flex flex-col gap-1">
                                          {paymentUrl ? (
                                            <a
                                              className="text-blue-600 underline"
                                              href={paymentUrl}
                                              target="_blank"
                                              rel="noreferrer"
                                            >
                                              Invoice
                                            </a>
                                          ) : (
                                            <button
                                              className="px-2 py-1 border rounded hover:bg-gray-100 text-xs"
                                              disabled={
                                                creatingPayLinkId ===
                                                String(r?._id || bookingRef)
                                              }
                                              onClick={() =>
                                                createPayLinkForRow(r)
                                              }
                                              title="Create a Stripe hosted invoice link"
                                            >
                                              {creatingPayLinkId ===
                                              String(r?._id || bookingRef)
                                                ? "Creating…"
                                                : "Create pay link"}
                                            </button>
                                          )}

                                          {extrasInvoiceUrl && (
                                            <a
                                              className="px-2 py-1 border rounded text-xs bg-white"
                                              href={extrasInvoiceUrl}
                                              target="_blank"
                                              rel="noreferrer"
                                            >
                                              View extras invoice
                                            </a>
                                          )}

                                          {receiptUrl ? (
                                            <a
                                              className="inline-flex items-center justify-center px-2 py-1 border rounded hover:bg-gray-100 text-xs text-purple-700 bg-white"
                                              href={receiptUrl}
                                              target="_blank"
                                              rel="noreferrer"
                                            >
                                              Receipt
                                            </a>
                                          ) : null}

                                          {extrasReceiptUrl && (
                                            <a
                                              className="px-2 py-1 border rounded text-xs bg-white"
                                              href={extrasReceiptUrl}
                                              target="_blank"
                                              rel="noreferrer"
                                            >
                                              View extras receipt
                                            </a>
                                          )}
                                        </div>
                                      </td>
                                      <td className={cellClass}>
                                        <div className="flex flex-col gap-1">
                                          <button
                                            className="px-2 py-1 border rounded hover:bg-gray-100 text-xs"
                                            onClick={() =>
                                              createInvoiceForRow(r, "main", {
                                                includeExtras:
                                                  includeExtrasInMainInvoice[
                                                    String(r?._id || bookingRef)
                                                  ] ??
                                                  r?.mainInvoiceIncludesExtras ===
                                                    true,
                                              })
                                            }
                                          >
                                            {invoiceUrl
                                              ? "Regenerate invoice"
                                              : "Create invoice"}
                                          </button>

                                          {getExtrasFromRow(r).length > 0 ? (
                                            <label className="flex items-start gap-2 rounded border bg-slate-50 px-2 py-1.5 text-[11px] leading-4 text-slate-700">
                                              <input
                                                type="checkbox"
                                                className="mt-0.5"
                                                checked={
                                                  includeExtrasInMainInvoice[
                                                    String(r?._id || bookingRef)
                                                  ] ??
                                                  r?.mainInvoiceIncludesExtras ===
                                                    true
                                                }
                                                onChange={(event) =>
                                                  setIncludeExtrasInMainInvoice(
                                                    (current) => ({
                                                      ...current,
                                                      [String(
                                                        r?._id || bookingRef,
                                                      )]: event.target.checked,
                                                    }),
                                                  )
                                                }
                                              />
                                              <span>
                                                Include extras on main invoice
                                              </span>
                                            </label>
                                          ) : null}

                                          <button
                                            type="button"
                                            className="px-2 py-1 border rounded text-xs bg-white"
                                            disabled={
                                              creatingPayLinkId === r._id
                                            }
                                            onClick={() =>
                                              createInvoiceForRow(r, "extras")
                                            }
                                          >
                                            Extras invoice
                                          </button>

                                          {r?.depositInvoice?.gross ? (
                                            <button
                                              type="button"
                                              className="px-2 py-1 border rounded text-xs bg-amber-50 text-amber-900 hover:bg-amber-100"
                                              onClick={() =>
                                                createInvoiceForRow(r, "deposit")
                                              }
                                            >
                                              {r?.depositInvoice?.invoiceUrl ||
                                              r?.depositInvoice?.invoicePdfUrl
                                                ? "Regenerate"
                                                : "Generate"} deposit invoice ({r?.depositInvoice?.currency || r?.accounting?.currency || "GBP"} {Number(r.depositInvoice.gross).toFixed(2)})
                                            </button>
                                          ) : null}

                                          <div className="flex flex-wrap gap-2">
                                            <button
                                              type="button"
                                              className="px-2 py-1 rounded border text-xs bg-white hover:bg-gray-50"
                                              onClick={() =>
                                                createCardPaymentInvoiceForRow(
                                                  r,
                                                )
                                              }
                                            >
                                              Create card payment invoice
                                            </button>

                                            {getPaymentUrl(r) ? (
                                              <button
                                                type="button"
                                                className="px-2 py-1 rounded border text-xs bg-white hover:bg-gray-50"
                                                onClick={async () => {
                                                  const paymentUrl =
                                                    getPaymentUrl(r);

                                                  try {
                                                    await navigator.clipboard.writeText(
                                                      paymentUrl,
                                                    );
                                                    window.alert(
                                                      "Payment link copied to clipboard.",
                                                    );
                                                  } catch {
                                                    window.prompt(
                                                      "Copy this payment link:",
                                                      paymentUrl,
                                                    );
                                                  }
                                                }}
                                              >
                                                Copy payment link
                                              </button>
                                            ) : null}
                                          </div>
                                          <div className="flex flex-col gap-1 rounded border border-green-100 bg-green-50/50 p-2">
                                            <button
                                              type="button"
                                              className="text-left text-xs underline text-green-700 disabled:opacity-50"
                                              disabled={balancePaid}
                                              onClick={() =>
                                                markInvoicePaidForRow(r)
                                              }
                                            >
                                              {balancePaid
                                                ? "Paid"
                                                : "Mark paid"}
                                            </button>
                                            <label
                                              className={`flex items-start gap-2 text-xs ${
                                                getPrimaryEmail(r)
                                                  ? "text-gray-700"
                                                  : "text-gray-400"
                                              }`}
                                              title={
                                                getPrimaryEmail(r)
                                                  ? `Email the receipt to ${getPrimaryEmail(r)}`
                                                  : "Add a client email before sending a receipt"
                                              }
                                            >
                                              <input
                                                type="checkbox"
                                                className="mt-0.5 h-3.5 w-3.5"
                                                checked={Boolean(
                                                  sendReceiptWhenPaid[rowId],
                                                )}
                                                disabled={!getPrimaryEmail(r) || savingReceipt || rowSaveState[rowId] === "saving"}
                                                onChange={(event) =>
                                                  handleSendReceiptPreferenceChange(
                                                    r,
                                                    event.target.checked,
                                                  )
                                                }
                                              />
                                              <span>
                                                Email receipt when payment is marked paid (balance, deposit or extras)
                                              </span>
                                            </label>
                                          </div>
                                          {receiptUrl ? (
                                            <a
                                              className="inline-flex items-center justify-center px-2 py-1 border rounded hover:bg-gray-100 text-xs text-purple-700 bg-white"
                                              href={receiptUrl}
                                              target="_blank"
                                              rel="noreferrer"
                                            >
                                              Receipt
                                            </a>
                                          ) : (
                                            <button
                                              type="button"
                                              className="text-xs underline text-purple-700 disabled:opacity-50"
                                              disabled={!balancePaid}
                                              onClick={() =>
                                                createReceiptForRow(r, "main")
                                              }
                                            >
                                              Generate receipt
                                            </button>
                                          )}
                                          {r?.depositInvoice?.gross ? (
                                            <div className="flex flex-col gap-1 rounded border border-amber-200 bg-amber-50 p-2 text-xs">
                                              <span>
                                                Deposit invoice: {r?.depositInvoice?.currency || r?.accounting?.currency || "GBP"} {Number(r.depositInvoice.gross).toFixed(2)}
                                              </span>
                                              {String(r?.depositInvoice?.status || "").toLowerCase() === "paid" ? (
                                                <button
                                                  type="button"
                                                  className="text-left underline text-purple-700"
                                                  onClick={() => createReceiptForRow(r, "deposit")}
                                                >
                                                  Generate deposit receipt
                                                </button>
                                              ) : (
                                                <button
                                                  type="button"
                                                  className="text-left underline text-green-700"
                                                  disabled={savingReceipt || rowSaveState[rowId] === "saving"}
                                                  onClick={() =>
                                                    markDepositPaidForRow(r)
                                                  }
                                                >
                                                  Mark deposit paid
                                                </button>
                                              )}
                                            </div>
                                          ) : null}
                                          {!extrasPaid && extrasInvoiceUrl ? (
                                            <button
                                              type="button"
                                              className="text-xs underline text-green-700"
                                              onClick={() => markExtrasPaidForRow(r)}
                                            >
                                              Mark extras paid
                                            </button>
                                          ) : null}
                                          {extrasReceiptUrl ? (
                                            <a
                                              className="inline-flex items-center justify-center px-2 py-1 border rounded hover:bg-gray-100 text-xs text-purple-700 bg-white"
                                              href={extrasReceiptUrl}
                                              target="_blank"
                                              rel="noreferrer"
                                            >
                                              Extras receipt
                                            </a>
                                          ) : (
                                            <button
                                              type="button"
                                              className="text-xs underline text-purple-700 disabled:opacity-50"
                                              disabled={!extrasPaid}
                                              onClick={() =>
                                                createReceiptForRow(r, "extras")
                                              }
                                            >
                                              Generate extras receipt
                                            </button>
                                          )}
                                        </div>
                                      </td>
                                      <td className={cellClass}>
                                        <div className="flex flex-col gap-2">
                                          <button
                                            className="px-3 py-1.5 border rounded hover:bg-gray-100"
                                            onClick={() => openEditModal(r)}
                                          >
                                            Update
                                          </button>

                                          <button
                                            type="button"
                                            className="px-3 py-1.5 rounded bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-50"
                                            disabled={introEmailLoading}
                                            onClick={() => openIntroEmailPreview(r)}
                                          >
                                            {r.introEmailSentAt
                                              ? "View sent intro email"
                                              : introEmailLoading
                                                ? "Preparing…"
                                                : "Preview & send intro email"}
                                          </button>

                                          <button
                                            className="px-3 py-1.5 border rounded hover:bg-gray-100 disabled:opacity-50"
                                            disabled={
                                              syncingFinanceId ===
                                              String(r?._id || "")
                                            }
                                            onClick={() =>
                                              syncBookingToFinance(r)
                                            }
                                          >
                                            {syncingFinanceId ===
                                            String(r?._id || "")
                                              ? "Syncing..."
                                              : "Sync finance"}
                                          </button>

                                          {isCancelledBookingRow(r) ? (
                                            <div className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                                              Cancelled
                                              {r?.cancellation?.cancelledAt
                                                ? ` ${new Date(r.cancellation.cancelledAt).toLocaleDateString("en-GB")}`
                                                : ""}
                                            </div>
                                          ) : (
                                            <button
                                              type="button"
                                              className="px-3 py-1.5 rounded border border-rose-300 bg-white text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                                              disabled={cancellingBookingId === String(r?._id || "")}
                                              onClick={() => cancelBooking(r)}
                                            >
                                              {cancellingBookingId === String(r?._id || "")
                                                ? "Cancelling…"
                                                : "Cancel booking"}
                                            </button>
                                          )}
                                        </div>
                                      </td>
                                    </tr>
                                  </tbody>
                                </table>
                              </div>
                            </td>
                          </tr>
                        ) : null}
                      </React.Fragment>
                    );
                  })}

                  {adding && (
                    <tr className="bg-yellow-50 sticky top-[49px] z-[5]">
                      <td
                        colSpan={999}
                        className="px-3 py-3 border-b border-yellow-200"
                      >
                        <div className="flex flex-col gap-3">
                          {newRow.importMetadata?.source === "encore_pdf" && (
                            <section className="order-first rounded-lg border border-blue-200 bg-white p-3" aria-labelledby="encore-review-heading">
                              <h3 id="encore-review-heading" className="font-semibold text-blue-950">Review Encore booking {newRow.bookingRef}</h3>
                              <p className="mt-1 text-xs text-gray-600">Combined {newRow.importMetadata.documents?.length || 0} PDFs. Check the details below, choose the linked act and lineup, then save.</p>
                              {newRow.importMetadata.warnings?.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900">{newRow.importMetadata.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
                              <div className="mt-3 flex flex-wrap gap-3">
                                <label className="flex flex-col text-xs text-gray-600">Performance plan<input className="rounded border px-2 py-1 text-gray-900" value={newRow.performancePlan || ""} onChange={event => setNewRow(current => ({ ...current, performancePlan: event.target.value }))} /></label>
                                <label className="flex flex-col text-xs text-gray-600">Event slot start<input type="time" className="rounded border px-2 py-1 text-gray-900" value={newRow.startTime || ""} onChange={event => setNewRow(current => ({ ...current, startTime: event.target.value }))} /></label>
                                <label className="flex flex-col text-xs text-gray-600">Client phone<input className="rounded border px-2 py-1 text-gray-900" value={newRow.clientPhone || ""} onChange={event => setNewRow(current => ({ ...current, clientPhone: event.target.value }))} /></label>
                              </div>
                              <label className="mt-3 flex flex-col gap-1 text-xs text-gray-600">Booking notes and conversation details<textarea rows={9} className="w-full rounded border p-2 text-sm text-gray-900" value={newRow.notes || ""} onChange={event => setNewRow(current => ({ ...current, notes: event.target.value }))} /></label>
                            </section>
                          )}
                          {/* Row 1: core id + dates */}
                          <div className="order-1 flex flex-wrap gap-2 items-end">
                            <label className="flex flex-col text-xs text-gray-600">
                              Booker full name
                              <input
                                className="border rounded px-2 py-1 w-56 text-gray-900"
                                value={newRow.bookerName}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    bookerName: e.target.value,
                                  }))
                                }
                              />
                            </label>

                            <label className="flex flex-col text-xs text-gray-600">
                              Client first names
                              <input
                                className="border rounded px-2 py-1 w-56 text-gray-900"
                                value={newRow.clientFirstNames}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    clientFirstNames: e.target.value,
                                  }))
                                }
                              />
                            </label>
                            <label className="flex flex-col text-xs text-gray-600">
                              Booking reference
                              <input
                                className="border rounded px-2 py-1 w-40 text-gray-900"
                                value={newRow.bookingRef}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    bookingRef: e.target.value,
                                  }))
                                }
                              />
                            </label>
                            <div className="flex flex-col">
                              <label className="text-xs text-gray-600">
                                Event date
                              </label>
                              <input
                                type="date"
                                className="border rounded px-2 py-1"
                                value={newRow.eventDateISO}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    eventDateISO: e.target.value,
                                  }))
                                }
                              />
                            </div>
                            <div className="flex flex-col">
                              <label className="text-xs text-gray-600">
                                Enquiry date
                              </label>
                              <input
                                type="date"
                                className="border rounded px-2 py-1"
                                value={newRow.enquiryDateISO}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    enquiryDateISO: e.target.value,
                                  }))
                                }
                              />
                            </div>
                            <div className="flex flex-col">
                              <label className="text-xs text-gray-600">
                                Booking date
                              </label>
                              <input
                                type="date"
                                className="border rounded px-2 py-1"
                                value={newRow.bookingDateISO}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    bookingDateISO: e.target.value,
                                  }))
                                }
                              />
                            </div>
                            <div className="flex flex-col">
                              <label className="text-xs text-gray-600">
                                Invoice due date
                              </label>
                              <input
                                type="date"
                                className="border rounded px-2 py-1 w-44"
                                value={newRow.invoiceDueDateISO}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    invoiceDueDateISO: e.target.value,
                                  }))
                                }
                              />
                            </div>
                            <div className="flex flex-col">
                              <label className="text-xs text-gray-600">
                                Song suggestions due
                              </label>
                              <input
                                type="date"
                                className="border rounded px-2 py-1 w-44"
                                value={newRow.songSuggestionsDueDateISO}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    songSuggestionsDueDateISO: e.target.value,
                                  }))
                                }
                              />
                            </div>
                          </div>

                          {/* Row 2: agent + contact + money */}
                          <div className="order-2 flex flex-wrap gap-2 items-end">
                            <label className="flex flex-col text-xs text-gray-600">
                              Booking source
                              <select
                                className="border rounded px-2 py-1 w-48 text-gray-900"
                                value={newRow.agent}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    agent: e.target.value,
                                  }))
                                }
                              >
                                {AGENTS.map((a) => (
                                  <option key={a} value={a}>
                                    {a}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <div className="flex flex-col gap-1">
                              <label className="text-xs text-gray-600">
                                Website automations
                              </label>
                              <SiteAutomationsToggle
                                value={newRow.siteAutomationsEnabled}
                                onChange={(enabled) =>
                                  setNewRow((current) => ({
                                    ...current,
                                    siteAutomationsEnabled: enabled,
                                  }))
                                }
                              />
                            </div>

                            <label className="flex flex-col text-xs text-gray-600">
                              Event type
                              <select
                                className="border rounded px-2 py-1 w-48 text-gray-900"
                                value={newRow.eventType}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    eventType: e.target.value,
                                  }))
                                }
                              >
                                <option value="">Choose event type</option>
                                {EVENT_TYPE_OPTIONS.map((option) => (
                                  <option key={option} value={option}>
                                    {option}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <label className="flex flex-col text-xs text-gray-600">
                              Client email
                              <input
                                className="border rounded px-2 py-1 w-56 text-gray-900"
                                value={newRow.clientEmail}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    clientEmail: e.target.value,
                                  }))
                                }
                              />
                            </label>

                            <label className="flex flex-col text-xs text-gray-600">
                              Client address
                              <input
                                className="border rounded px-2 py-1 w-[360px] text-gray-900"
                                value={newRow.clientAddress}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    clientAddress: e.target.value,
                                  }))
                                }
                              />
                            </label>

                            <label className="flex flex-col text-xs text-gray-600">
                              Gross booking value
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                className="border rounded px-2 py-1 w-32 text-gray-900"
                                value={newRow.grossValue}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    grossValue: e.target.value,
                                    passThroughGross:
                                      calculatedPassThroughInput(
                                        e.target.value,
                                        v.commissionGross,
                                      ),
                                  }))
                                }
                              />
                            </label>

                            <label className="flex flex-col text-xs text-gray-600">
                              Currency
                              <select
                                className="border rounded px-2 py-1 w-24 text-gray-900"
                                value={newRow.currency || "GBP"}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    currency: e.target.value,
                                  }))
                                }
                              >
                                <option value="GBP">GBP</option>
                                <option value="EUR">EUR</option>
                                <option value="USD">USD</option>
                              </select>
                            </label>

                            {/* NEW: Commission (VAT-inc) */}
                            <label className="flex flex-col text-xs text-gray-600">
                              Commission (VAT inclusive)
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                max={newRow.grossValue || undefined}
                                className="border rounded px-2 py-1 w-40 text-gray-900"
                                value={newRow.commissionGross ?? ""}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    commissionGross: e.target.value,
                                    passThroughGross:
                                      calculatedPassThroughInput(
                                        v.grossValue,
                                        e.target.value,
                                      ),
                                  }))
                                }
                              />
                            </label>

                            {/* NEW: Pass-through (band fee / held) */}
                            <label className="flex flex-col text-xs text-gray-600">
                              Pass-through / band fee
                              <input
                                type="number"
                                step="0.01"
                                className="border rounded px-2 py-1 w-40 bg-gray-100 text-gray-700"
                                value={newRow.passThroughGross ?? ""}
                                readOnly
                                aria-describedby="manual-pass-through-help"
                              />
                              <span
                                id="manual-pass-through-help"
                                className="mt-1 text-[10px] text-gray-500"
                              >
                                Gross value minus commission
                              </span>
                            </label>

                            {/* NEW: VAT rate */}
                            <div className="flex flex-col">
                              <label className="text-xs text-gray-600">
                                VAT rate
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                max="1"
                                className="border rounded px-2 py-1 w-24"
                                value={newRow.vatRate ?? 0.2}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    vatRate:
                                      e.target.value === ""
                                        ? ""
                                        : Number(e.target.value),
                                  }))
                                }
                              />
                            </div>
                          </div>

                          {/* Row 2b: payment + invoice links */}
                          <div className="order-3 flex flex-wrap gap-2 items-end">
                            <label className="flex flex-col text-xs text-gray-600">
                              Payment link / checkout URL (optional)
                              <input
                                className="border rounded px-2 py-1 w-[360px] text-gray-900"
                                value={newRow.paymentLink}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    paymentLink: e.target.value,
                                  }))
                                }
                              />
                            </label>
                            <label className="flex flex-col text-xs text-gray-600">
                              Invoice PDF URL (optional)
                              <input
                                className="border rounded px-2 py-1 w-[360px] text-gray-900"
                                value={newRow.invoiceUrl}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    invoiceUrl: e.target.value,
                                  }))
                                }
                              />
                            </label>
                          </div>

                          {/* Row 3: lineup + times */}
                          <div className="order-5 flex flex-wrap gap-4 items-end">
                            <div className="flex flex-col">
                              <label className="text-xs text-gray-600">
                                Booked lineup
                              </label>
                              <select
                                className="border rounded px-2 py-1 w-72 bg-white disabled:bg-gray-100"
                                aria-label="Booked lineup"
                                value={newRow.lineupId || ""}
                                disabled={!newRow.actId}
                                onChange={(event) => {
                                  const lineupId = event.target.value;
                                  if (lineupId === BESPOKE_LINEUP_ID) {
                                    setNewRow(current => ({ ...current, ...buildBespokeLineupPatch(lineupSlotsFromRow(current)) }));
                                    return;
                                  }
                                  const lineup = manualLineupOptions.find(
                                    (option) => option.id === lineupId,
                                  );
                                  setNewRow((current) => ({
                                    ...current,
                                    lineupId,
                                    lineupSelected: lineup?.label || "",
                                    bandSize: lineup?.bandSize || "",
                                    lineupComposition: lineup?.composition || [],
                                    lineupSlots: [],
                                    lineupMode: "standard",
                                  }));
                                }}
                              >
                                <option value="">
                                  {newRow.actId
                                    ? "Choose the booked lineup…"
                                    : "Choose an act first"}
                                </option>
                                <option value={BESPOKE_LINEUP_ID}>{newRow.lineupId === BESPOKE_LINEUP_ID ? newRow.lineupSelected : "Bespoke lineup"}</option>
                                {manualLineupOptions.map((option) => (
                                  <option key={option.id} value={option.id}>
                                    {option.label}
                                  </option>
                                ))}
                              </select>
                              {newRow.actId && (newRow.lineupId === BESPOKE_LINEUP_ID || newRow.lineupComposition?.length > 0) ? (
                                <div className="mt-2 flex w-80 flex-col gap-2">
                                  {newRow.lineupId === BESPOKE_LINEUP_ID && <label className="flex flex-col gap-1 text-xs text-gray-600">
                                    Start from a standard lineup (optional)
                                    <select className="rounded border bg-white px-2 py-1" value=""
                                      onChange={event => {
                                        const source = manualLineupOptions.find(option => option.id === event.target.value);
                                        if (source) setNewRow(current => ({ ...current, ...buildBespokeLineupPatch(normaliseLineupSlots(source.composition)) }));
                                      }}>
                                      <option value="">Choose a starting lineup…</option>
                                      {manualLineupOptions.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
                                    </select>
                                  </label>}
                                  <BookingLineupSlotsEditor slots={lineupSlotsFromRow(newRow)}
                                    label={newRow.lineupSelected}
                                    onChange={slots => setNewRow(current => ({ ...current, ...buildBespokeLineupPatch(slots) }))} />
                                </div>
                              ) : null}
                            </div>
                            <div className="flex flex-col">
                              <label className="text-xs text-gray-600">
                                Arrival time
                              </label>
                              <input
                                type="time"
                                className="border rounded px-2 py-1 w-36"
                                step="300"
                                value={newRow.arrivalTime}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    arrivalTime: e.target.value,
                                  }))
                                }
                              />
                            </div>
                            <div className="flex flex-col">
                              <label className="text-xs text-gray-600">
                                Finish time
                              </label>
                              <input
                                type="time"
                                className="border rounded px-2 py-1 w-36"
                                step="300"
                                value={newRow.finishTime}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    finishTime: e.target.value,
                                  }))
                                }
                              />
                            </div>
                          </div>

                          {/* Row 4: linked act */}
                          <div className="order-4 flex flex-wrap gap-3 items-start">
                            <div className="relative flex w-full max-w-md flex-col">
                              <label className="text-xs text-gray-600">
                                Linked TSC act
                              </label>
                              <input
                                className="border rounded px-2 py-1 w-full"
                                aria-label="Linked TSC act"
                                placeholder="Search and choose an act…"
                                value={manualActSearch}
                                onChange={(event) => {
                                  const value = event.target.value;
                                  setManualActSearch(value);
                                  const selectedName = String(
                                    selectedManualAct?.tscName
                                    || selectedManualAct?.name
                                    || "",
                                  );
                                  if (value.trim() !== selectedName) {
                                    setSelectedManualAct(null);
                                    setNewRow((current) => ({
                                      ...current,
                                      actId: "",
                                      actTscName: "",
                                      lineupId: "",
                                      lineupSelected: "",
                                      bandSize: "",
                                      lineupComposition: [],
                                      lineupSlots: [],
                                      lineupMode: "standard",
                                    }));
                                  }
                                }}
                              />
                              {manualActLoading ? (
                                <span className="mt-1 text-xs text-gray-500">
                                  Searching…
                                </span>
                              ) : null}
                              {!manualActLoading && manualActResults.length > 0 ? (
                                <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-60 overflow-auto rounded border bg-white shadow-lg">
                                  {manualActResults.map((act) => (
                                    <button
                                      key={act._id}
                                      type="button"
                                      className="block w-full border-b px-3 py-2 text-left last:border-b-0 hover:bg-gray-50"
                                      onClick={() => selectManualAct(act)}
                                    >
                                      <span className="block text-sm font-medium">
                                        {act.tscName || act.name || "Unnamed act"}
                                      </span>
                                      {act.name && act.name !== act.tscName ? (
                                        <span className="block text-xs text-gray-500">
                                          Profile name: {act.name}
                                        </span>
                                      ) : null}
                                    </button>
                                  ))}
                                </div>
                              ) : null}
                              {newRow.actId ? (
                                <span className="mt-1 text-xs text-emerald-700">
                                  Linked to {newRow.actTscName}
                                </span>
                              ) : null}
                            </div>

                            <div className="flex flex-col">
                              <label className="text-xs text-gray-600">
                                Contract / agent act name
                              </label>
                              <input
                                className="border rounded px-2 py-1 w-64"
                                placeholder="Optional external name"
                                value={newRow.actName}
                                onChange={(event) =>
                                  setNewRow((current) => ({
                                    ...current,
                                    actName: event.target.value,
                                  }))
                                }
                              />
                            </div>
                          </div>

                          {/* Row 5: address */}
                          <div className="order-6 flex flex-wrap gap-2 items-end">
                            <label className="flex flex-col text-xs text-gray-600">
                              Venue / event address
                              <input
                                className="border rounded px-2 py-1 w-[480px] text-gray-900"
                                value={newRow.address}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    address: e.target.value,
                                  }))
                                }
                              />
                            </label>
                            <label className="flex flex-col text-xs text-gray-600">
                              County
                              <input
                                className="border rounded px-2 py-1 w-44 text-gray-900"
                                value={newRow.county}
                                onChange={(e) =>
                                  setNewRow((v) => ({
                                    ...v,
                                    county: e.target.value,
                                  }))
                                }
                              />
                            </label>
                          </div>

                          {/* Actions */}
                          <div className="order-7 flex gap-2 mt-1">
                            <button
                              className="px-3 py-2 bg-black text-white rounded"
                              onClick={postManualRow}
                            >
                              {contractImportWillOverwrite
                                ? "Update existing booking"
                                : "Save"}
                            </button>
                            <button
                              className="px-3 py-2 border rounded"
                              onClick={() => setAdding(false)}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}

                  {section.rows.length === 0 && !adding && (
                    <tr>
                      <td
                        className="px-3 py-6 text-center text-gray-500"
                        colSpan={32}
                      >
                        {section.emptyText}
                        <div className="text-xs mt-2">
                          API: {API_BASE}/board/bookings • token:{" "}
                          {getAuthToken() ? "found" : "missing"}
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>

      {editingRow && editForm && (
        <BookingUpdateModal
          row={editingRow}
          value={editForm}
          onChange={setEditForm}
          onClose={() => {
            setEditingRow(null);
            setEditForm(null);
          }}
          onSave={saveBookingUpdate}
          saving={savingEdit}
        />
      )}
      {receiptOptions && (
        <ReceiptOptionsModal
          value={receiptOptions}
          onChange={setReceiptOptions}
          onCancel={() => setReceiptOptions(null)}
          saving={savingReceipt}
          onConfirm={() =>
            createReceiptForRow(
              receiptOptions.row,
              receiptOptions.receiptType,
              receiptOptions,
            )
          }
        />
      )}
      {reviewEditor && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b px-6 py-4">
              <div>
                <h2 className="text-xl font-semibold">
                  {reviewEditor.source === "google" ? "Record Google review" : "Record client review"}
                </h2>
                <p className="mt-1 text-sm text-gray-600">
                  This will appear on the booked act and each confirmed musician’s profile.
                </p>
              </div>
              <button
                type="button"
                className="rounded border px-3 py-1.5"
                onClick={() => setReviewEditor(null)}
                disabled={savingReview}
              >
                Close
              </button>
            </div>
            <div className="space-y-5 p-6">
              <div>
                <label className="mb-2 block text-sm font-medium">
                  Star rating {reviewEditor.source === "google" ? "" : "(optional)"}
                </label>
                <div className="flex gap-2" role="radiogroup" aria-label="Star rating">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      className={`text-3xl ${star <= Number(reviewEditor.rating) ? "text-amber-400" : "text-gray-300"}`}
                      onClick={() => setReviewEditor((current) => ({ ...current, rating: star }))}
                      aria-label={`${star} star${star === 1 ? "" : "s"}`}
                      aria-pressed={Number(reviewEditor.rating) === star}
                    >
                      ★
                    </button>
                  ))}
                  {reviewEditor.source !== "google" && reviewEditor.rating && (
                    <button
                      type="button"
                      className="ml-2 text-sm text-gray-600 underline"
                      onClick={() => setReviewEditor((current) => ({ ...current, rating: "" }))}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Client name</span>
                <input
                  className="w-full rounded-lg border px-3 py-2"
                  value={reviewEditor.clientFirstName}
                  onChange={(event) =>
                    setReviewEditor((current) => ({
                      ...current,
                      clientFirstName: event.target.value,
                    }))
                  }
                  placeholder="e.g. Billy & Alice"
                />
              </label>
              {reviewEditor.source !== "google" && (
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Review source</span>
                  <select
                    className="w-full rounded-lg border px-3 py-2"
                    value={reviewEditor.source}
                    onChange={(event) =>
                      setReviewEditor((current) => ({
                        ...current,
                        source: event.target.value,
                      }))
                    }
                  >
                    <option value="other">Email / other</option>
                    <option value="trustpilot">Trustpilot</option>
                    <option value="internal">Direct client feedback</option>
                  </select>
                </label>
              )}
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Review</span>
                <textarea
                  className="min-h-56 w-full rounded-lg border px-3 py-2"
                  value={reviewEditor.comment}
                  onChange={(event) =>
                    setReviewEditor((current) => ({
                      ...current,
                      comment: event.target.value,
                    }))
                  }
                  placeholder="Paste the client’s review here"
                />
              </label>
            </div>
            <div className="flex justify-end gap-3 border-t px-6 py-4">
              <button
                type="button"
                className="rounded border px-4 py-2"
                onClick={() => setReviewEditor(null)}
                disabled={savingReview}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rounded bg-green-700 px-5 py-2 font-medium text-white disabled:opacity-50"
                onClick={recordBookingReview}
                disabled={savingReview || !String(reviewEditor.comment || "").trim()}
              >
                {savingReview ? "Saving…" : "Save and link review"}
              </button>
            </div>
          </div>
        </div>
      )}
      {introEmailPreview && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4">
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b px-6 py-4">
              <div>
                <h2 className="text-xl font-semibold">Intro email preview</h2>
                <p className="mt-1 text-sm text-gray-600">
                  To: {introEmailPreview.to || "No client email recorded"}
                </p>
                <p className="text-sm text-gray-600">
                  Subject: {introEmailPreview.subject}
                </p>
              </div>
              <button
                type="button"
                className="rounded border px-3 py-1.5"
                onClick={() => setIntroEmailPreview(null)}
              >
                Close
              </button>
            </div>
            <div className="overflow-y-auto p-5">
              {introEmailPreview.missing?.length > 0 && (
                <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                  Complete these booking-board fields before sending: {introEmailPreview.missing.join(", ")}.
                </div>
              )}
              {introEmailPreview.sentAt && (
                <div className="mb-4 rounded-lg border border-green-300 bg-green-50 p-3 text-sm text-green-900">
                  Sent to {introEmailPreview.sentTo || introEmailPreview.to} on {new Date(introEmailPreview.sentAt).toLocaleString("en-GB")}.
                </div>
              )}
              <div className="mb-3 text-sm text-gray-600">
                {introEmailPreview.invoiceAttached
                  ? "The booking invoice PDF will be attached."
                  : "No invoice PDF is currently recorded, so no invoice will be attached."}
              </div>
              <iframe
                title="Intro email preview"
                className="h-[560px] w-full rounded-lg border bg-white"
                srcDoc={introEmailPreview.html}
              />
            </div>
            <div className="flex items-center justify-end gap-3 border-t px-6 py-4">
              <button
                type="button"
                className="rounded border px-4 py-2"
                onClick={() => setIntroEmailPreview(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rounded bg-green-700 px-5 py-2 font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
                disabled={
                  introEmailSending ||
                  introEmailPreview.sentAt ||
                  introEmailPreview.missing?.length > 0
                }
                onClick={sendIntroEmail}
              >
                {introEmailPreview.sentAt
                  ? "Already sent"
                  : introEmailSending
                    ? "Sending…"
                    : "Send intro email now"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
