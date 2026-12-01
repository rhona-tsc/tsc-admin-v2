import { cloudinaryImage } from "../utils/cloudinaryImage.js";
import React, { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { backendUrl } from "../App";

const blankVenue = { name: "", address: "", postcode: "", county: "", website: "", publicDescription: "", publicEmail: "", publicPhone: "", enquiryUrl: "", photoUrl: "", photoPublicId: "", photoAlt: "", photoSourceUrl: "", googleMapsUrl: "", what3wordsUrl: "", parking: "", generalDirections: "", supplierRequirements: "", generalNotes: "", partnershipStatus: "not_contacted", partnershipNotes: "", rooms: [] };
const blankRoom = { name: "", performanceArea: "", accessAndLoading: "", changingRoom: "", soundLimitations: "", soundLimiterDb: "", curfewAndCloseTime: "", paAndLighting: "", powerAndStage: "", capacity: "", notes: "" };
const Field = ({ label, value, onChange, multiline = false, placeholder = "", attention = false }) => (
  <label className="block text-sm font-semibold text-slate-700">
    {label}
    {multiline ? <textarea rows={3} className={`mt-1 w-full rounded-xl border px-3 py-2 font-normal ${attention ? "border-amber-500 bg-amber-50 ring-2 ring-amber-200" : "border-slate-300"}`} value={value || ""} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} /> : <input className={`mt-1 w-full rounded-xl border px-3 py-2 font-normal ${attention ? "border-amber-500 bg-amber-50 ring-2 ring-amber-200" : "border-slate-300"}`} value={value || ""} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />}
  </label>
);

