import ActMusicianTransfer from "../components/ActMusicianTransfer";
import ActVideoRevisionRequest from "../components/ActVideoRevisionRequest";
import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import { backendUrl } from "../App";
import { toast } from "react-toastify";
import CustomToast from "../components/CustomToast";
import ActSubmissionVideos from "../components/ActSubmissionVideos";
import { submissionVideos } from "../utils/actSubmissionVideos.js";

const getHeaders = () => {
  const token = localStorage.getItem("authToken") || localStorage.getItem("token") || "";
  return { "Cache-Control": "no-cache", Pragma: "no-cache", ...(token ? { Authorization: `Bearer ${token}`, token } : {}) };
};
const contactEmail = act => act?.bandLeaderEmail || act?.musicianEmail || "Not provided";
const createdDate = act => act?.createdAt ? new Date(act.createdAt).toLocaleDateString("en-GB") : "Not recorded";
const musicianPath = act => act?.musicianId ? `/musician/${encodeURIComponent(act.musicianId?._id || act.musicianId)}?review=1` : "";

export default function ActPreSubmissionsPage() {
  const [pendingActs, setPendingActs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedAct, setSelectedAct] = useState(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState("");
  const [activeVideoKey, setActiveVideoKey] = useState("");
  const [updatingSubmission, setUpdatingSubmission] = useState("");
  const [revisionAct, setRevisionAct] = useState(null);
  const [revisionsReady, setRevisionsReady] = useState(null);
  const [transfersReady, setTransfersReady] = useState(null);
  const [transferAct, setTransferAct] = useState(null);
  const modalRequest = useRef(0);
  const modalRef = useRef(null);

  const fetchPendingActs = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const response = await axios.get(`${backendUrl}/api/act-pre-submissions/pending?_cb=${Date.now()}`, {
        withCredentials: true, headers: getHeaders(),
      });
      if (!response.data?.success) throw new Error(response.data?.message || "Pending submissions could not be loaded.");
      setPendingActs((Array.isArray(response.data.subs) ? response.data.subs : [])
        .filter(act => String(act.status || "").trim().toLowerCase() === "pending"));
    } catch (error) {
      setLoadError(error?.response?.data?.message || error.message || "Pending submissions could not be loaded.");
    } finally {
      setLoading(false);
    }
  };

  const closeModal = () => {
    modalRequest.current += 1;
    setIsModalOpen(false);
    setSelectedId(null);
    setSelectedAct(null);
    setModalLoading(false);
    setModalError("");
    setActiveVideoKey("");
  };

  const openModal = async id => {
    const request = ++modalRequest.current;
    setIsModalOpen(true);
    setSelectedId(id);
    setSelectedAct(pendingActs.find(act => act._id === id) || null);
    setModalLoading(true);
    setModalError("");
    setActiveVideoKey("");
    try {
      const response = await axios.get(`${backendUrl}/api/act-pre-submissions/${id}?_cb=${Date.now()}`, {
        withCredentials: true, headers: getHeaders(),
      });
      if (request !== modalRequest.current) return;
      if (response.data?.success === false) throw new Error(response.data.message || "Submission could not be loaded.");
      const doc = response.data?.submission || response.data?.sub || response.data?.data || response.data?.presubmission || response.data;
      if (String(doc?._id) !== String(id)) throw new Error("The submission details could not be verified. Please try again.");
      setSelectedAct(doc);
    } catch (error) {
      if (request === modalRequest.current) setModalError(error?.response?.data?.message || error.message || "Submission could not be loaded.");
    } finally {
      if (request === modalRequest.current) setModalLoading(false);
    }
  };

  const updateStatus = async (id, action) => {
    if (updatingSubmission) return;
    setUpdatingSubmission(`${id}:${action}`);
    try {
      const endpoint = action === "approved" ? "approve" : "reject";
      const response = await axios.post(`${backendUrl}/api/act-pre-submissions/${endpoint}/${id}`, {}, {
        withCredentials: true, headers: getHeaders(),
      });
      if (!response.data?.success) throw new Error(response.data?.message || "The submission could not be updated.");
      toast(<CustomToast type="success" message={`Pre Submission ${action}`} />);
      setPendingActs(current => current.filter(act => act._id !== id));
      setActiveVideoKey("");
      if (String(selectedId) === String(id)) closeModal();
    } catch (error) {
      toast(<CustomToast type="error" message={error?.response?.data?.message || error.message || "Error updating submission status"} />);
    } finally {
      setUpdatingSubmission("");
    }
  };

  useEffect(() => {
    fetchPendingActs();
    axios.get(`${backendUrl}/api/act-pre-submissions/video-revision-capabilities`, { headers: getHeaders(), withCredentials: true })
      .then(response => { setRevisionsReady(response.data?.videoRevisions === true); setTransfersReady(response.data?.musicianTransfers === true); }).catch(() => { setRevisionsReady(false); setTransfersReady(false); });
  }, []);

  const openTransfer = act => { closeModal(); setTransferAct(act); };
  const transferred = (id, result) => {
    setPendingActs(current => current.map(act => String(act._id) === String(id) ? { ...act, musicianTransfer: result.musicianTransfer } : act));
    setTransferAct(null);
    toast(<CustomToast type="success" message={`Musician profile checked: ${result.addedVideoCount} missing videos added. Submission details saved for review.`} />);
  };
  const transferButton = act => <button type="button" disabled={!transfersReady || Boolean(updatingSubmission)} onClick={() => openTransfer(act)} className="rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-sm font-semibold text-sky-900 hover:bg-sky-100 disabled:opacity-40">Check &amp; transfer to musician profile</button>;
  const requestVideo = act => { closeModal(); setRevisionAct(act); };
  const revisionSent = (id, videoRevision) => {
    setPendingActs(current => current.map(act => String(act._id) === String(id) ? { ...act, videoRevision } : act));
    setRevisionAct(null);
    toast(<CustomToast type="success" message="Replacement video request emailed. The submission stays open." />);
  };
  const requestButton = act => <button type="button" disabled={!revisionsReady || Boolean(updatingSubmission)} onClick={() => requestVideo(act)}
    className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-40">
    {act?.videoRevision?.status === "awaiting" ? "Resend video request" : "Request new video link"}
  </button>;
  const revisionBadge = act => act?.videoRevision?.status === "awaiting"
    ? <p className="mt-2 text-xs font-semibold text-amber-800">Waiting for replacement video · requested {new Date(act.videoRevision.requestedAt).toLocaleDateString("en-GB")}</p>
    : act?.videoRevision?.status === "received"
      ? <p className="mt-2 text-xs font-semibold text-green-800">New videos received · {new Date(act.videoRevision.receivedAt).toLocaleDateString("en-GB")}</p> : null;

  useEffect(() => {
    if (!isModalOpen) return;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    modalRef.current?.querySelector("button")?.focus();
    const onKeyDown = event => {
      if (event.key === "Escape") closeModal();
      if (event.key !== "Tab") return;
      const controls = [...(modalRef.current?.querySelectorAll('button:not([disabled]), a[href], summary, iframe, video[controls], [tabindex="0"]') || [])];
      const first = controls[0];
      const last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.isConnected && previousFocus.focus();
    };
  }, [isModalOpen]);

  const actions = (id, disabled = false) => <div className="flex flex-wrap items-center gap-2">
    <button type="button" disabled={disabled || Boolean(updatingSubmission)} onClick={() => updateStatus(id, "approved")}
      className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-50">
      {updatingSubmission === `${id}:approved` ? "Approving…" : "Approve"}
    </button>
    <button type="button" disabled={disabled || Boolean(updatingSubmission)} onClick={() => updateStatus(id, "rejected")}
      className="rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
      {updatingSubmission === `${id}:rejected` ? "Rejecting…" : "Reject"}
    </button>
  </div>;

  return <div className="space-y-5">
    <header>
      <h2 className="text-xl font-bold text-slate-900">Review act pre-submissions</h2>
      <p className="mt-1 text-sm text-slate-600">Watch each act’s videos here, then review the details and approve or reject.</p>
      <p className="mt-1 text-xs text-slate-500">Photos are collected at the full act submission stage, after pre-approval.</p>
      {revisionsReady === false && <p className="mt-2 text-xs text-amber-800">Replacement-video emails are waiting for the server update. Refresh after deployment to enable “Request new video link”.</p>}
      {!loading && !loadError && <p className="mt-2 text-sm font-semibold text-slate-700">{pendingActs.length} pending {pendingActs.length === 1 ? "act" : "acts"}</p>}
    </header>
    {loadError && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
      <p>{loadError}</p><button type="button" onClick={fetchPendingActs} className="mt-2 font-semibold underline">Try again</button>
    </div>}
    {loading ? <div className="space-y-4" aria-label="Loading submissions">{[0, 1, 2].map(index => <div key={index} className="animate-pulse space-y-3 rounded-xl border bg-white p-4">
      <div className="h-5 w-48 rounded bg-slate-200" /><div className="h-36 rounded bg-slate-100" />
    </div>)}</div> : !loadError && !pendingActs.length ? <p className="rounded-xl border bg-white p-6 text-sm text-slate-600">No pending pre-submissions found.</p> : <div className="space-y-5">
      {pendingActs.map(act => <article key={act._id} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" aria-label={act.actName || "Act submission"}>
        <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4">
          <div><h3 className="font-semibold text-slate-900">{act.actName || "Unnamed act"}</h3><p className="mt-1 text-xs text-slate-500">{contactEmail(act)}</p>{revisionBadge(act)}{act.musicianTransfer?.checkedAt && <p className="mt-2 text-xs font-semibold text-green-800">Checked &amp; saved to musician profile</p>}</div>
          <p className="text-xs text-slate-500">Submitted {createdDate(act)} · {submissionVideos(act).length} {submissionVideos(act).length === 1 ? "video" : "videos"}</p>
        </div>
        <div className={`grid gap-4 p-4 ${submissionVideos(act).length === 1 ? "md:grid-cols-[minmax(0,420px)_minmax(0,1fr)]" : ""}`}>
          <ActSubmissionVideos act={act} scope={`list:${act._id}`} activeVideoKey={activeVideoKey} onPlay={setActiveVideoKey} />
          {(act.extraInfo || submissionVideos(act).length === 1) && <section className="min-w-0"><h4 className="mb-2 text-xs font-semibold text-slate-500">Notes from the act</h4><p className="line-clamp-6 text-sm leading-6 text-slate-600">{act.extraInfo || "No additional notes supplied."}</p></section>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={() => openModal(act._id)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100">Review details</button>{musicianPath(act) && <Link to={musicianPath(act)} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100">Musician profile<span className="sr-only"> (new tab)</span></Link>}</div>
          <div className="flex flex-wrap items-center gap-2">{transferButton(act)}{requestButton(act)}{actions(act._id)}</div>
        </div>
      </article>)}
    </div>}

    {transferAct && <ActMusicianTransfer act={transferAct} onClose={() => setTransferAct(null)} onSaved={transferred} />}
    {revisionAct && <ActVideoRevisionRequest act={revisionAct} onClose={() => setRevisionAct(null)} onSent={revisionSent} />}
    {isModalOpen && <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-3 sm:p-6" onMouseDown={event => { if (event.target === event.currentTarget) closeModal(); }}>
      <section ref={modalRef} role="dialog" aria-modal="true" aria-labelledby="act-review-title" className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-xl">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b px-4 py-3">
          <div className="min-w-0"><h2 id="act-review-title" className="truncate font-semibold text-slate-900">{selectedAct?.actName || "Act submission"}</h2><p className="mt-1 truncate text-xs text-slate-500">{contactEmail(selectedAct)}</p></div>
          <button type="button" onClick={closeModal} className="rounded-lg border px-3 py-2 text-sm hover:bg-slate-50">Close</button>
        </header>
        <div className="space-y-5 overflow-y-auto p-4">
          {modalLoading ? <div className="animate-pulse space-y-3" aria-label="Loading submission details"><div className="h-5 w-48 rounded bg-slate-200" /><div className="h-48 rounded bg-slate-100" /></div>
            : modalError ? <div role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800"><p>{modalError}</p><button type="button" onClick={() => openModal(selectedId)} className="mt-2 font-semibold underline">Try again</button></div>
            : selectedAct && <>
              <section><h3 className="mb-3 text-sm font-semibold text-slate-900">Submitted videos</h3><ActSubmissionVideos act={selectedAct} scope={`details:${selectedId}`} activeVideoKey={activeVideoKey} onPlay={setActiveVideoKey} /></section>
              <dl className="grid gap-3 rounded-lg bg-slate-50 p-4 text-sm sm:grid-cols-3">
                <div><dt className="text-xs text-slate-500">Submitted by</dt><dd className="mt-1 font-medium">{selectedAct.musicianName || "Not provided"}</dd></div>
                <div><dt className="text-xs text-slate-500">Band leader / manager</dt><dd className="mt-1 font-medium">{selectedAct.bandLeaderName || selectedAct.musicianName || "Not provided"}</dd></div>
                <div><dt className="text-xs text-slate-500">Submitted</dt><dd className="mt-1 font-medium">{createdDate(selectedAct)}</dd></div>
              </dl>
              <section><h3 className="mb-2 text-sm font-semibold text-slate-900">Notes from the act</h3><p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">{selectedAct.extraInfo || "No additional notes supplied."}</p></section>
              <details className="rounded-lg border border-slate-200"><summary className="cursor-pointer px-3 py-2 text-xs font-medium text-slate-500">Technical submission details</summary><pre className="max-h-64 overflow-auto border-t p-3 text-xs">{JSON.stringify(selectedAct, null, 2)}</pre></details>
            </>}
        </div>
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t bg-white px-4 py-3">
          <span className="text-xs text-slate-500">{selectedAct?.status === "pending" ? "Awaiting your decision" : selectedAct?.status || ""}</span>
          <div className="flex flex-wrap items-center gap-2">{selectedAct && !modalLoading && !modalError && <>{transferButton(selectedAct)}{requestButton(selectedAct)}</>}{actions(selectedId, modalLoading || Boolean(modalError) || !selectedAct || selectedAct.status !== "pending")}</div>
        </footer>
      </section>
    </div>}
  </div>;
}
