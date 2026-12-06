import OriginalsRevisionControls from '../components/OriginalsRevisionControls';
import OriginalsRoundAnnouncement from '../components/OriginalsRoundAnnouncement';
import { originalActiveRecordingWindows } from '../utils/originalsRecordingWindows';
import OriginalsRecordingFileSelection from '../components/OriginalsRecordingFileSelection';
import { defaultRecordingFileIds, recordingSelectionTakes, takeFileIds, originalReviewBackgroundTracks } from '../utils/originalsRecordingSelection';
import OriginalsRenameProject from '../components/OriginalsRenameProject';
import OriginalsRoleCard from '../components/OriginalsRoleCard';
import OriginalsReviewDeadline from '../components/OriginalsReviewDeadline';
import OriginalsStemReview from '../components/OriginalsStemReview';
import OriginalsContributionForm from '../components/OriginalsContributionForm';
import { originalRecordingTracks } from '../utils/originalsListening';
import OriginalsDialog from "../components/OriginalsDialog";
import OriginalsMusicianBrowser from "../components/OriginalsMusicianBrowser";
import OriginalsReservationAgreement from "../components/OriginalsReservationAgreement";
import OriginalsRoles from "../components/OriginalsRoles";
import OriginalsTakePreviews from "../components/OriginalsTakePreviews";
import SectionLink from "../components/OriginalsSectionLink";
import { openWorkspaceSection } from "../utils/originalsWorkspace";
import OriginalsProjectChat from "../components/OriginalsProjectChat";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import Title from "../components/Title";
import OriginalsLayeredPlayer from "../components/OriginalsLayeredPlayer";
import OriginalsRoyalties from "../components/OriginalsRoyalties";
import OriginalsMasterRoyaltySplit from "../components/OriginalsMasterRoyaltySplit";
import OriginalsProjectListening from "../components/OriginalsProjectListening";
import { originalsRequest } from "../utils/originalsApi";
import { formatOriginalsDeadline } from "../utils/originalsDeadlines";

const heading = "text-sm font-bold uppercase tracking-wide text-slate-800";
const dateTime = (value) => formatOriginalsDeadline(value) || "—";