export default function VenueBlackBook({ token }) {
  const [venues, setVenues] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [draft, setDraft] = useState(blankVenue);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedbackNote, setFeedbackNote] = useState("");
  const [feedbackAuthor, setFeedbackAuthor] = useState("");
  const [feedbackRoom, setFeedbackRoom] = useState("");
  const [importPreviews, setImportPreviews] = useState([]);
  const [importing, setImporting] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [claims, setClaims] = useState([]);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [claimWorking, setClaimWorking] = useState(false);
  const [postGigStatus, setPostGigStatus] = useState(null);
  const [postGigPreview, setPostGigPreview] = useState(null);
  const [invitationPreview, setInvitationPreview] = useState(null);
  const headers = useMemo(() => ({ Authorization: `Bearer ${token || localStorage.getItem("token") || ""}` }), [token]);

  const load = async () => {
    setLoading(true);
    try {
      const [{ data }, claimsResponse, postGigResponse] = await Promise.all([
        axios.get(`${backendUrl}/api/venues`, { headers }),
        axios.get(`${backendUrl}/api/venues/claims`, { headers }),
        axios.get(`${backendUrl}/api/venues/post-gig/status`, { headers }).catch(() => null),
      ]);
      setVenues(data.venues || []);
      setClaims(claimsResponse.data.claims || []);
      setPostGigStatus(postGigResponse?.data || null);
    }
    catch (error) { toast.error(error.response?.data?.message || "Could not load venues"); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const shown = venues.filter((v) => [v.name, v.address, v.postcode, ...(v.aliases || []), ...(v.visits || []).map((x) => x.actName)].join(" ").toLowerCase().includes(query.toLowerCase()));
  const choose = (venue) => { setSelectedId(venue._id); setDraft(JSON.parse(JSON.stringify(venue))); setInviteName(""); setInviteEmail(venue.publicEmail || ""); setInvitationPreview(null); };
  const set = (key, value) => setDraft((old) => ({ ...old, [key]: value }));
  const setRoom = (index, key, value) => setDraft((old) => ({ ...old, rooms: old.rooms.map((room, i) => i === index ? { ...room, [key]: value } : room) }));

  const inviteVenue = async ({ claimId = "", contactName = inviteName, contactEmail = inviteEmail, venueId = selectedId } = {}) => {
    if (!venueId || !contactEmail.trim()) return toast.error("Choose a venue and enter its work email address");
    setClaimWorking(true);
    try {
      const { data } = await axios.post(`${backendUrl}/api/venues/${venueId}/claim-invite`, { claimId, contactName, contactEmail }, { headers });
      await load();
      if (data.emailSent) toast.success("Secure venue editing link emailed");
      else {
        await navigator.clipboard?.writeText(data.claimLink);
        toast.warning("Email could not be sent, so the secure link was copied instead");
      }
    } catch (error) { toast.error(error.response?.data?.message || "Could not create the venue editing link"); }
    finally { setClaimWorking(false); }
  };

  const previewInvitation = async () => {
    try {
      const { data } = await axios.get(`${backendUrl}/api/venues/${selectedId}/invitation-preview`, { headers, params: { contactName: inviteName, contactEmail: inviteEmail } });
      setInvitationPreview(data.invitation);
    } catch (error) { toast.error(error.response?.data?.message || "Could not prepare the invitation preview"); }
  };

  const reviewClaim = async (claimId, decision) => {
    if (decision === "reject" && !window.confirm("Reject these venue changes?")) return;
    setClaimWorking(true);
    try {
      await axios.post(`${backendUrl}/api/venues/claims/${claimId}/${decision}`, {}, { headers });
      await load();
      toast.success(decision === "approve" ? "Venue updates approved and published" : "Venue updates rejected");
    } catch (error) { toast.error(error.response?.data?.message || "Could not review these venue changes"); }
    finally { setClaimWorking(false); }
  };

  const save = async () => {
    if (!draft.name.trim()) return toast.error("Please add a venue name");
    setSaving(true);
    try {
      const { data } = selectedId
        ? await axios.put(`${backendUrl}/api/venues/${selectedId}`, draft, { headers })
        : await axios.post(`${backendUrl}/api/venues`, draft, { headers });
      setSelectedId(data.venue._id); setDraft(data.venue); await load(); toast.success("Venue saved");
    } catch (error) { toast.error(error.response?.data?.message || "Could not save venue"); }
    finally { setSaving(false); }
  };

  const deleteVenue = async () => {
    if (!selectedId) return;
    const venueName = draft.name || "this venue";
    if (!window.confirm(`Delete ${venueName}? This will remove its rooms, visit history and band feedback from the Venue Little Black Book.`)) return;
    setSaving(true);
    try {
      await axios.delete(`${backendUrl}/api/venues/${selectedId}`, { headers });
      setSelectedId(""); setDraft(blankVenue); await load(); toast.success(`${venueName} deleted`);
    } catch (error) { toast.error(error.response?.data?.message || "Could not delete venue"); }
    finally { setSaving(false); }
  };

  const uploadPhoto = async (files) => {
    const file = files?.[0];
    if (!file) return;
    if (!selectedId) return toast.error("Save the venue before adding its photo");
    setUploadingPhoto(true);
    try {
      const form = new FormData();
      form.append("photo", file);
      form.append("photoAlt", draft.photoAlt || `${draft.name} wedding venue`);
      form.append("photoSourceUrl", draft.photoSourceUrl || draft.website || "");
      const { data } = await axios.post(`${backendUrl}/api/venues/${selectedId}/photo`, form, { headers });
      setDraft((old) => ({ ...old, photoUrl: data.venue.photoUrl, photoPublicId: data.venue.photoPublicId, photoAlt: data.venue.photoAlt, photoSourceUrl: data.venue.photoSourceUrl }));
      await load();
      toast.success("Venue photo saved");
    } catch (error) { toast.error(error.response?.data?.message || "Could not upload the venue photo"); }
    finally { setUploadingPhoto(false); }
  };

  const removePhoto = async () => {
    if (!selectedId || !draft.photoUrl || !window.confirm("Remove this venue photo?")) return;
    setUploadingPhoto(true);
    try {
      await axios.delete(`${backendUrl}/api/venues/${selectedId}/photo`, { headers });
      setDraft((old) => ({ ...old, photoUrl: "", photoPublicId: "", photoAlt: "", photoSourceUrl: "" }));
      await load();
      toast.success("Venue photo removed");
    } catch (error) { toast.error(error.response?.data?.message || "Could not remove the venue photo"); }
    finally { setUploadingPhoto(false); }
  };

  const syncBookings = async () => {
    setSaving(true);
    try { const { data } = await axios.post(`${backendUrl}/api/venues/sync/bookings`, {}, { headers }); await load(); toast.success(`Checked ${data.total} bookings and updated ${data.imported} venue records`); }
    catch (error) { toast.error(error.response?.data?.message || "Could not import bookings"); }
    finally { setSaving(false); }
  };

  const addFeedback = async () => {
    if (!selectedId || !feedbackNote.trim()) return toast.error("Please add the band member's note");
    setSaving(true);
    try {
      const { data } = await axios.post(`${backendUrl}/api/venues/${selectedId}/feedback`, { note: feedbackNote, authorName: feedbackAuthor, roomName: feedbackRoom }, { headers });
      setDraft(data.venue); setFeedbackNote(""); setFeedbackAuthor(""); setFeedbackRoom(""); await load(); toast.success("Feedback added");
    } catch (error) { toast.error(error.response?.data?.message || "Could not add feedback"); }
    finally { setSaving(false); }
  };

  const previewEventSheets = async (files) => {
    if (!files?.length) return;
    setImporting(true);
    try {
      const form = new FormData();
      [...files].forEach((file) => form.append("eventSheets", file));
      const { data } = await axios.post(`${backendUrl}/api/venues/imports/event-sheets/preview`, form, { headers });
      setImportPreviews((data.previews || []).map((item) => ({
        ...item,
        selected: true,
        matchVenueId: item.possibleMatch?._id || "",
        roomReviewed: !(item.reviewFlags || []).some((flag) => flag.field === "roomName"),
      })));
      toast.success(`Read ${data.previews?.length || 0} event sheets — please review before importing`);
    } catch (error) { toast.error(error.response?.data?.message || "Could not read the event sheets"); }
    finally { setImporting(false); }
  };

  const updatePreview = (index, path, value) => setImportPreviews((old) => old.map((item, itemIndex) => {
    if (itemIndex !== index) return item;
    const next = structuredClone(item);
    const keys = path.split(".");
    let target = next;
    keys.slice(0, -1).forEach((key) => { target = target[key]; });
    target[keys.at(-1)] = value;
    return next;
  }));

  const confirmEventSheetImport = async () => {
    const imports = importPreviews.filter((item) => item.selected);
    if (!imports.length) return toast.error("Select at least one event sheet to import");
    const unreviewedRoom = imports.find((item) =>
      item.venue?.rooms?.[0]?.name === "Main / unspecified room" && !item.roomReviewed
    );
    if (unreviewedRoom) {
      return toast.error(`Check the room / space for ${unreviewedRoom.fileName} before importing`);
    }
    setImporting(true);
    try {
      const { data } = await axios.post(`${backendUrl}/api/venues/imports/event-sheets/confirm`, { imports }, { headers });
      const created = data.results.filter((item) => item.status === "created").length;
      const merged = data.results.filter((item) => item.status === "merged").length;
      setImportPreviews([]); await load(); toast.success(`Imported ${created} new venues and merged ${merged} existing venues`);
    } catch (error) { toast.error(error.response?.data?.message || "Could not import the reviewed event sheets"); }
    finally { setImporting(false); }
  };

  return <div className="mx-auto max-w-[1500px] p-5 lg:p-8">
    {postGigStatus && <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5"><h2 className="text-xl font-bold">After-gig venue follow-up</h2><p className="mt-2 text-sm text-slate-600">{postGigStatus.enabled ? 'Enabled' : 'Not enabled'} · Start date: {postGigStatus.startDate || 'not configured'} · Runs daily at 10am London time. Only venues that have not updated their listing receive a reminder. Email preferences apply.</p><button type="button" className="mt-3 rounded-xl border border-black px-4 py-2 font-semibold" onClick={async () => { try { const { data } = await axios.post(`${backendUrl}/api/venues/post-gig/preview`, {}, { headers });setPostGigPreview(data.preview); } catch (error) { toast.error(error.response?.data?.message || 'Could not preview follow-ups'); } }}>Preview follow-ups (no emails sent)</button>{postGigPreview && <p className="mt-3 text-sm">{postGigPreview.disabled ? postGigPreview.reason || 'An explicit start date is required.' : `${postGigPreview.results.filter(x => x.status === 'would_send').length} would send; ${postGigPreview.results.filter(x => x.status !== 'would_send').length} skipped or held. No changes saved.`}</p>}{!!postGigStatus.recent?.length && <ul className="mt-4 space-y-1 text-sm">{postGigStatus.recent.map(row => <li key={row._id}>{row.venueId?.name || 'Venue'} · {row.state} · {new Date(row.createdAt).toLocaleDateString('en-GB')}{row.reason ? ` — ${row.reason}` : ''}</li>)}</ul>}</section>}
    {invitationPreview && <section className="mb-6 rounded-2xl border border-slate-300 bg-white p-6"><div className="flex items-center justify-between gap-4"><h2 className="text-xl font-bold">Email draft — {invitationPreview.subject}</h2><button type="button" onClick={() => setInvitationPreview(null)} className="font-semibold underline">Close preview</button></div>{invitationPreview.suppressed && <p className="mt-3 font-semibold text-red-700">This contact has opted out of venue update emails. Sending is blocked.</p>}<pre className="mt-4 whitespace-pre-wrap font-sans text-sm leading-6">{invitationPreview.text}</pre></section>}
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-xs font-bold uppercase tracking-[.24em] text-[#ff6667]">Operations knowledge</p><h1 className="text-3xl font-bold text-slate-900">Venue Little Black Book</h1><p className="mt-1 max-w-3xl text-slate-600">One venue record, separate room details, past bands and practical notes from every event.</p></div>
      <div className="flex flex-wrap gap-2"><label className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 font-semibold"><input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" multiple className="hidden" disabled={importing} onChange={(event) => { previewEventSheets(event.target.files); event.target.value = ""; }} />{importing ? "Reading event sheets…" : "Upload event sheets"}</label><button onClick={syncBookings} disabled={saving} className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-semibold">Import website bookings</button><button onClick={() => { setSelectedId(""); setDraft(blankVenue); }} className="rounded-xl bg-black px-4 py-2 font-semibold text-white">+ Add venue</button></div>
    </div>
    {!!claims.filter((claim) => ["requested", "submitted"].includes(claim.status)).length && <section className="mb-6 rounded-2xl border-2 border-violet-300 bg-violet-50 p-5">
      <div><h2 className="text-xl font-bold text-slate-900">Venue updates awaiting you</h2><p className="text-sm text-slate-600">Claim requests must be verified before an editing link is sent. Updates made through secure venue links publish immediately. Older submitted updates below can still be processed.</p></div>
      <div className="mt-4 grid gap-4 xl:grid-cols-2">{claims.filter((claim) => ["requested", "submitted"].includes(claim.status)).map((claim) => <article key={claim._id} className="rounded-xl border border-violet-200 bg-white p-4">
        <div className="flex items-start justify-between gap-3"><div><h3 className="font-bold">{claim.venueId?.name || "Venue"}</h3><p className="text-sm text-slate-600">{claim.contactName || "Venue contact"} · {claim.contactEmail}</p></div><span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-bold capitalize text-violet-900">{claim.status}</span></div>
        {claim.requestMessage && <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm">{claim.requestMessage}</p>}{claim.status === "requested" && claim.partnershipInterest && <p className="mt-2 text-sm font-bold text-emerald-800">Also interested in discussing a recommended-supplier partnership</p>}
        {claim.status === "requested" && <div className="mt-3"><p className="mb-2 text-xs font-semibold text-slate-500">Check the requester represents the venue before sending access.</p><button type="button" disabled={claimWorking} onClick={() => inviteVenue({ claimId: claim._id, contactName: claim.contactName, contactEmail: claim.contactEmail, venueId: claim.venueId?._id })} className="rounded-lg bg-black px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Verify & email secure link</button></div>}
        {claim.status === "submitted" && <div className="mt-3 space-y-3"><div className="max-h-72 overflow-auto rounded-lg bg-slate-50 p-3 text-sm"><p><b>Public description:</b> {claim.proposed?.publicDescription || "—"}</p><p className="mt-2"><b>Website:</b> {claim.proposed?.website || "—"}</p><p className="mt-2"><b>Public contact:</b> {[claim.proposed?.publicEmail, claim.proposed?.publicPhone].filter(Boolean).join(" · ") || "—"}</p><p className="mt-2"><b>Rooms:</b> {(claim.proposed?.rooms || []).map((room) => room.name).filter(Boolean).join(", ") || "—"}</p>{claim.partnershipInterest && <p className="mt-2 font-bold text-emerald-800">Interested in a recommended-supplier conversation</p>}{claim.partnershipMessage && <p className="mt-1">{claim.partnershipMessage}</p>}{claim.proposedPhotoUrl && <img src={cloudinaryImage(claim.proposedPhotoUrl, 1200)} alt="Proposed venue" className="mt-3 aspect-[8/5] w-full rounded-lg object-cover" />}</div><div className="flex gap-2"><button type="button" disabled={claimWorking} onClick={() => reviewClaim(claim._id, "approve")} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Approve & publish</button><button type="button" disabled={claimWorking} onClick={() => reviewClaim(claim._id, "reject")} className="rounded-lg border border-red-300 px-4 py-2 text-sm font-bold text-red-700 disabled:opacity-50">Reject</button></div></div>}
      </article>)}</div>
    </section>}
    {!!claims.filter((claim) => claim.historicalCorrectionRequest).length && <section className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-5"><h2 className="text-xl font-bold">Historical notes flagged by venues</h2><p className="mt-1 text-sm">Their public listing changes are already live. These requests concern older notes or visit records.</p>{claims.filter((claim) => claim.historicalCorrectionRequest).map((claim) => <article key={claim._id} className="mt-3 rounded-xl bg-white p-4"><h3 className="font-bold">{claim.venueId?.name || "Venue"}</h3><p className="mt-2 whitespace-pre-line text-sm">{claim.historicalCorrectionRequest}</p><p className="mt-2 text-xs text-slate-600">{claim.contactEmail}</p></article>)}</section>}
    {!!importPreviews.length && <section className="mb-6 rounded-2xl border-2 border-sky-300 bg-sky-50 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-bold text-slate-900">Review event-sheet import</h2><p className="text-sm text-slate-600">Check the extracted venue and room details. Untick anything you do not want to import.</p></div><button onClick={() => setImportPreviews([])} className="text-sm font-semibold underline">Cancel import</button></div>
      <div className="mt-4 space-y-4">{importPreviews.map((item, index) => <article key={`${item.fileName}-${index}`} className="rounded-xl border border-sky-200 bg-white p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><label className="flex items-center gap-2 font-bold"><input type="checkbox" checked={item.selected} onChange={(event) => updatePreview(index, "selected", event.target.checked)} />{item.fileName}</label><span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">Review needed</span></div>
        {item.possibleMatch && <label className="mb-3 block rounded-lg bg-amber-50 p-3 text-sm"><span className="font-bold">Possible existing venue:</span> {item.possibleMatch.name} · {item.possibleMatch.address}<select className="ml-3 rounded-lg border bg-white px-2 py-1" value={item.matchVenueId} onChange={(event) => updatePreview(index, "matchVenueId", event.target.value)}><option value={item.possibleMatch._id}>Merge with this venue</option><option value="">Create as a new venue</option></select></label>}
        {(item.reviewFlags || []).some((flag) => flag.field === "roomName") && <div className="mb-3 rounded-xl border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950"><p className="font-bold">Room name needs checking</p><p className="mt-1">We could not confidently identify a room or performance-space name. Check the Performance area text below, then enter the room name or confirm that it genuinely is unspecified.</p><label className="mt-2 flex items-center gap-2 font-semibold"><input type="checkbox" checked={Boolean(item.roomReviewed)} onChange={(event) => updatePreview(index, "roomReviewed", event.target.checked)} />I have checked the room information</label></div>}
        <div className="grid gap-3 md:grid-cols-3"><Field label="Venue name" value={item.venue.name} onChange={(value) => updatePreview(index, "venue.name", value)} /><div className="md:col-span-2"><Field label="Address" value={item.venue.address} onChange={(value) => updatePreview(index, "venue.address", value)} /></div><Field label="Postcode" value={item.venue.postcode} onChange={(value) => updatePreview(index, "venue.postcode", value)} /><Field label="County" value={item.venue.county} onChange={(value) => updatePreview(index, "venue.county", value)} /><Field label="Room / space" value={item.venue.rooms?.[0]?.name} attention={item.venue.rooms?.[0]?.name === "Main / unspecified room" && !item.roomReviewed} onChange={(value) => updatePreview(index, "venue.rooms.0.name", value)} /><Field label="Parking" value={item.venue.parking} onChange={(value) => updatePreview(index, "venue.parking", value)} multiline /><Field label="Access & special directions" value={item.venue.generalDirections} onChange={(value) => { updatePreview(index, "venue.generalDirections", value); updatePreview(index, "venue.rooms.0.accessAndLoading", value); }} multiline /><Field label="Performance area" value={item.venue.rooms?.[0]?.performanceArea} attention={item.venue.rooms?.[0]?.name === "Main / unspecified room" && !item.roomReviewed} onChange={(value) => updatePreview(index, "venue.rooms.0.performanceArea", value)} multiline /><Field label="Changing room" value={item.venue.rooms?.[0]?.changingRoom} onChange={(value) => updatePreview(index, "venue.rooms.0.changingRoom", value)} multiline /><Field label="Sound limitations" value={item.venue.rooms?.[0]?.soundLimitations} onChange={(value) => updatePreview(index, "venue.rooms.0.soundLimitations", value)} multiline /><Field label="Limiter level" value={item.venue.rooms?.[0]?.soundLimiterDb} onChange={(value) => updatePreview(index, "venue.rooms.0.soundLimiterDb", value)} /><Field label="Curfew / close time" value={item.venue.rooms?.[0]?.curfewAndCloseTime} onChange={(value) => updatePreview(index, "venue.rooms.0.curfewAndCloseTime", value)} multiline /><Field label="PA & lighting" value={item.venue.rooms?.[0]?.paAndLighting} onChange={(value) => updatePreview(index, "venue.rooms.0.paAndLighting", value)} multiline /><Field label="Capacity / room size" value={item.venue.rooms?.[0]?.capacity} onChange={(value) => updatePreview(index, "venue.rooms.0.capacity", value)} multiline /></div>
      </article>)}</div>
      <div className="mt-4 flex justify-end"><button onClick={confirmEventSheetImport} disabled={importing} className="rounded-xl bg-sky-700 px-5 py-3 font-bold text-white disabled:opacity-50">{importing ? "Importing…" : `Import ${importPreviews.filter((item) => item.selected).length} reviewed event sheets`}</button></div>
    </section>}
    <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
      <aside className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search venue, address or band" className="mb-3 w-full rounded-xl border border-slate-300 px-3 py-2" />
        <div className="max-h-[72vh] space-y-2 overflow-auto">{loading ? <p className="p-3 text-slate-500">Loading venues…</p> : shown.map((venue) => { const roomCount = venue.rooms?.length || 0; const gigCount = venue.visits?.length || 0; return <button key={venue._id} onClick={() => choose(venue)} className={`w-full rounded-xl border p-3 text-left ${selectedId === venue._id ? "border-[#ff6667] bg-[#fff5f5]" : "border-slate-200 hover:bg-slate-50"}`}><div className="flex gap-3">{venue.photoUrl && <img src={cloudinaryImage(venue.photoUrl, 160)} alt="" className="h-16 w-20 shrink-0 rounded-lg object-cover" />}<div className="min-w-0"><div className="font-bold text-slate-900">{venue.name}</div><div className="mt-1 text-xs text-slate-500">{venue.address || "Address to review"}</div><div className="mt-2 flex gap-2 text-xs"><span className="rounded-full bg-slate-100 px-2 py-1">{roomCount} {roomCount === 1 ? "room" : "rooms"}</span><span className="rounded-full bg-slate-100 px-2 py-1">{gigCount} {gigCount === 1 ? "gig" : "gigs"}</span></div></div></div></button>; })}</div>
      </aside>
      <main className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <section>
          <div className="mb-3"><h2 className="text-xl font-bold">Venue promotional photo</h2><p className="text-sm text-slate-500">Use the main landscape promotional image from the venue's official website. It appears on the public venue profile and wedding-location cards; event-sheet images are not used.</p></div>
          {draft.photoUrl && <img src={cloudinaryImage(draft.photoUrl, 1200)} alt={draft.photoAlt || `${draft.name} wedding venue`} className="mb-4 aspect-[8/5] max-h-[430px] w-full rounded-2xl object-cover" />}
          <div className="flex flex-wrap items-end gap-3">
            <label className={`rounded-xl border border-slate-300 bg-white px-4 py-2 font-semibold ${!selectedId || uploadingPhoto ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}><input type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="hidden" disabled={!selectedId || uploadingPhoto} onChange={(event) => { uploadPhoto(event.target.files); event.target.value = ""; }} />{uploadingPhoto ? "Uploading…" : draft.photoUrl ? "Replace photo" : "Add venue photo"}</label>
            {draft.photoUrl && <button type="button" onClick={removePhoto} disabled={uploadingPhoto} className="rounded-xl border border-red-300 bg-white px-4 py-2 font-semibold text-red-700 disabled:opacity-50">Remove photo</button>}
            {!selectedId && <span className="text-sm text-slate-500">Save this venue first, then add its photo.</span>}
          </div>
          <div className="mt-3 grid max-w-4xl gap-3 md:grid-cols-2"><Field label="Photo description (for accessibility)" value={draft.photoAlt} placeholder={draft.name ? `${draft.name} wedding venue` : "Describe the venue shown in the photo"} onChange={(v) => set("photoAlt", v)} /><Field label="Photo source page" value={draft.photoSourceUrl} placeholder={draft.website || "Official venue webpage containing the photo"} onChange={(v) => set("photoSourceUrl", v)} /></div>
        </section>
        <section className="rounded-2xl border border-sky-200 bg-sky-50 p-4"><div className="mb-3"><h2 className="text-xl font-bold">Public venue profile</h2><p className="text-sm text-slate-600">These details can appear to couples. Internal loading notes, supplier requirements, contacts and band feedback remain private.</p></div><div className="grid gap-4 md:grid-cols-2"><Field label="Venue name" value={draft.name} onChange={(v) => set("name", v)} /><Field label="Postcode" value={draft.postcode} onChange={(v) => set("postcode", v)} /><div className="md:col-span-2"><Field label="Address" value={draft.address} onChange={(v) => set("address", v)} /></div><Field label="County" value={draft.county} onChange={(v) => set("county", v)} /><div className="md:col-span-2"><Field label="Public description" value={draft.publicDescription} onChange={(v) => set("publicDescription", v)} multiline /></div><Field label="Website / preferred landing page" value={draft.website} onChange={(v) => set("website", v)} /><Field label="Direct enquiry page" value={draft.enquiryUrl} onChange={(v) => set("enquiryUrl", v)} /><Field label="Public email" value={draft.publicEmail} onChange={(v) => set("publicEmail", v)} /><Field label="Public phone" value={draft.publicPhone} onChange={(v) => set("publicPhone", v)} /><Field label="Google Maps pin" value={draft.googleMapsUrl} onChange={(v) => set("googleMapsUrl", v)} /><Field label="what3words pin" value={draft.what3wordsUrl} onChange={(v) => set("what3wordsUrl", v)} /></div></section>
        <section className="rounded-2xl border border-sky-200 bg-white p-4"><h2 className="text-xl font-bold">Public social links</h2><div className="mt-3 grid gap-4 md:grid-cols-2">{[['socialFacebook', 'Facebook'], ['socialInstagram', 'Instagram'], ['socialTikTok', 'TikTok'], ['socialYouTube', 'YouTube'], ['socialOther', 'Other social links (one URL per line)']].map(([key, label]) => <Field key={key} label={label} value={draft[key]} onChange={value => set(key, value)} multiline={key === 'socialOther'} />)}</div></section>
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4"><div className="mb-3"><h2 className="text-xl font-bold">Venue relationship & secure access</h2><p className="mt-2 text-sm font-semibold">{draft.claimedAt ? `Updated by the venue on ${new Date(draft.claimedAt).toLocaleDateString("en-GB")}` : "Not yet updated by the venue"}</p><p className="text-sm text-slate-600">Invite the venue to manage its free listing. Changes saved through its secure link publish immediately.</p></div><div className="grid gap-4 md:grid-cols-2"><label className="block text-sm font-semibold text-slate-700">Partnership status<select className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-normal" value={draft.partnershipStatus || "not_contacted"} onChange={(e) => set("partnershipStatus", e.target.value)}><option value="not_contacted">Not contacted</option><option value="invited">Invited to claim</option><option value="claimed">Listing claimed</option><option value="conversation">Partnership conversation</option><option value="recommended">Recommended supplier</option><option value="preferred">Preferred supplier</option><option value="declined">Not interested</option></select></label><Field label="Private partnership notes" value={draft.partnershipNotes} onChange={(v) => set("partnershipNotes", v)} multiline /></div>{selectedId ? <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]"><Field label="Venue contact name" value={inviteName} onChange={setInviteName} /><Field label="Venue work email" value={inviteEmail} onChange={setInviteEmail} /><button type="button" disabled={claimWorking} onClick={() => inviteVenue()} className="self-end rounded-xl bg-black px-4 py-2 font-bold text-white disabled:opacity-50">Email secure edit link</button><button type="button" onClick={previewInvitation} className="rounded-xl border border-black px-4 py-2 font-semibold sm:col-span-3">Preview personalised invitation</button></div> : <p className="mt-3 text-sm text-slate-500">Save the venue before inviting a contact.</p>}</section>
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4"><div className="mb-3"><h2 className="text-xl font-bold">Private operational details</h2><p className="text-sm text-slate-600">For your team and musicians. These fields are not included in venue claim forms.</p></div><div className="grid gap-4 md:grid-cols-2"><Field label="Parking" value={draft.parking} onChange={(v) => set("parking", v)} multiline /><Field label="General arrival / loading directions" value={draft.generalDirections} onChange={(v) => set("generalDirections", v)} multiline /><Field label="Supplier forms and requirements" value={draft.supplierRequirements} onChange={(v) => set("supplierRequirements", v)} multiline /><Field label="General venue notes" value={draft.generalNotes} onChange={(v) => set("generalNotes", v)} multiline /></div></section>
        <section className="border-t pt-5"><div className="mb-3 flex items-center justify-between"><div><h2 className="text-xl font-bold">Rooms and performance spaces</h2><p className="text-sm text-slate-500">Keep restrictions and access notes against the correct room.</p></div><button onClick={() => set("rooms", [...(draft.rooms || []), { ...blankRoom }])} className="rounded-lg border px-3 py-2 font-semibold">+ Add room</button></div>
          <div className="space-y-4">{(draft.rooms || []).map((room, index) => <div key={room._id || index} className="rounded-xl border border-slate-200 bg-slate-50 p-4"><div className="grid gap-3 md:grid-cols-2"><Field label="Room / space name" value={room.name} onChange={(v) => setRoom(index, "name", v)} /><Field label="Capacity / room size" value={room.capacity} onChange={(v) => setRoom(index, "capacity", v)} /><Field label="Performance area" value={room.performanceArea} onChange={(v) => setRoom(index, "performanceArea", v)} multiline /><Field label="Access and loading" value={room.accessAndLoading} onChange={(v) => setRoom(index, "accessAndLoading", v)} multiline /><Field label="Changing / green room" value={room.changingRoom} onChange={(v) => setRoom(index, "changingRoom", v)} multiline /><Field label="Sound limitations" value={room.soundLimitations} onChange={(v) => setRoom(index, "soundLimitations", v)} multiline /><Field label="Sound limiter dB" value={room.soundLimiterDb} onChange={(v) => setRoom(index, "soundLimiterDb", v)} /><Field label="Curfew / close time" value={room.curfewAndCloseTime} onChange={(v) => setRoom(index, "curfewAndCloseTime", v)} /><Field label="PA and lighting" value={room.paAndLighting} onChange={(v) => setRoom(index, "paAndLighting", v)} multiline /><Field label="Power / stage notes" value={room.powerAndStage} onChange={(v) => setRoom(index, "powerAndStage", v)} multiline /></div></div>)}</div>
        </section>
        {selectedId && <section className="grid gap-4 border-t pt-5 md:grid-cols-2"><div><h2 className="font-bold">Bands that have performed here</h2><div className="mt-2 space-y-2">{(draft.visits || []).length ? [...draft.visits].sort((a,b) => new Date(b.eventDate || 0)-new Date(a.eventDate || 0)).map((visit, i) => <div key={`${visit.bookingId}-${i}`} className="rounded-lg bg-slate-50 p-3 text-sm"><b>{visit.actName || "Act not recorded"}</b>{visit.roomName ? ` · ${visit.roomName}` : ""}<div className="text-slate-500">{visit.eventDate ? new Date(visit.eventDate).toLocaleDateString("en-GB") : "Date not recorded"}</div></div>) : <p className="text-sm text-slate-500">No linked gigs yet.</p>}</div></div><div><h2 className="font-bold">Band member feedback</h2><div className="mt-2 grid gap-2 sm:grid-cols-2"><input className="rounded-lg border px-3 py-2 text-sm" placeholder="Band member name" value={feedbackAuthor} onChange={(e) => setFeedbackAuthor(e.target.value)} /><select className="rounded-lg border px-3 py-2 text-sm" value={feedbackRoom} onChange={(e) => setFeedbackRoom(e.target.value)}><option value="">Venue generally</option>{(draft.rooms || []).map((room, i) => <option key={room._id || i} value={room.name}>{room.name}</option>)}</select><textarea className="rounded-lg border px-3 py-2 text-sm sm:col-span-2" rows={3} placeholder="What should the next band know?" value={feedbackNote} onChange={(e) => setFeedbackNote(e.target.value)} /><button onClick={addFeedback} disabled={saving} className="rounded-lg bg-amber-500 px-3 py-2 text-sm font-bold sm:col-span-2">Add feedback note</button></div><div className="mt-3 space-y-2">{(draft.feedback || []).length ? draft.feedback.map((item) => <div key={item._id} className="rounded-lg bg-amber-50 p-3 text-sm"><b>{item.authorName || "Band member"}</b>{item.roomName ? ` · ${item.roomName}` : ""}<p className="mt-1">{item.note}</p></div>) : <p className="text-sm text-slate-500">No feedback recorded yet.</p>}</div></div></section>}
        <div className="sticky bottom-3 flex flex-wrap justify-end gap-3">{selectedId && <button onClick={deleteVenue} disabled={saving} className="rounded-xl border border-red-300 bg-white px-5 py-3 font-bold text-red-700 shadow-lg disabled:opacity-50">Delete venue</button>}<button onClick={save} disabled={saving} className="rounded-xl bg-emerald-700 px-6 py-3 font-bold text-white shadow-lg disabled:opacity-50">{saving ? "Saving…" : "Save venue"}</button></div>
      </main>
    </div>
  </div>;
}