const OriginalProjectWorkspace = ({ token, canModerate = false }) => {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [participantPreview, setParticipantPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [windowNow, setWindowNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setWindowNow(Date.now()), 15000); return () => clearInterval(timer); }, []);
  const [error, setError] = useState("");
  const [roleSelection, setRoleSelection] = useState({ roundId: "", roleName: "" });
  const [reservationReview, setReservationReview] = useState(null);
  const [creditName, setCreditName] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [review, setReview] = useState({});
  const [stemReviewId, setStemReviewId] = useState("");
  const [stemReviewQueue, setStemReviewQueue] = useState([]);
  const reviewStems = ids => { setStemReviewId(ids[0] || ""); setStemReviewQueue(ids.slice(1)); };
  const [nextRound, setNextRound] = useState({ type: "instrument", roleName: "" });
  const [emailEligibleMusicians, setEmailEligibleMusicians] = useState(false);
  const [stagePrompt, setStagePrompt] = useState(null);
  const [stageError, setStageError] = useState("");
  const promptedRounds = React.useRef(new Set());
  const [invitation, setInvitation] = useState({ musicianId: "", roleName: "", message: "" });
  const [inviteLookupOpen, setInviteLookupOpen] = useState(false);
  const [inviteFeedback, setInviteFeedback] = useState(null);
  const [creditOverrideReason, setCreditOverrideReason] = useState("");
  const [concern, setConcern] = useState({ submissionId: "", category: "creative_direction", reason: "" });
  const [issueReplies, setIssueReplies] = useState({});
  const [reviewRefreshError, setReviewRefreshError] = useState(false);
  const reviewSnapshot = React.useRef(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const address = new URL(window.location.href);
      const referral = address.searchParams.get("referral");
      if (referral) {
        await originalsRequest(token, { method: "post", url: `/projects/${id}/referrals/claim`, data: { token: referral } });
        address.searchParams.delete("referral");
        window.history.replaceState(window.history.state, "", `${address.pathname}${address.search}${address.hash}`);
      }
      const { data: response } = await originalsRequest(token, { method: "get", url: `/projects/${id}/workspace` });
      setData(response);
      reviewSnapshot.current = response.reviewStatus?.signature ?? null;
    } catch (failure) { setError(failure.response?.data?.message || "Could not load workspace"); }
  }, [id, token]);

  useEffect(() => { load(); }, [load]);
  // Participants whose involvement has ended also lose an already-open workspace, including when chat is collapsed.
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    const verify = async () => {
      if (document.hidden || pending) return;
      pending = true;
      try { await originalsRequest(token, { method: "get", url: `/projects/${id}/access`, signal: controller.signal }); }
      catch (failure) { if (failure.response?.status === 403 || failure.response?.data?.code === "ORIGINALS_PARTICIPATION_ENDED") setError(failure.response.data.message); }
      finally { pending = false; }
    };
    const timer = setInterval(verify, 15000);
    document.addEventListener("visibilitychange", verify);
    return () => { clearInterval(timer); controller.abort(); document.removeEventListener("visibilitychange", verify); };
  }, [id, token]);
  const currentRound = useMemo(() => data?.rounds?.find((round) => String(round._id) === String(data?.project?.currentRoundId)) || data?.rounds?.at(-1), [data]);
  const currentRoleOptions = useMemo(() => [...new Set((currentRound?.type === "foundation" ? currentRound.eligibleRoles || [] : [currentRound?.roleName]).filter(role => typeof role === "string" && role.trim()))], [currentRound]);
  const roleName = currentRoleOptions.length === 1 ? currentRoleOptions[0]
    : String(roleSelection.roundId) === String(currentRound?._id) && currentRoleOptions.includes(roleSelection.roleName) ? roleSelection.roleName : "";
  const recordingTracks = useMemo(() => originalRecordingTracks({ assets: data?.assets || [], submissions: data?.submissions || [] }, { includeGuideWithApproved: true }), [data]);
  const isManager = data?.permissions?.canManage === true;
  const canManage = isManager && !participantPreview;
  const remainingRoles = useMemo(() => {
    const approved = new Set((data?.submissions || []).filter(item => item.state === "accepted" && item.category === "contribution").map(item => item.roleName.toLowerCase()));
    return (data?.project?.requestedRoles || []).filter(role => !approved.has(role.name.toLowerCase()));
  }, [data]);
  const unusedRoundRemoved = currentRound?.state === "cancelled" && currentRound?.closeReason === "requested_part_removed";
  const nextStageReady = canManage && currentRound && !originalActiveRecordingWindows(currentRound._id, data?.reservations, data?.submissions, windowNow).length && currentRound.type !== "master" && (unusedRoundRemoved || (data?.submissions || []).some(item => item.state === "accepted" && String(item.roundId) === String(currentRound._id)));
  const showNextStage = useCallback(() => {
    if (!currentRound) return;
    promptedRounds.current.add(String(currentRound._id));
    setEmailEligibleMusicians(false);
    setNextRound(data?.recordingPlan?.nextRound || { type: currentRound.type === "mix" ? "master" : remainingRoles.length ? "instrument" : "mix", roleName: remainingRoles[0]?.name || "" });
    setStageError(""); setStagePrompt({ fromRoundId: String(currentRound._id), label: currentRound.roleName || "foundation" });
  }, [currentRound, remainingRoles, data?.recordingPlan]);
  useEffect(() => {
    if (nextStageReady && !inviteLookupOpen && !reservationReview && !promptedRounds.current.has(String(currentRound._id))) showNextStage();
  }, [nextStageReady, currentRound, inviteLookupOpen, reservationReview, showNextStage]);
  const workspaceReady = Boolean(data);
  const pendingReviewCount = (data?.submissions || []).filter(item => item.state === "submitted").length;
  useEffect(() => {
    if (!canManage) return;
    const controller = new AbortController();
    let pending = false;
    const refresh = async () => {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const { data: status } = await originalsRequest(token, { method: "get", url: `/projects/${id}/review-status`, signal: controller.signal });
        if (typeof status.signature !== "string") throw new Error("Review status unavailable");
        if (status.signature !== reviewSnapshot.current) {
          const { data: workspace } = await originalsRequest(token, { method: "get", url: `/projects/${id}/workspace`, signal: controller.signal });
          if (!controller.signal.aborted) { reviewSnapshot.current = workspace.reviewStatus?.signature ?? status.signature; setData(workspace); }
        }
        if (!controller.signal.aborted) setReviewRefreshError(false);
      } catch (failure) {
        if (!controller.signal.aborted) {
          setReviewRefreshError(true);
          if (failure.response?.status === 403) setError(failure.response.data.message || "Project access has ended.");
        }
      } finally { pending = false; }
    };
    refresh();
    const timer = setInterval(refresh, 15000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", refresh); window.removeEventListener("focus", refresh); };
  }, [canManage, token, id]);
  useEffect(() => {
    if (!workspaceReady) return;
    const openLinkedSection = () => {
      if (window.location.hash === "#project-chat") openWorkspaceSection("project-chat");
      if (canManage && window.location.hash === "#project-review") openWorkspaceSection("project-review");
      if (["#submit-take", "#project-files"].includes(window.location.hash)) openWorkspaceSection("submit-take");
    };
    openLinkedSection();
    window.addEventListener("hashchange", openLinkedSection);
    return () => window.removeEventListener("hashchange", openLinkedSection);
  }, [id, canManage, workspaceReady]);
  const ownSubmissions = (data?.submissions || []).filter(item => String(item.musicianId) === String(data?.viewerId));
  const ownReservations = participantPreview ? [] : (data?.reservations || []).filter(item => String(item.musicianId) === String(data?.viewerId) && String(item.roundId) === String(currentRound?._id));
  const activeReservations = ownReservations.filter(item => (item.state === "active" || ownSubmissions.some(sub => String(sub.reservationId) === String(item._id) && sub.state === "submitted" && sub.revisionSession?.status === "editing" && new Date(sub.revisionSession.expiresAt) > new Date())) && new Date(item.expiresAt) > new Date());
  const hasParticipation = activeReservations.length > 0 || ownSubmissions.length > 0;
  const roundOpen = currentRound && !currentRound.applicationsClosedAt && ["open", "reopened"].includes(currentRound.state) && (!currentRound.closesAt || new Date(currentRound.closesAt) > new Date());
  const recordingWindows = roundId => originalActiveRecordingWindows(roundId, data?.reservations, data?.submissions, windowNow);
  const slotCount = data?.activeSlotCount || 0;

  useEffect(() => {
    if (!data || participantPreview) return;
    setNextRound(value => value.type === "instrument" && value.roleName && !data.project.requestedRoles.some(role => role.name === value.roleName) ? { ...value, roleName: "" } : value);
  // Keep the next-stage choice valid after role edits.
  }, [data, participantPreview]);

  const act = async (request, success) => {
    if (participantPreview) return toast.info("Participant preview is read-only. Return to owner view to make changes.");
    try { setBusy(true); const response = await originalsRequest(token, request); toast.success(success); await load(); return response.data; }
    catch (requestError) { toast.error(requestError?.response?.data?.message || "Action failed"); }
    finally { setBusy(false); }
  };

  const reserve = () => {
    const held = data.futureReservations?.find(item => item.state === 'waiting' && String(item.musicianId) === String(data.viewerId) && item.roleName.toLowerCase() === roleName.toLowerCase());
    setReservationReview({ roleName, type: ["mix", "master"].includes(currentRound.type) ? currentRound.type : "contributor", request: held ? { method: 'post', url: `/projects/${id}/role-reservations/${held._id}/agreement` } : { method: "post", url: `/rounds/${currentRound._id}/reservations`, data: { roleName, anonymous, creditName } } });
  };
  const setReviewField = (submissionId, field, value) => setReview((current) => ({
    ...current,
    [submissionId]: { selectionMode: "whole_take", ranges: [{ startSeconds: "", endSeconds: "", note: "" }], note: "", ...(current[submissionId] || {}), [field]: value },
  }));
  const decideSubmission = (item, decision) => {
    const value = review[item._id] || { selectionMode: "whole_take", note: "" };
    const firstTake = item.takes?.[0];
    const payload = { decision, note: value.note, selectionMode: value.selectionMode };
    if (decision === 'accept' && item.category === 'contribution' && value.recordingAssetIds !== undefined) payload.recordingAssetIds = value.recordingAssetIds;
    if (decision === "accept" && value.selectionMode === "whole_take" && item.category === "contribution") payload.selectedTakeId = value.selectedTakeId || firstTake?._id;
    if (decision === "accept" && value.selectionMode === "selected_ranges") payload.selectedRanges = (value.ranges || []).map((range) => ({ takeId: value.selectedTakeId || firstTake?._id, startSeconds: Number(range.startSeconds), endSeconds: Number(range.endSeconds), note: range.note }));
    return act({ method: "post", url: `/submissions/${item._id}/decision`, data: payload }, decision === "accept" ? "Submission accepted" : "Submission rejected and slot reopened");
  };
  const playerTracks = (item) => {
    const value = review[item._id] || {};
    const takeAssetIds = new Set([String(item.outputAssetId || ''), ...(item.takes || []).flatMap(takeFileIds)]);
    const takes = item.state === 'accepted' ? recordingSelectionTakes(item) : (item.takes || []).filter(take => String(take._id) === String(value.selectedTakeId || item.takes?.[0]?._id));
    const selected = new Set(item.category === 'contribution' ? value.recordingAssetIds ?? item.recordingAssetIds?.map(String) ?? defaultRecordingFileIds(takes) : [String(item.outputAssetId)]);
    return [...originalReviewBackgroundTracks(item, recordingTracks, data.submissions).filter(asset => !takeAssetIds.has(String(asset._id))), ...data.assets.filter(asset => asset.state === 'active' && selected.has(String(asset._id)))];
  };
  const setRange = (submissionId, index, changes) => {
    const value = review[submissionId] || { selectionMode: "selected_ranges", ranges: [{ startSeconds: "", endSeconds: "", note: "" }], note: "" };
    const ranges = (value.ranges || []).map((range, rangeIndex) => rangeIndex === index ? { ...range, ...changes } : range);
    setReviewField(submissionId, "ranges", ranges);
  };
  const openRound = async () => {
    if (busy || !stagePrompt) return;
    setBusy(true); setStageError("");
    try {
      const { data: result } = await originalsRequest(token, { method: "post", url: `/projects/${id}/rounds`, data: { ...nextRound, emailEligibleMusicians: nextRound.type === 'instrument' && emailEligibleMusicians, fromRoundId: stagePrompt.fromRoundId } });
      await load();
      setStagePrompt(null);
      setInvitation({ musicianId: "", roleName: result.round.roleName, message: "" });
      setInviteFeedback({ success: true, message: `${result.round.roleName} round is open. The previous round is complete; all recording windows have finished.${result.invitationEmails?.requested ? result.invitationEmails.pending ? ' Your invitation emails are being prepared.' : ` ${result.invitationEmails.totalQueued ?? result.invitationEmails.queued} invitation emails queued for eligible musicians.` : ''}` });
      setInviteLookupOpen(true);
    } catch (failure) { setStageError(failure.response?.data?.message || "Could not open the next round. Please try again."); }
    finally { setBusy(false); }
  };
  const invitationRoles = currentRound?.type === "foundation" ? currentRound.eligibleRoles || [] : currentRound?.roleName ? [currentRound.roleName] : [];
  const invitationRole = invitationRoles.includes(invitation.roleName) ? invitation.roleName : invitationRoles.includes(roleName) ? roleName : invitationRoles[0] || "";
  const sendInvitation = async () => {
    if (busy || participantPreview || !invitation.musicianId || !invitationRole) return;
    setBusy(true); setInviteFeedback(null);
    try {
      await originalsRequest(token, { method: "post", url: `/rounds/${currentRound._id}/invitations`, data: { ...invitation, roleName: invitationRole } });
      setInviteFeedback({ success: true, message: `Private invitation for ${invitationRole} queued.` });
      setInvitation(current => ({ ...current, musicianId: "", message: "" }));
      await load();
    } catch (failure) { setInviteFeedback({ success: false, message: failure.response?.data?.message || "Could not send this invitation. Please try again." }); }
    finally { setBusy(false); }
  };
  const latestCredits = data?.creditVersions?.[0];
  const openConcern = () => act({ method: "post", url: `/submissions/${concern.submissionId}/issues`, data: { category: concern.category, reason: concern.reason } }, "Concern opened for remedy before retraction");
  const updateIssue = (issueId, action) => act({ method: "post", url: `/issues/${issueId}`, data: { action, body: issueReplies[issueId] || "" } }, action === "confirm_retraction" ? "Retraction confirmed" : "Concern updated");

  const resendLaunchNotifications = async () => {
    try {
      setBusy(true);
      const response = await originalsRequest(token, { method: "post", url: `/projects/${id}/notify-launch` });
      const notification = response.data.notification;
      if (notification?.failed) {
        toast.warning(`${notification.sent || 0} notification emails sent; ${notification.failed} failed.`);
      } else {
        toast.success(`${notification?.queued || 0} new project emails queued. Previously notified musicians will not be emailed again.`);
      }
    } catch (requestError) {
      toast.error(requestError?.response?.data?.message || "Could not send launch notifications");
    } finally {
      setBusy(false);
    }
  };

  if (error) return <div className="p-8 text-red-700">{error}</div>;
  if (!data) return <div className="p-8">Loading workspace…</div>;

  return (
    <div className="mx-auto max-w-7xl px-4 pt-8 pb-24">
      <Link to="/originals" className="mb-4 inline-block text-sm underline md:hidden">← All Originals projects</Link>
      <Title text1="ORIGINALS" text2="WORKSPACE" />
      {canManage && <OriginalsRenameProject token={token} project={data.project} onRenamed={details => setData(current => ({ ...current, project: { ...current.project, ...details } }))} />}
      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
      <div className="min-w-0 space-y-4">
      <div id="project-brief" tabIndex={-1} className="scroll-mt-6 min-w-0 rounded-xl border bg-white p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-xl font-semibold">{data.project.title}</h1><p className="mt-2 text-sm text-gray-600">{data.project.description}</p><p className="mt-3 text-xs uppercase text-gray-500">{String(data.project.state).replaceAll("_", " ")}</p><p className="mt-3 text-sm"><SectionLink to="submit-take">Upload &amp; submit your take</SectionLink></p></div>{canManage && canModerate && data.project.moderation?.status === "approved" ? <button disabled={busy} onClick={resendLaunchNotifications} className="rounded border px-4 py-2 text-sm font-semibold disabled:opacity-40">Announce to musicians</button> : null}</div></div>
      </div>
      <div className="min-w-0 space-y-4">
      {unusedRoundRemoved && <section className="rounded-xl border bg-white p-5"><h2 className={heading}>Choose the next recording round</h2><p className="mt-2 text-sm text-gray-600">The unused {currentRound.roleName} request has been removed.</p>{canManage ? <button type="button" disabled={busy} onClick={showNextStage} className="mt-3 rounded bg-black px-4 py-2 text-sm font-semibold text-white">Choose next round</button> : <p className="mt-2 text-sm text-gray-600">The project owner will open the next round.</p>}</section>}
      {currentRound && !unusedRoundRemoved ? <section className="rounded-xl border bg-white p-5">
        {["mix", "master"].includes(currentRound.type) ? <OriginalsRoleCard as="div" compact roleName={currentRound.type}>
          <h2 className="text-sm font-bold uppercase tracking-wide">Current {currentRound.type} round</h2>
          <p className="mt-1 text-sm text-gray-600">{currentRound.closesAt ? `Closes ${dateTime(currentRound.closesAt)}` : "The seven-day round starts when the first person reserves a slot."} · {slotCount}/{currentRound.slotLimit} places in use</p>
        </OriginalsRoleCard> : <>
          <h2 className={heading}>Current {currentRound.type} round{currentRoleOptions.length === 1 ? `: ${roleName}` : ""}</h2>
          <p className="mt-1 text-sm text-gray-600">{currentRound.closesAt ? `Closes ${dateTime(currentRound.closesAt)}` : "The seven-day round starts when the first person reserves a slot."} · {slotCount}/{currentRound.slotLimit} places in use</p>
        </>}
        <div className={`mt-4 ${currentRoleOptions.length > 1 ? "grid gap-3 sm:grid-cols-[1fr_auto]" : ""}`}>
          {currentRoleOptions.length > 1 && <select aria-label="Instrument to reserve" value={roleName} onChange={(event) => setRoleSelection({ roundId: currentRound._id, roleName: event.target.value })} className="w-full min-w-0 rounded border px-3 py-2"><option value="">Choose instrument</option>{currentRoleOptions.map((role) => <option key={role}>{role}</option>)}</select>}
          <button disabled={busy || participantPreview || !roleName || !roundOpen || activeReservations.length > 0 || slotCount >= currentRound.slotLimit} onClick={reserve} className="rounded bg-black px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{activeReservations.length ? "Your slot is reserved" : "Reserve for 24 hours"}</button>
        </div>
        <p className="mt-3 text-sm text-gray-600">Interested in a later instrument? <SectionLink to="project-roles">Reserve a future place</SectionLink> and we will email when its round opens.</p>
        <details className="mt-3 text-sm"><summary className="cursor-pointer text-gray-600">Credit preferences (optional)</summary><div className="mt-2 flex flex-wrap gap-3"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={anonymous} onChange={(event) => setAnonymous(event.target.checked)} /> Anonymous</label>
          <input disabled={!anonymous} value={creditName} onChange={(event) => setCreditName(event.target.value)} placeholder="Artistic name" className="rounded border px-3 py-2 disabled:bg-gray-100" /></div></details>
        {!roundOpen && <p className="mt-3 text-sm text-amber-800">{currentRound.applicationsClosedAt ? 'Closed to new applicants. Anyone already holding a recording slot keeps their full window to upload and submit.' : 'This round is awaiting review. Existing recording deadlines still apply.'}</p>}
        {canManage && ['open','reopened','review'].includes(currentRound.state) && <div className="mt-4 rounded border bg-slate-50 p-3 text-sm"><p>Accepting a stem is blocked while anyone in this round has an active recording slot. You can listen and give feedback while they finish. We’ll email you when the last slot finishes.</p>{!!recordingWindows(currentRound._id).length && <p className="mt-2 font-semibold">{recordingWindows(currentRound._id).length} recording window(s) still active · latest deadline {dateTime(new Date(Math.max(...recordingWindows(currentRound._id).map(value => new Date(value).getTime()))))}</p>}{!currentRound.applicationsClosedAt ? <button type="button" disabled={busy} onClick={() => act({ method: 'post', url: `/rounds/${currentRound._id}/close-applications` }, 'Closed to new applicants; existing recording windows are protected')} className="mt-3 rounded border px-3 py-2 font-semibold">Close to new applicants</button> : !currentRound.selectionSealedAt && ['open','reopened'].includes(currentRound.state) && <button type="button" disabled={busy} onClick={() => act({ method: 'post', url: `/rounds/${currentRound._id}/close-applications`, data: { reopen: true } }, 'Applications reopened')} className="mt-3 rounded border px-3 py-2 font-semibold">Reopen applications</button>}</div>}
        {!participantPreview && activeReservations.map(item => <p key={item._id} className="mt-3 rounded bg-emerald-50 p-3 text-sm text-emerald-900">Your {item.roleName} slot is reserved until {dateTime(item.expiresAt)}. Upload and send your recordings in <SectionLink to="submit-take">Upload &amp; submit your take</SectionLink>. {item.state === "active" && <button type="button" disabled={busy} onClick={() => act({ method: "post", url: `/reservations/${item._id}/release` }, "Reservation released; the place is available again")} className="mt-2 block underline">Release this reservation</button>}</p>)}
        {canManage && currentRound.type === 'instrument' && roundOpen && <OriginalsRoundAnnouncement token={token} round={currentRound} title={data.project.title} disabled={busy} onBusyChange={setBusy} onRefresh={load} />}
        {canManage && roundOpen && <div className="mt-4 border-t pt-3"><button type="button" onClick={() => { setInviteFeedback(null); setInviteLookupOpen(true); }} className="rounded border px-4 py-2 text-sm font-semibold">Invite musicians privately</button>{inviteLookupOpen && <OriginalsDialog title="Invite musicians privately" busy={busy} onClose={() => setInviteLookupOpen(false)}><div className="space-y-4">
          <label className="block text-sm font-medium">Role for this invitation<select aria-label="Role for this invitation" disabled={busy} value={invitationRole} onChange={event => setInvitation(current => ({ ...current, roleName: event.target.value, musicianId: "" }))} className="mt-1 w-full rounded border p-2 font-normal">{invitationRoles.map(role => <option key={role}>{role}</option>)}</select></label>
          {inviteLookupOpen && <OriginalsMusicianBrowser key={`${currentRound._id}:${invitationRole}`} token={token} projectId={id} ownerLookup initialInstrument={invitationRole} selectedId={invitation.musicianId} onSelect={musicianId => setInvitation(current => ({ ...current, musicianId }))} disabled={busy} />}
          <div className="grid gap-3 md:grid-cols-[1fr_auto]"><input value={invitation.message} onChange={event => setInvitation(current => ({ ...current, message: event.target.value }))} placeholder="Optional private invitation message" disabled={busy} className="rounded border px-3 py-2 text-sm" /><button disabled={busy || !invitation.musicianId || !invitationRole} onClick={sendInvitation} className="rounded border px-4 py-2 text-sm font-semibold disabled:opacity-40">{busy ? "Sending invitation…" : "Invite musician"}</button></div>
          {inviteFeedback && <p role={inviteFeedback.success ? "status" : "alert"} className={`rounded p-3 text-sm ${inviteFeedback.success ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"}`}>{inviteFeedback.message}</p>}
        </div></OriginalsDialog>}</div>}
      </section> : null}
      {canManage && <OriginalsReviewDeadline plan={data.recordingPlan} isOwner={String(data.viewerId) === String(data.project.ownerId)} />}
      </div>
      </div>
      <OriginalsRoles token={token} projectId={id} canManage={canManage} roleManagement={data.roleManagement} preferredPlaces={canManage ? (data.futureReservations || []).filter(item => item.assignedByOwner && item.state === 'waiting') : []} roles={data.roleProgress || data.project.requestedRoles.map(role => ({ name: role.name, status: "Awaiting a recording", canRecommend: true }))} readOnly={participantPreview} futureReservations={(data.futureReservations || []).filter(item => String(item.musicianId) === String(data.viewerId))} onChange={load} creditPreferences={{ anonymous, creditName }} />
      <div className="mt-4">
      <OriginalsRoyalties compact project={data.project} preview={data.royaltyPreview} credits={latestCredits} canIllustrateTscShare={!participantPreview && data.permissions?.canIllustrateTscShare === true} />
      </div>
      {isManager && <div className="mt-3 flex flex-wrap items-center gap-3"><button type="button" onClick={() => setParticipantPreview(value => !value)} className="rounded border bg-white px-4 py-2 text-sm font-semibold">{participantPreview ? "Return to owner view" : "View as participant"}</button>{participantPreview && <span className="text-sm text-gray-600">Read-only preview of the initial participant screen.</span>}</div>}

      {reservationReview && <OriginalsReservationAgreement token={token} projectId={id} {...reservationReview} onCancel={() => setReservationReview(null)} onSaved={() => { setReservationReview(null); toast.success("Agreement accepted and 24-hour slot reserved"); load(); }} />}
      {stagePrompt && canManage && <OriginalsDialog title="Choose the next round" busy={busy} onClose={() => setStagePrompt(null)}><div className="space-y-4">
        <p className="text-sm">{unusedRoundRemoved ? "The unused request has been removed. " : "The approved recording is saved. "}{data.recordingPlan?.nextRound?.fromPreference ? <>Your project settings specify <strong>{data.recordingPlan.nextRound.roleName}</strong> next. Confirm this round, or choose a different instrument below.</> : 'Choose the next instrument or production stage, then invite musicians to take part.'}</p>
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">Opening the next round closes the {stagePrompt.label} round and ends its remaining recording places. Musicians who were not selected will be informed, and unselected recordings will not be used.</div>
        <label className="block text-sm font-medium">Next stage<select aria-label="Next stage" disabled={busy} value={nextRound.type} onChange={event => setNextRound(value => ({ ...value, type: event.target.value }))} className="mt-1 w-full rounded border p-2"><option value="instrument" disabled={!remainingRoles.length}>Next instrument</option><option value="mix">Competitive mixing</option><option value="master" disabled={!data.submissions.some(item => item.state === "accepted" && item.category === "mix")}>Competitive mastering</option></select></label>
        {nextRound.type === "instrument" && <label className="block text-sm font-medium">Instrument<select aria-label="Next instrument" disabled={busy} value={nextRound.roleName} onChange={event => setNextRound(value => ({ ...value, roleName: event.target.value }))} className="mt-1 w-full rounded border p-2"><option value="">Choose instrument</option>{remainingRoles.map(role => <option key={role.name}>{role.name}</option>)}</select></label>}
        <p className="text-xs text-gray-600">Future places already reserved for the chosen instrument will activate when eligible, and those musicians will be notified. Otherwise the new round’s clock starts with its first recording reservation.</p>
        {nextRound.type === 'instrument' && nextRound.roleName && <div className="rounded-lg border p-3"><label className="flex items-start gap-2 text-sm font-medium"><input type="checkbox" checked={emailEligibleMusicians} disabled={busy} onChange={event => setEmailEligibleMusicians(event.target.checked)} className="mt-1" /><span>{/^(?:piano\s*\/\s*keys|keys|keyboard|piano)$/i.test(nextRound.roleName) ? 'Email eligible keyboardists' : `Email eligible musicians for ${nextRound.roleName}`}</span></label><p className="mt-2 text-xs text-gray-600">Send a project invitation to approved musicians who list this instrument and receive Originals opportunities. Includes the guide when available. People already recording this part or already emailed for this round are excluded. Unsubscribe preferences are respected.</p></div>}
        {stageError && <p role="alert" className="text-sm text-red-700">{stageError}</p>}
        <div className="flex flex-wrap gap-3"><button type="button" disabled={busy || (nextRound.type === "instrument" && !nextRound.roleName)} onClick={openRound} className="rounded bg-black px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{busy ? "Opening next round…" : "Open round & invite musicians"}</button><button type="button" disabled={busy} onClick={() => setStagePrompt(null)} className="rounded border px-4 py-2 text-sm">Not now</button></div>
      </div></OriginalsDialog>}
      {stemReviewId && <OriginalsStemReview key={stemReviewId} token={token} assetId={stemReviewId} confirmed={Boolean(data.assets.find(asset => String(asset._id) === String(stemReviewId))?.alignmentReview?.reviewedAt)} onClose={() => { setStemReviewId(''); setStemReviewQueue([]); }} onConfirmed={({ assetId, alignmentReview }) => { setData(current => ({ ...current, assets: current.assets.map(asset => String(asset._id) === String(assetId) ? { ...asset, alignmentReview } : asset) })); setStemReviewId(stemReviewQueue[0] || ''); setStemReviewQueue(value => value.slice(1)); }} />}
      <section id="project-guidance" tabIndex={-1} className="scroll-mt-6 mt-4 rounded-xl border bg-white p-4"><OriginalsProjectListening token={token} projectId={id} assets={data.assets} submissions={data.submissions} title={data.project.title} canManage={canManage} onGuideReplaced={load} onGuideRemoved={assetId => setData(current => ({ ...current, assets: current.assets.filter(asset => String(asset._id) !== String(assetId)) }))} /></section>
      <OriginalsProjectChat key={`${id}:${data.viewerId}`} token={token} projectId={id} projectTitle={data.project.title} viewerId={data.viewerId} initialMessages={data.messages} readOnly={participantPreview} blocked={Boolean(stagePrompt || inviteLookupOpen || reservationReview || stemReviewId || (nextStageReady && !promptedRounds.current.has(String(currentRound?._id))))} onAccessLost={setError} />
      <OriginalsContributionForm key={`${id}:${currentRound?._id}:${activeReservations[0]?._id || "none"}:${participantPreview}`} token={token} project={data.project} currentRound={currentRound} reservation={activeReservations[0]} latestReservation={ownReservations[0]} submittedReservation={ownReservations.find(item => ownSubmissions.some(sub => String(sub.reservationId) === String(item._id) && sub.state === "submitted" && String(sub.roundId) === String(currentRound?._id)))} assets={data.assets} submissions={data.submissions} viewerId={data.viewerId} canManage={canManage} readOnly={participantPreview} busy={busy} onBusyChange={setBusy} onRefresh={load} onReviewAssets={reviewStems} />

      {canManage && <details className="mt-4 rounded-xl border bg-white p-4"><summary className={`cursor-pointer ${heading}`}>Owner tools: next stage</summary><p className="mt-3 text-sm text-gray-600">{nextStageReady ? unusedRoundRemoved ? "The unused request has been removed. Choose the next recording part when you are ready." : "An approved contribution is ready. Choose the next instrument or production round when you are ready to close this round." : "Approve a contribution in the current round before opening the next one."}</p><button type="button" disabled={busy || !nextStageReady} onClick={showNextStage} className="mt-3 rounded bg-black px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Choose next round</button></details>}

      {canManage && <details id="project-review" tabIndex={-1} className="scroll-mt-6 mt-4 rounded-xl border bg-white p-4"><summary className={`cursor-pointer ${heading}`}>Owner tools: review submissions{pendingReviewCount > 0 && <span role="status" aria-label={`${pendingReviewCount} submissions awaiting review`} className="ml-2 inline-flex rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">{pendingReviewCount} awaiting review</span>}</summary>{reviewRefreshError && <p role="status" className="mt-2 text-xs text-amber-800">Could not refresh new submissions. Retrying…</p>}<section className="mt-6 rounded-xl border bg-white p-5">
        <div className="flex items-center justify-between gap-3"><h2 className={heading}>Submission review</h2>{currentRound && !["open", "reopened"].includes(currentRound.state) ? <button disabled={busy} onClick={() => act({ method: "post", url: `/rounds/${currentRound._id}/reopen`, data: { reason: "Reopened from admin preview" } }, "Round reopened; the seven-day clock starts with the first reservation")} className="rounded border px-3 py-2 text-sm">Reopen round</button> : null}</div>
        <div className="mt-4 space-y-5">{data.submissions.map((item) => {
          const value = review[item._id] || { selectionMode: "whole_take", selectedTakeId: item.takes?.[0]?._id || "", ranges: [{ startSeconds: "", endSeconds: "", note: "" }], note: "" };
          return <article key={item._id} className="rounded-lg border p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><b>{item.roleName}</b><span className="ml-2 text-xs text-gray-500">Revision {item.revision || 1}</span><span className="ml-2 text-xs text-gray-500">{item.songwritingChoice.replaceAll("_", " ")}</span></div><span className="rounded bg-gray-100 px-2 py-1 text-xs capitalize">{item.state}</span></div>
            <OriginalsTakePreviews token={token} takes={item.takes} assets={data.assets} backgroundTracks={originalReviewBackgroundTracks(item, recordingTracks, data.submissions)} />
            {recordingTracks.some(track => ['guide_track', 'demo'].includes(track.kind)) && <p className="mb-3 text-sm text-gray-600">The guide is included below with the approved parts and this submission. Adjust its volume, or untick it to hear the musicians on their own.</p>}
            <OriginalsLayeredPlayer token={token} tracks={playerTracks(item)} title={data.project.title} onTimeChange={(seconds) => setReviewField(item._id, "cursorSeconds", seconds.toFixed(2))} />
            {item.takes?.some(take => take.wetStemAssetId) && <details className="mt-3 text-sm"><summary className="cursor-pointer">Optional effects versions — reference for the mix</summary><OriginalsLayeredPlayer token={token} tracks={data.assets.filter(asset => item.takes.some(take => String(take.wetStemAssetId) === String(asset._id)))} /></details>}
            {item.notes && <p className="mt-3 whitespace-pre-wrap text-sm text-gray-600">{item.notes}</p>}
            <OriginalsRevisionControls token={token} submission={item} reservation={data.reservations.find(place => String(place._id) === String(item.reservationId))} currentRoundId={currentRound?._id} manager ownerId={data.project.ownerId} viewerId={data.viewerId} canModerate={canModerate} disabled={busy} onBusyChange={setBusy} onRefresh={load} />
            {item.previousVersions?.length > 0 && <details className="mt-3 rounded border p-3 text-sm"><summary className="cursor-pointer">Earlier submitted versions ({item.previousVersions.length})</summary>{item.previousVersions.map(version => <div key={version.revision} className="mt-2 border-t pt-2"><b>Revision {version.revision}</b><p>{version.takes?.map(take => take.label).join(", ") || "Production output"}</p>{version.notes && <p className="whitespace-pre-wrap">{version.notes}</p>}{version.revisionFeedback && <p className="mt-1 whitespace-pre-wrap text-gray-600">Revision feedback: {version.revisionFeedback}</p>}</div>)}</details>}
            {item.state === "submitted" ? <div className="mt-4 grid gap-3 md:grid-cols-2">
              <select disabled={item.category !== "contribution"} value={value.selectionMode} onChange={(event) => setReviewField(item._id, "selectionMode", event.target.value)} className="rounded border px-3 py-2 disabled:bg-gray-100"><option value="whole_take">Approve entire take/output</option>{item.category === "contribution" ? <option value="selected_ranges">Approve selected time ranges</option> : null}</select>
              {item.category === "contribution" ? <select aria-label={`Take to approve for ${item.roleName}`} value={value.selectedTakeId || item.takes?.[0]?._id || ""} onChange={(event) => { setReviewField(item._id, 'recordingAssetIds', undefined); setReviewField(item._id, "selectedTakeId", event.target.value); }} className="rounded border px-3 py-2">{item.takes.map((take) => <option key={take._id} value={take._id}>{take.label}</option>)}</select> : <div className="rounded bg-gray-50 px-3 py-2 text-sm capitalize">Complete {item.category} output</div>}
              {item.category === 'contribution' && <div className="md:col-span-2"><OriginalsRecordingFileSelection takes={item.takes.filter(take => String(take._id) === String(value.selectedTakeId || item.takes?.[0]?._id))} assets={data.assets} selectedIds={value.recordingAssetIds} disabled={busy} onChange={ids => setReviewField(item._id, 'recordingAssetIds', ids)} /></div>}
              {value.selectionMode === "selected_ranges" ? <div className="space-y-2 md:col-span-2">{value.ranges.map((range, rangeIndex) => <div key={rangeIndex} className="grid gap-2 rounded border p-2 md:grid-cols-[1fr_1fr_2fr_auto]"><input type="number" min="0" step="0.01" value={range.startSeconds} onChange={(event) => setRange(item._id, rangeIndex, { startSeconds: event.target.value })} placeholder={`Start${value.cursorSeconds ? ` · player ${value.cursorSeconds}` : ""}`} className="rounded border px-3 py-2" /><input type="number" min="0" step="0.01" value={range.endSeconds} onChange={(event) => setRange(item._id, rangeIndex, { endSeconds: event.target.value })} placeholder="End seconds" className="rounded border px-3 py-2" /><input value={range.note} onChange={(event) => setRange(item._id, rangeIndex, { note: event.target.value })} placeholder="Why this section?" className="rounded border px-3 py-2" /><button onClick={() => setReviewField(item._id, "ranges", value.ranges.filter((_, index) => index !== rangeIndex))} className="text-sm text-red-600">Remove</button></div>)}<button onClick={() => setReviewField(item._id, "ranges", [...value.ranges, { startSeconds: value.cursorSeconds || "", endSeconds: "", note: "" }])} className="rounded border px-3 py-2 text-sm">+ Add another range at player position</button></div> : null}
              <textarea value={value.note} onChange={(event) => setReviewField(item._id, "note", event.target.value)} placeholder="Decision note (required when rejecting)" className="rounded border px-3 py-2 md:col-span-2" />
              <button disabled={busy || String(item.roundId) !== String(currentRound?._id) || recordingWindows(item.roundId).length > 0 || item.revisionSession?.status === "editing" || item.revisionRequest?.status === "pending"} onClick={() => decideSubmission(item, "accept")} title={recordingWindows(item.roundId).length ? "Wait until every active recording slot has finished" : undefined} className="rounded bg-emerald-700 px-4 py-2 font-semibold text-white">Accept selection</button>{String(item.roundId) !== String(currentRound?._id) && <p className="text-sm text-gray-600 md:col-span-2">Earlier-round alternative: listen and compare here. If you prefer this take, TSC can arrange the replacement of the approved part.</p>}{recordingWindows(item.roundId).length > 0 && <p role="status" className="text-sm text-amber-800 md:col-span-2">Acceptance is locked until all active recording slots in this round have finished.</p>}<button disabled={busy || !value.note.trim() || item.revisionSession?.status === "editing" || item.revisionRequest?.status === "pending"} onClick={() => decideSubmission(item, "reject")} className="rounded bg-red-700 px-4 py-2 font-semibold text-white disabled:opacity-40">Reject and reopen slot</button>

            </div> : item.decisionNote ? <p className="mt-3 text-sm text-gray-600">Decision note: {item.decisionNote}</p> : null}
            {item.state === 'accepted' && item.category === 'contribution' && <><OriginalsRecordingFileSelection takes={recordingSelectionTakes(item)} assets={data.assets} selectedIds={value.recordingAssetIds ?? item.recordingAssetIds?.map(String)} disabled={busy} onChange={ids => setReviewField(item._id, 'recordingAssetIds', ids)} /><button type="button" disabled={busy || !value.recordingAssetIds?.length || item.revisionSession?.status === 'editing'} className="mt-3 rounded border px-3 py-2 text-sm disabled:opacity-40" onClick={() => act({ method: 'put', url: `/submissions/${item._id}/recording-files`, data: { recordingAssetIds: value.recordingAssetIds } }, 'Recording reference updated; all production files retained')}>Save recording reference files</button></>}
          </article>;
        })}{!data.submissions.length ? <p className="text-sm text-gray-500">No submissions yet.</p> : null}</div>
      </section></details>}

      <>{(canManage || (!participantPreview && latestCredits)) && <details className="mt-4 rounded-xl border bg-white p-4"><summary className={`cursor-pointer ${heading}`}>Credits and royalties</summary><section className="mt-6 rounded-xl border bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className={heading}>Credits and royalty confirmation</h2><p className="mt-1 text-sm text-gray-600">Calculated only from accepted contributions, the selected mix and selected master.</p></div>{canManage && <button disabled={busy} onClick={() => act({ method: "post", url: `/projects/${id}/credits` }, "New credit version calculated")} className="rounded bg-black px-4 py-2 text-sm font-semibold text-white">Calculate new version</button>}</div>
        {latestCredits ? <div className="mt-4 space-y-4"><div className="flex items-center justify-between"><b>Version {latestCredits.version}</b><span className="rounded bg-gray-100 px-2 py-1 text-xs capitalize">{latestCredits.state.replaceAll("_", " ")}</span></div><div className="grid gap-4 lg:grid-cols-2"><OriginalsMasterRoyaltySplit title="Master royalty pool for this credit version" shares={latestCredits.masterShares} roles={data.project.requestedRoles} columns={2} /><div><h3 className="text-sm font-semibold">Songwriting composition</h3><div className="mt-2 divide-y rounded border">{latestCredits.compositionShares.map((share, index) => <div key={`${share.role}-${index}`} className="flex justify-between p-2 text-sm"><span>{share.role}</span><b>{share.percent.toFixed(4).replace(/0+$/, "").replace(/\.$/, "")}%</b></div>)}</div></div></div><p className="text-xs text-gray-500">Confirmed by {latestCredits.confirmations.length} of {latestCredits.requiredMusicianIds.length} credited participants.</p>{latestCredits.state === "awaiting_confirmation" ? <div className="grid gap-3 md:grid-cols-[auto_1fr_auto]"><button disabled={busy} onClick={() => act({ method: "post", url: `/credit-versions/${latestCredits._id}/confirm` }, "Your credits are confirmed")} className="rounded border px-4 py-2 text-sm font-semibold">Confirm my credits</button>{canManage && canModerate && <><input value={creditOverrideReason} onChange={(event) => setCreditOverrideReason(event.target.value)} placeholder="Reason for TSC finalisation after response deadline" className="rounded border px-3 py-2" /><button disabled={busy || !creditOverrideReason.trim()} onClick={() => act({ method: "post", url: `/credit-versions/${latestCredits._id}/finalise`, data: { reason: creditOverrideReason } }, "Credits finalised by TSC")} className="rounded bg-amber-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">TSC finalise</button></>}</div> : canManage ? <button disabled={busy || data.project.state === "approved_master"} onClick={() => act({ method: "post", url: `/projects/${id}/complete` }, "Project completed with approved master")} className="rounded bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-40">Mark approved master complete</button> : null}</div> : <p className="mt-4 text-sm text-gray-500">No credit version calculated yet.</p>}
      </section></details>}</>

      <>{(canManage || (!participantPreview && ownSubmissions.length > 0)) && <details className="mt-4 rounded-xl border bg-white p-4"><summary className={`cursor-pointer ${heading}`}>Concerns and amendments</summary><section className="mt-6 rounded-xl border bg-white p-5"><h2 className={heading}>Concerns, remedies and retractions</h2><p className="mt-1 text-sm text-gray-600">A contributor states the reason first, giving the project an opportunity to resolve it. Retraction is confirmed only after that discussion.</p><div className="mt-3 grid gap-2 md:grid-cols-4"><select value={concern.submissionId} onChange={(e) => setConcern((value) => ({ ...value, submissionId: e.target.value }))} className="rounded border px-3 py-2"><option value="">Choose contribution</option>{data.submissions.filter((item) => ["submitted", "accepted"].includes(item.state)).map((item) => <option key={item._id} value={item._id}>{item.roleName} · revision {item.revision || 1}</option>)}</select><select value={concern.category} onChange={(e) => setConcern((value) => ({ ...value, category: e.target.value }))} className="rounded border px-3 py-2"><option value="lyrics">Lyrics</option><option value="creative_direction">Creative direction</option><option value="credit">Credit</option><option value="conduct">Conduct</option><option value="other">Other</option></select><input value={concern.reason} onChange={(e) => setConcern((value) => ({ ...value, reason: e.target.value }))} placeholder="Reason for considering retraction" className="rounded border px-3 py-2" /><button disabled={busy || !concern.submissionId || !concern.reason.trim()} onClick={openConcern} className="rounded border px-3 py-2 font-semibold disabled:opacity-40">Open concern</button></div><div className="mt-4 space-y-3">{(data.issues || []).map((issue) => <article key={issue._id} className="rounded border p-3"><div className="flex justify-between"><b className="capitalize">{issue.category.replaceAll("_", " ")}</b><span className="text-xs capitalize">{issue.state.replaceAll("_", " ")}</span></div><div className="mt-2 space-y-1">{issue.messages.map((message) => <p key={message._id} className="text-sm"><span className="font-semibold capitalize">{message.type.replaceAll("_", " ")}:</span> {message.body}</p>)}</div>{!["resolved", "retraction_confirmed", "cancelled"].includes(issue.state) ? <div className="mt-3"><input value={issueReplies[issue._id] || ""} onChange={(e) => setIssueReplies((current) => ({ ...current, [issue._id]: e.target.value }))} placeholder="Response, remedy or further amendment request" className="w-full rounded border px-3 py-2" /><div className="mt-2 flex flex-wrap gap-2"><button onClick={() => updateIssue(issue._id, "propose_remedy")} className="rounded border px-3 py-1 text-sm">Propose remedy</button><button onClick={() => updateIssue(issue._id, "request_amendments")} className="rounded border px-3 py-1 text-sm">Request further amendments</button><button onClick={() => updateIssue(issue._id, "resolve")} className="rounded bg-emerald-700 px-3 py-1 text-sm text-white">Resolved — remain involved</button><button onClick={() => updateIssue(issue._id, "confirm_retraction")} className="rounded bg-red-700 px-3 py-1 text-sm text-white">Confirm retraction</button></div></div> : null}</article>)}</div></section></details>}</>

      <>{(canManage || (!participantPreview && (hasParticipation || (data.futureReservations || []).some(item => String(item.musicianId) === String(data.viewerId) && item.state === "waiting")))) && <details id="project-extensions" tabIndex={-1} className="mt-4 rounded-xl border bg-white p-4"><summary className={`cursor-pointer ${heading}`}>Reservations and extensions</summary><section className="mt-6 rounded-xl border bg-white p-5"><h2 className={heading}>Reservations and extensions</h2><div className="mt-3 space-y-3">{(data.futureReservations || []).filter(item => item.state === "waiting" && String(item.musicianId) === String(data.viewerId)).map(item => <div key={item._id} className="rounded border p-3 text-sm"><b>{item.roleName}</b> · reserved for a future round<p className="mt-1 text-gray-600">No countdown yet. We will email when the round opens.</p><button type="button" disabled={busy} onClick={() => act({ method: "post", url: `/projects/${id}/role-reservations/${item._id}/release` }, "Advance place released")} className="mt-2 underline">Release advance reservation</button></div>)}{(canManage ? data.reservations : ownReservations).map((reservation) => <div key={reservation._id} className="rounded border p-3 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><span><b>{reservation.roleName}</b> · {reservation.state} · expires {dateTime(reservation.expiresAt)}</span>{String(reservation.musicianId) === String(data.viewerId) && reservation.state === "active" && <button type="button" disabled={busy} onClick={() => act({ method: "post", url: `/reservations/${reservation._id}/release` }, "Reservation released")} className="rounded border px-3 py-1">Release reservation</button>}{String(reservation.musicianId) === String(data.viewerId) && reservation.state === "active" && reservation.extensionCount < 3 ? <button disabled={busy} onClick={() => act({ method: "post", url: `/reservations/${reservation._id}/request-extension` }, "Extension requested") } className="rounded border px-3 py-1">Request extension</button> : null}</div>{canManage && reservation.extensionRequest?.status === "pending" ? <div className="mt-2 flex gap-2"><button onClick={() => act({ method: "post", url: `/reservations/${reservation._id}/grant-extension`, data: { hours: 12 } }, "12-hour extension granted")} className="rounded bg-black px-3 py-1 text-white">Grant 12h</button><button onClick={() => act({ method: "post", url: `/reservations/${reservation._id}/grant-extension`, data: { hours: 24 } }, "24-hour extension granted")} className="rounded bg-black px-3 py-1 text-white">Grant 24h</button></div> : null}</div>)}</div></section></details>}</>
    </div>
  );
};

export default OriginalProjectWorkspace;
