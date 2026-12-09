import React, { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { backendUrl } from "../App";
import CustomToast from "../components/CustomToast";
import { toast } from "react-toastify";
import { useNavigate } from "react-router-dom";
import { VideoSubmissionThumbnail, VideoThumbnailReview } from "../components/VideoSubmissionThumbnail";
import VideoSubmissionPreview from "../components/VideoSubmissionPreview";

const PILL = ({ status }) => {
  const normalized = String(status || "").toLowerCase();
  const base = "inline-block px-2 py-[2px] rounded text-xs font-semibold";

  const cls =
    normalized === "pending"
      ? "bg-yellow-100 text-yellow-800"
      : normalized === "approved, changes pending"
      ? "bg-indigo-100 text-indigo-800"
      : normalized === "approved"
      ? "bg-green-100 text-green-800"
      : normalized === "rejected"
      ? "bg-red-100 text-red-800"
      : "bg-gray-100 text-gray-700";

  return <span className={`${base} ${cls}`}>{status || "Unknown"}</span>;
};

const REVIEW_PILL = ({ needsReview }) => {
  if (!needsReview) return null;

  return (
    <span className="inline-block px-2 py-[2px] rounded text-xs font-semibold bg-orange-100 text-orange-800">
      Needs review
    </span>
  );
};

const AI_COPY_PILL = ({ bioRequired, taglineRequired }) => {
  if (!bioRequired && !taglineRequired) return null;
  const label = bioRequired && taglineRequired
    ? "AI bio + tagline – review needed"
    : taglineRequired
      ? "AI tagline – review needed"
      : "AI bio – review needed";
  return (
    <span className="mt-1 inline-block rounded bg-cyan-100 px-2 py-[2px] text-xs font-semibold text-cyan-800">
      {label}
    </span>
  );
};

const VIDEO_REVIEW_PILL = ({ count }) => {
  if (!count) {
    return <span className="text-xs text-gray-500">No unvetted videos</span>;
  }

  return (
    <span className="inline-block px-2 py-[2px] rounded text-xs font-semibold bg-fuchsia-100 text-fuchsia-800">
      Vet {count} {count === 1 ? "video" : "videos"}
    </span>
  );
};

const formatDateTime = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "—";

  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const getDisplayName = (m) =>
  m?.name || `${m?.firstName || ""} ${m?.lastName || ""}`.trim() || "Unnamed deputy";

const getTime = (value) => {
  if (!value) return 0;
  const d = new Date(value);
  return isNaN(d.getTime()) ? 0 : d.getTime();
};

const getNeedsReview = (m) => {
  if (!m?.profileLastEditedAt) return false;
  if (!m?.profileLastReviewedAt) return true;
  return new Date(m.profileLastEditedAt) > new Date(m.profileLastReviewedAt);
};

const getStatusRank = (status) => {
  const normalized = String(status || "").toLowerCase();
  if (normalized === "approved, changes pending") return 0;
  if (normalized === "pending") return 1;
  if (normalized === "approved") return 2;
  if (normalized === "rejected") return 3;
  return 4;
};

const requestedVideosStorageKey = "tsc:requested-profile-video-replacements";

const normaliseVideoUrl = (value = "") =>
  String(value || "").trim().replace(/\/$/, "").toLowerCase();

const profileVideoRequestId = (musician, video) =>
  JSON.stringify([musician._id, video.category, normaliseVideoUrl(video.url)]);


const getVideoEmbedUrl = (value = "") => {
  try {
    const url = new URL(String(value || "").trim());
    const host = url.hostname.replace(/^www\./, "").toLowerCase();

    if (host === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      return id ? `https://www.youtube-nocookie.com/embed/${id}` : "";
    }

    if (host === "youtube.com" || host.endsWith(".youtube.com")) {
      const parts = url.pathname.split("/").filter(Boolean);
      const id = url.searchParams.get("v") ||
        (["shorts", "embed"].includes(parts[0]) ? parts[1] : "");
      return id ? `https://www.youtube-nocookie.com/embed/${id}` : "";
    }

    if (host === "vimeo.com" || host.endsWith(".vimeo.com")) {
      const id = url.pathname.split("/").filter(Boolean).find((part) => /^\d+$/.test(part));
      return id ? `https://player.vimeo.com/video/${id}` : "";
    }
  } catch {
    return "";
  }

  return "";
};

const VideoPreview = ({ video }) => {
  const embedUrl = getVideoEmbedUrl(video?.url);

  return (
    <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
      {embedUrl ? (
        <iframe
          src={embedUrl}
          title={video?.title || "Submitted profile video"}
          className="aspect-video w-full bg-black"
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      ) : (
        <div className="flex aspect-video items-center justify-center bg-gray-100 px-4 text-center text-sm text-gray-600">
          Preview unavailable for this provider
        </div>
      )}
      <div className="p-3">
        <p className="text-sm font-semibold text-gray-900">
          {video?.title || (video?.category === "original" ? "Original video" : "Function-band video")}
        </p>
        <a
          href={video?.url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 block break-all text-xs text-blue-700 underline"
        >
          Open original video
        </a>
      </div>
    </div>
  );
};

const ModerateDeputies = ({ token }) => {
  const [rows, setRows] = useState([]);
  const [videoSubmissions, setVideoSubmissions] = useState([]);
  const [videoActionId, setVideoActionId] = useState("");
  const [vocalistsOnly, setVocalistsOnly] = useState(false);
  const [directVideoStage, setDirectVideoStage] = useState("review");
  const visibleVideoSubmissions = videoSubmissions.filter(item => (!vocalistsOnly || item.isVocalist) && (directVideoStage === "all" || (directVideoStage === "published" ? item.status === "published" : item.status !== "published" || item.thumbnailReviewStatus === "pending")));
  const [loading, setLoading] = useState(true);
  const [analysingId, setAnalysingId] = useState("");
  const [requestedProfileVideos, setRequestedProfileVideos] = useState(() => {
    try {
      return new Set(JSON.parse(window.localStorage.getItem(requestedVideosStorageKey) || "[]"));
    } catch {
      return new Set();
    }
  });
  const [socialActionKey, setSocialActionKey] = useState("");
  const [profileVideoRequestKey, setProfileVideoRequestKey] = useState("");
  const [replacementRequestsEnabled, setReplacementRequestsEnabled] = useState(false);
  const [generatingBioId, setGeneratingBioId] = useState("");
  const [bulkGeneratingBios, setBulkGeneratingBios] = useState(false);
  const [bulkBioProgress, setBulkBioProgress] = useState(null);
  const [bioBackfillConnectionLost, setBioBackfillConnectionLost] = useState(false);
  const [bioBackfillJobId, setBioBackfillJobId] = useState(
    () => window.localStorage.getItem("musicianBioBackfillJobId") || "",
  );

  const [sortField, setSortField] = useState("clientPriority");
  const [sortDirection, setSortDirection] = useState("desc");

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [updatedByUserFilter, setUpdatedByUserFilter] = useState("all");
  const [needsReviewFilter, setNeedsReviewFilter] = useState("all");
  const [videoReviewFilter, setVideoReviewFilter] = useState("all");
  const [aiBioReviewFilter, setAiBioReviewFilter] = useState("all");

  const navigate = useNavigate();

  const fetchQueue = useCallback(async (quiet = false) => {
    if (quiet !== true) setLoading(true);
    try {
      const url = `${backendUrl}/api/moderation/deputies/review-queue?all=true`;
      const res = await axios.get(url, { headers: { token } });
      setRows(res.data?.deputies || []);
    } catch (err) {
      console.error("❌ Failed to load deputies:", err);
      toast(<CustomToast type="error" message="Failed to load deputies" />);
    } finally {
      setLoading(false);
    }
  }, [token]);

  const socialHighlightAction = async (musician, post, action) => {
    setSocialActionKey(String(post._id));
    try {
      await axios.post(`${backendUrl}/api/musician/moderation/deputy/${musician._id}/social-highlights/${post._id}/${action}`, {}, { headers: { token, Authorization: `Bearer ${token}` } });
      toast(<CustomToast type="success" message={action === "import" ? "Video queued for import" : action === "vet" ? "Automatic video check queued" : "Highlight approved for the profile"} />);
      await fetchQueue(true);
    } catch (err) {
      toast(<CustomToast type="error" message={err.response?.data?.message || "Could not update this highlight"} />);
    } finally { setSocialActionKey(""); }
  };

  const hasSocialImports = rows.some(musician => (musician.socialHighlightPostLinks || []).some(post =>
    (post.url || post.mediaUrl) && post.visible !== false && post.moderationStatus !== "rejected" &&
    (["queued", "processing"].includes(post.vetting?.status) || (post.mediaType === "video" && post.moderationStatus !== "approved" && !post.vetting) || ["queued", "processing"].includes(post.importStatus) || (!post.importStatus && post.mediaType !== "video")),
  ));
  useEffect(() => {
    if (!hasSocialImports) return;
    const timer = setInterval(() => fetchQueue(true), 15000);
    return () => clearInterval(timer);
  }, [hasSocialImports, fetchQueue]);

  const fetchVideoSubmissions = useCallback(async () => {
    try {
      const res = await axios.get(`${backendUrl}/api/moderation/video-submissions?includePublished=true`, { headers: { token, Authorization: `Bearer ${token}` } });
      setVideoSubmissions(res.data?.submissions || []);
    } catch (err) {
      console.error("Failed to load direct video submissions", err);
    }
  }, [token]);

  const refreshDirectVideo = async (item) => {
    setVideoActionId(item._id);
    try {
      await axios.post(`${backendUrl}/api/musician/${item.musician?._id || item.musicianId?._id || item.musicianId}/video-submissions/${item._id}/refresh`, {}, { headers: { token, Authorization: `Bearer ${token}` } });
      await fetchVideoSubmissions();
    } catch (err) {
      toast(<CustomToast type="error" message={err.response?.data?.message || "Could not refresh checks"} />);
    } finally { setVideoActionId(""); }
  };

  const decideDirectVideo = async (item, decision) => {
    const reason = decision === "reject" ? window.prompt("What must be removed from the replacement video?", item.moderationReason || "Identifying text or branding must be removed") : "Final visual check completed";
    if (decision === "reject" && reason === null) return;
    setVideoActionId(item._id);
    try {
      await axios.patch(`${backendUrl}/api/moderation/video-submissions/${item._id}/review`, { decision, reason }, { headers: { token, Authorization: `Bearer ${token}` } });
      toast(<CustomToast type="success" message={decision === "approve" ? "Approved and sent for TSC YouTube publishing" : "Replacement requested"} />);
      await fetchVideoSubmissions();
    } catch (err) {
      toast(<CustomToast type="error" message={err.response?.data?.message || "Could not save video decision"} />);
      await fetchVideoSubmissions();
    } finally { setVideoActionId(""); }
  };

  const handleApproval = async (id, action) => {
    const endpoint = action === "approve" ? "approve-deputy" : "reject-deputy";

    try {
      const res = await axios.post(
        `${backendUrl}/api/musician/${endpoint}`,
        { id },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      toast(
        <CustomToast
          type="success"
          message={res.data.message || `Deputy ${action}d`}
        />
      );

      fetchQueue();
    } catch {
      toast(<CustomToast type="error" message={`Failed to ${action}`} />);
    }
  };

  const handleVideoAnalysis = async (id) => {
    setAnalysingId(id);
    try {
      const res = await axios.post(
        `${backendUrl}/api/moderation/deputy/${id}/videos/analyse`,
        {},
        { headers: { token, Authorization: `Bearer ${token}` } },
      );
      toast(<CustomToast type="success" message={res.data?.message || "Video checks started"} />);
      await fetchQueue();
    } catch (err) {
      toast(<CustomToast type="error" message={err.response?.data?.message || "Failed to start video checks"} />);
    } finally {
      setAnalysingId("");
    }
  };

  useEffect(() => {
    try {
      window.localStorage.setItem(requestedVideosStorageKey, JSON.stringify([...requestedProfileVideos]));
    } catch {
      // Successful requests can still be cleared from the current queue.
    }
  }, [requestedProfileVideos]);

  const requestProfileVideoReplacement = async (musician, video) => {
    const reason = window.prompt(
      "Why does this video need replacing? This will be included in the email to the musician.",
      "Please submit an unbranded video with no contact details, social handles, website address or full performer name visible.",
    );
    if (reason === null) return;

    const key = profileVideoRequestId(musician, video);
    setProfileVideoRequestKey(key);
    try {
      const res = await axios.post(
        `${backendUrl}/api/musician/moderation/deputy/${musician._id}/request-video-resubmission`,
        { category: video.category, url: video.url, reason: reason.trim() },
        { headers: { token, Authorization: `Bearer ${token}` } },
      );
      if (res.data?.success !== true) {
        throw new Error(res.data?.message || "Could not send replacement request");
      }
      setRequestedProfileVideos(current => new Set(current).add(key));
      toast(<CustomToast type="success" message={res.data?.message || "Replacement request sent"} />);
    } catch (err) {
      toast(<CustomToast type="error" message={err.response?.data?.message || err.message || "Could not send replacement request"} />);
    } finally {
      setProfileVideoRequestKey("");
    }
  };

  const handleGenerateBio = async (id) => {
    setGeneratingBioId(id);
    try {
      const res = await axios.post(
        `${backendUrl}/api/musician/moderation/deputy/${id}/generate-bio`,
        {},
        { headers: { token, Authorization: `Bearer ${token}` } },
      );
      toast(<CustomToast type="success" message={res.data?.message || "AI profile copy generated and flagged for review"} />);
      await fetchQueue();
    } catch (err) {
      toast(<CustomToast type="error" message={err.response?.data?.message || "Failed to generate profile copy"} />);
    } finally {
      setGeneratingBioId("");
    }
  };

  const handleBackfillBios = async () => {
    const confirmed = window.confirm(
      "Generate missing AI biographies and taglines from each musician’s profile information? Existing manually written biographies and taglines will be preserved.",
    );
    if (!confirmed) return;

    setBulkGeneratingBios(true);
    setBulkBioProgress({ processed: 0, generated: 0, skipped: 0, totalEligible: 0, status: "queued" });
    try {
      const res = await axios.post(
        `${backendUrl}/api/musician/moderation/bios/backfill/start`,
        {},
        { headers: { token, Authorization: `Bearer ${token}` } },
      );
      const job = res.data?.job;
      if (!job?._id) throw new Error("The background job did not start");
      window.localStorage.setItem("musicianBioBackfillJobId", job._id);
      setBioBackfillJobId(job._id);
      setBulkBioProgress(job);
      toast(<CustomToast type="success" message="Profile-copy generation is now running in the background. You can leave this page." />);
    } catch (err) {
      setBulkGeneratingBios(false);
      toast(
        <CustomToast
          type="error"
          message={err.response?.data?.message || err.message || "The profile-copy job could not be started"}
        />,
      );
    }
  };

  useEffect(() => {
    let cancelled = false;
    let timer;
    let consecutiveFailures = 0;

    const poll = async () => {
      let nextPollDelay = 3000;
      try {
        const endpoint = bioBackfillJobId
          ? `${backendUrl}/api/musician/moderation/bios/backfill/${bioBackfillJobId}`
          : `${backendUrl}/api/musician/moderation/bios/backfill/latest`;
        const res = await axios.get(endpoint, {
          headers: { token, Authorization: `Bearer ${token}` },
        });
        if (cancelled || !res.data?.job) return;
        consecutiveFailures = 0;
        setBioBackfillConnectionLost(false);
        const job = res.data.job;
        setBulkBioProgress(job);
        setBulkGeneratingBios(["queued", "running"].includes(job.status));
        if (job?._id && job._id !== bioBackfillJobId) {
          window.localStorage.setItem("musicianBioBackfillJobId", job._id);
          setBioBackfillJobId(job._id);
        }
        if (["completed", "failed", "cancelled"].includes(job.status)) {
          window.localStorage.removeItem("musicianBioBackfillJobId");
          if (job.status === "completed") await fetchQueue();
          return;
        }
      } catch {
        consecutiveFailures += 1;
        setBioBackfillConnectionLost(true);
        // A temporary DNS/network outage should not overwrite the last known
        // progress or imply that the persisted server-side job has stopped.
        nextPollDelay = Math.min(60000, 5000 * 2 ** Math.min(consecutiveFailures - 1, 4));
      }
      if (!cancelled) timer = window.setTimeout(poll, nextPollDelay);
    };

    poll();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [bioBackfillJobId, fetchQueue, token]);

  const filteredAndSorted = useMemo(() => {
    let result = [...rows];

    const q = searchTerm.trim().toLowerCase();

    if (q) {
      result = result.filter((m) => {
        const name = getDisplayName(m).toLowerCase();
        const email = String(m?.email || "").toLowerCase();
        return name.includes(q) || email.includes(q);
      });
    }

    if (statusFilter !== "all") {
      result = result.filter(
        (m) => String(m?.status || "").toLowerCase() === statusFilter.toLowerCase()
      );
    }

    if (updatedByUserFilter !== "all") {
      const wanted = updatedByUserFilter === "yes";
      result = result.filter((m) => Boolean(m?.profileUpdatedByUser) === wanted);
    }

    if (needsReviewFilter !== "all") {
      const wanted = needsReviewFilter === "yes";
      result = result.filter((m) => getNeedsReview(m) === wanted);
    }

    if (videoReviewFilter !== "all") {
      if (videoReviewFilter === "required") {
        result = result.filter((m) => Boolean(m?.needsVideoReview));
      } else if (videoReviewFilter === "complete") {
        result = result.filter(
          (m) => Number(m?.uploadedVideoCount || 0) > 0 && !m?.needsVideoReview
        );
      } else if (videoReviewFilter === "none") {
        result = result.filter((m) => Number(m?.uploadedVideoCount || 0) === 0);
      }
    }

    if (aiBioReviewFilter !== "all") {
      const wanted = aiBioReviewFilter === "required";
      result = result.filter(
        (m) =>
          Boolean(m?.aiBioReviewRequired || m?.aiTaglineReviewRequired) === wanted,
      );
    }

    result.sort((a, b) => {
      let aVal;
      let bVal;

      switch (sortField) {
        case "dateRegistered":
          aVal = getTime(a.dateRegistered);
          bVal = getTime(b.dateRegistered);
          break;
        case "profileLastEditedAt":
          aVal = getTime(a.profileLastEditedAt);
          bVal = getTime(b.profileLastEditedAt);
          break;
        case "profileLastReviewedAt":
          aVal = getTime(a.profileLastReviewedAt);
          bVal = getTime(b.profileLastReviewedAt);
          break;
        case "profileUpdatedByUser":
          aVal = a.profileUpdatedByUser ? 1 : 0;
          bVal = b.profileUpdatedByUser ? 1 : 0;
          break;
        case "status":
          aVal = getStatusRank(a.status);
          bVal = getStatusRank(b.status);
          break;
        case "needsReview":
          aVal = getNeedsReview(a) ? 1 : 0;
          bVal = getNeedsReview(b) ? 1 : 0;
          break;
        case "videoReview":
          aVal = Number(a.unvettedVideoCount || 0);
          bVal = Number(b.unvettedVideoCount || 0);
          break;
        case "clientPriority":
          aVal = Number(a.clientPriority || 0);
          bVal = Number(b.clientPriority || 0);
          break;
        default:
          aVal = getTime(a.profileLastEditedAt);
          bVal = getTime(b.profileLastEditedAt);
      }

      if (aVal < bVal) return sortDirection === "asc" ? -1 : 1;
      if (aVal > bVal) return sortDirection === "asc" ? 1 : -1;
      if (sortField === "clientPriority") {
        const videoDifference =
          Number(b.unvettedVideoCount || 0) - Number(a.unvettedVideoCount || 0);
        if (videoDifference) return videoDifference;
        return getTime(b.profileLastEditedAt) - getTime(a.profileLastEditedAt);
      }
      return 0;
    });

    return result;
  }, [
    rows,
    searchTerm,
    statusFilter,
    updatedByUserFilter,
    needsReviewFilter,
    videoReviewFilter,
    aiBioReviewFilter,
    sortField,
    sortDirection,
  ]);

  const uniqueStatuses = useMemo(() => {
    return [...new Set(rows.map((m) => m?.status).filter(Boolean))];
  }, [rows]);

  const profileVideoReviewRows = useMemo(() => {
    return rows
      .map((musician) => {
        const approvedUrls = new Set(
          [
            ...(musician?.tscApprovedFunctionBandVideoLinks || []),
            ...(musician?.tscApprovedOriginalBandVideoLinks || []),
          ]
            .map((video) => normaliseVideoUrl(video?.url))
            .filter(Boolean),
        );

        const videos = [
          ...(musician?.functionBandVideoLinks || []).map((video) => ({ ...video, category: "function" })),
          ...(musician?.originalBandVideoLinks || []).map((video) => ({ ...video, category: "original" })),
        ].filter(
          (video) =>
            normaliseVideoUrl(video?.url) &&
            !approvedUrls.has(normaliseVideoUrl(video?.url)) &&
            !requestedProfileVideos.has(profileVideoRequestId(musician, video)),
        );

        const posts = (musician?.socialHighlightPostLinks || []).filter(
          (post) =>
            (post?.url || (post?.mediaType === "video" && post?.mediaUrl)) && post?.visible !== false &&
            post?.moderationStatus !== "rejected" &&
            (post?.moderationStatus !== "approved" || (post?.mediaType !== "video" && post?.importStatus)),
        );

        return { musician, videos, posts };
      })
      .filter(({ videos, posts }) => videos.length > 0 || posts.length > 0)
      .sort((a, b) =>
        Number(b.musician?.clientPriority || 0) - Number(a.musician?.clientPriority || 0) ||
        getTime(b.musician?.profileLastEditedAt) - getTime(a.musician?.profileLastEditedAt) ||
        getDisplayName(a.musician).localeCompare(getDisplayName(b.musician)),
      );
  }, [rows, requestedProfileVideos]);

  useEffect(() => {
    fetchQueue();
    fetchVideoSubmissions();
  }, [fetchQueue, fetchVideoSubmissions]);

  useEffect(() => {
    let cancelled = false;
    axios
      .get(`${backendUrl}/api/musician/moderation/video-resubmission-capabilities`, {
        headers: { token, Authorization: `Bearer ${token}` },
      })
      .then((res) => {
        if (!cancelled) setReplacementRequestsEnabled(res.data?.customReason === true);
      })
      .catch(() => {
        if (!cancelled) setReplacementRequestsEnabled(false);
      });
    return () => { cancelled = true; };
  }, [token]);

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-4 gap-4 flex-wrap">
        <h1 className="text-xl font-bold">Moderate Deputies</h1>

        <div className="flex items-center gap-3 flex-wrap">
          {bulkBioProgress ? (
            <span className={`text-xs ${bulkBioProgress.status === "failed" || bioBackfillConnectionLost ? "font-semibold text-red-700" : "text-gray-500"}`}>
              {bioBackfillConnectionLost
                ? "Backend temporarily unreachable — last confirmed progress: "
                : bulkGeneratingBios
                  ? "Generating… "
                  : "Last run: "}
              {bulkBioProgress.generated} published, {bulkBioProgress.skipped} skipped
              {bulkBioProgress.failedCount
                ? ` (${bulkBioProgress.failedCount} profile-specific generation errors)`
                : ""}
              {bulkGeneratingBios && bulkBioProgress.totalEligible
                ? ` — ${bulkBioProgress.processed}/${bulkBioProgress.totalEligible} checked`
                : ""}
              {bulkBioProgress.currentMusicianName && bulkGeneratingBios && !bioBackfillConnectionLost
                ? ` — currently ${bulkBioProgress.currentMusicianName}`
                : ""}
              {bioBackfillConnectionLost ? " — reconnecting automatically" : ""}
              {bulkBioProgress.error ? ` — ${bulkBioProgress.error}` : ""}
            </span>
          ) : null}
          <button
            type="button"
            className="rounded bg-cyan-700 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
            disabled={bulkGeneratingBios}
            onClick={handleBackfillBios}
          >
            {bulkGeneratingBios
              ? "Generating missing bios and taglines…"
              : "Generate missing bios and taglines"}
          </button>
          <span className="text-sm text-gray-500">
            Showing {filteredAndSorted.length} of {rows.length}
          </span>
        </div>
      </div>

      {!loading && profileVideoReviewRows.length > 0 ? (
        <section className="mb-5 rounded-xl border border-fuchsia-200 bg-fuchsia-50 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-fuchsia-950">Profile media awaiting moderation</h2>
              <p className="mt-1 text-sm text-fuchsia-900">
                Social highlight videos are checked automatically. Clear clips publish; uncertain clips stay here with the reason. Checks use one-second visual samples and the complete audio for clips up to two minutes. Existing approvals stay in place. Other profile videos retain their review process.
              </p>
            </div>
            <span className="rounded-full bg-white px-3 py-1 text-sm font-semibold text-fuchsia-900">
              {profileVideoReviewRows.reduce((total, row) => total + row.videos.length + row.posts.length, 0)} items across {profileVideoReviewRows.length} profiles
            </span>
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            {profileVideoReviewRows.map(({ musician, videos, posts }) => (
              <article key={musician._id} className="rounded-xl border border-fuchsia-100 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-gray-950">{getDisplayName(musician)}</h3>
                    <p className="text-xs text-gray-500">{musician.email || "No email recorded"}</p>
                    {musician.clientPriorityStatus ? (
                      <span className={`mt-2 inline-block rounded px-2 py-1 text-[10px] font-bold uppercase ${musician.clientPriorityStatus === "presented" ? "bg-purple-100 text-purple-800" : "bg-blue-100 text-blue-800"}`}>
                        {musician.clientPriorityStatus === "presented" ? "Presented to clients — priority" : "Active applicant — priority"}
                      </span>
                    ) : null}
                  </div>
                  <a
                    href={`/musician/${musician.musicianSlug || musician._id}?review=1`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded bg-fuchsia-800 px-3 py-2 text-sm font-semibold text-white hover:bg-fuchsia-900"
                  >
                    Review and approve
                  </a>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {videos.map((video, index) => {
                    const requestKey = profileVideoRequestId(musician, video);
                    return (
                      <div key={video?._id || `${video?.url}-${index}`}>
                        <VideoPreview video={video} />
                        <button
                          type="button"
                          disabled={Boolean(profileVideoRequestKey) || !replacementRequestsEnabled}
                          onClick={() => requestProfileVideoReplacement(musician, video)}
                          className="mt-2 w-full rounded bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          {profileVideoRequestKey === requestKey ? "Sending request…" : replacementRequestsEnabled ? "Request clean replacement" : "Replacement requests temporarily paused"}
                        </button>
                      </div>
                    );
                  })}
                  {posts.map((post, index) => (
                    <div key={post?._id || `${post?.url}-${index}`} className="rounded-lg border border-pink-200 bg-pink-50 p-3">
                      <p className="text-sm font-semibold text-pink-950">{post?.title || `Social highlight ${index + 1}`}</p>
                      <p className="mt-1 text-xs text-pink-800">{post.moderationStatus === "approved" ? "Approved highlight" : "Social highlight awaiting approval"}</p>
                      {post.mediaType === "video" && /^https:\/\/res\.cloudinary\.com\//.test(post.mediaUrl || "") && <video src={post.mediaUrl} poster={post.thumbnailUrl || undefined} controls playsInline preload="none" className="mt-3 max-h-64 w-full rounded bg-black" />}
                      {post.importStatus && <p className="mt-2 text-xs font-semibold text-pink-900">{{ queued: "Queued for video import", processing: "Importing video…", ready: "Video imported", needs_file: "Original file needed" }[post.importStatus]}</p>}
                      {post.importError && <p className="mt-1 text-xs text-red-700">{post.importError}</p>}
                      {post.vetting && <div className="mt-2 rounded bg-white p-2 text-xs text-gray-800">
                        <p className="font-semibold">{{ queued: "Automatic check queued", processing: "Checking frames and audio…", approved: "Automatically approved", held: "Held for review", error: "Automatic check unavailable" }[post.vetting.status] || "Video check"}</p>
                        <p className="mt-1">{post.vetting.summary}</p>
                        {post.vetting.frameCount > 0 && <p className="mt-1 text-gray-500">{post.vetting.frameCount} frames · {Math.round(post.vetting.duration)}s · {post.vetting.audioChecked ? "complete audio checked" : "audio not checked"}</p>}
                        {(post.vetting.flags || []).map((flag, i) => <p key={i} className="mt-1 text-red-800">{Math.floor(flag.seconds / 60)}:{String(Math.floor(flag.seconds % 60)).padStart(2, "0")} — {flag.evidence}</p>)}
                      </div>}

                      <div className="mt-3 flex flex-wrap gap-2">
                        {post.mediaType !== "video" && <button type="button" disabled={socialActionKey === String(post._id) || ["queued", "processing"].includes(post.importStatus)} onClick={() => socialHighlightAction(musician, post, "import")} className="rounded border bg-white px-3 py-2 text-xs disabled:opacity-50">{post.importStatus === "needs_file" ? "Retry video import" : "Import video"}</button>}
                        {post.mediaType === "video" && post.moderationStatus !== "approved" && ["held", "error"].includes(post.vetting?.status) && <button type="button" disabled={socialActionKey === String(post._id)} onClick={() => socialHighlightAction(musician, post, "vet")} className="rounded border bg-white px-3 py-2 text-xs disabled:opacity-50">Recheck video</button>}
                        {post.mediaType === "video" && post.moderationStatus !== "approved" && <button type="button" disabled={socialActionKey === String(post._id)} onClick={() => socialHighlightAction(musician, post, "approve")} className="rounded bg-green-700 px-3 py-2 text-xs text-white disabled:opacity-50">{["held", "error"].includes(post.vetting?.status) ? "Approve after manual review" : "Approve highlight"}</button>}
                      </div>
                      {post.url && <a
                        href={post.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 block break-all text-xs text-blue-700 underline"
                      >
                        Open original post
                      </a>}
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {videoSubmissions.length ? (
        <section className="mb-5 rounded border border-fuchsia-200 bg-fuchsia-50 p-4">
          <h2 className="font-semibold text-fuchsia-950">Direct video review queue</h2>
          <p className="mt-1 text-xs text-fuchsia-900">Approved videos upload to TSC YouTube as unlisted with their bio, profile and band links, tags and thumbnail. To feature a high-calibre vocalist publicly, review the video and choose Public in YouTube Studio.</p>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={vocalistsOnly} onChange={event => setVocalistsOnly(event.target.checked)} />Vocalists only</label>
            <label className="flex items-center gap-2 text-sm">Show<select className="rounded border bg-white px-3 py-2" value={directVideoStage} onChange={event => setDirectVideoStage(event.target.value)}><option value="review">Awaiting review</option><option value="published">Uploaded to YouTube</option><option value="all">All videos</option></select></label>
            <span className="text-xs text-gray-600">{visibleVideoSubmissions.length} videos</span>
          </div>
          {!visibleVideoSubmissions.length && <p className="mt-3 text-sm text-gray-600">No videos match these filters.</p>}
          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            {visibleVideoSubmissions.map((item) => {
              const musician = item.musician || {};
              return <article key={item._id} className={`rounded border bg-white p-3 ${item.clientPriority ? "ring-2 ring-fuchsia-300" : ""}`}>
                <div className="flex items-start justify-between gap-3"><div><b>{[musician.firstName, musician.lastName].filter(Boolean).join(" ") || "Musician"}</b><p className="text-xs text-gray-500">{item.suppliedTitle || item.originalName}</p><p className="text-xs font-semibold text-gray-700">{item.musicianRole || "Musician"}</p>{item.clientPriorityStatus ? <span className={`mt-2 inline-block rounded px-2 py-1 text-[10px] font-bold uppercase ${item.clientPriorityStatus === "presented" ? "bg-purple-100 text-purple-800" : "bg-blue-100 text-blue-800"}`}>{item.clientPriorityStatus === "presented" ? "Presented to client — priority" : "Active applicant — priority"}</span> : null}</div><span className="rounded bg-gray-100 px-2 py-1 text-xs">{String(item.status).replaceAll("_", " ")}</span></div>
                <div className="mt-3 max-w-xs"><VideoSubmissionThumbnail musicianId={musician._id || item.musicianId?._id || item.musicianId} item={item} token={token} /></div>
                <VideoThumbnailReview musicianId={musician._id || item.musicianId?._id || item.musicianId} item={item} token={token} onChanged={updated => setVideoSubmissions(previous => previous.map(video => video._id === updated._id ? { ...video, ...updated } : video))} />
                <VideoSubmissionPreview item={item} className="mt-3 aspect-video w-full rounded bg-black" />
                <p className="mt-2 text-xs text-gray-700">{item.moderationReason}</p>
                {item.moderationFlags?.length ? <ul className="mt-2 list-disc pl-5 text-xs text-red-700">{item.moderationFlags.map((flag, index) => <li key={`${flag.type}-${index}`}>{flag.label}: {flag.evidence}</li>)}</ul> : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  {item.youtubeStudioUrl && <a href={item.youtubeStudioUrl} target="_blank" rel="noopener noreferrer" className="rounded bg-blue-700 px-3 py-1 text-xs text-white">{item.isVocalist && !musician.privateTestProfile ? "Review vocalist / make public in YouTube Studio" : "Open YouTube Studio"}</a>}
                  <button disabled={videoActionId === item._id} onClick={() => refreshDirectVideo(item)} className="rounded border px-3 py-1 text-xs disabled:opacity-40">Refresh checks</button>
                  {item.status !== "published" ? <><button disabled={videoActionId === item._id} onClick={() => decideDirectVideo(item, "approve")} className="rounded bg-green-700 px-3 py-1 text-xs text-white disabled:opacity-40">Approve and upload unlisted</button>
                  <button disabled={videoActionId === item._id} onClick={() => decideDirectVideo(item, "reject")} className="rounded bg-red-700 px-3 py-1 text-xs text-white disabled:opacity-40">Request clean version</button></> : null}
                </div>
              </article>;
            })}
          </div>
        </section>
      ) : null}

      <div className="bg-white border rounded p-4 mb-4">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-8 gap-3">
          <input
            type="text"
            placeholder="Search name or email"
            className="border rounded px-3 py-2 text-sm xl:col-span-2"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />

          <select
            className="border rounded px-3 py-2 text-sm"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All statuses</option>
            {uniqueStatuses.map((status) => (
              <option key={status} value={String(status).toLowerCase()}>
                {status}
              </option>
            ))}
          </select>

          <select
            className="border rounded px-3 py-2 text-sm"
            value={aiBioReviewFilter}
            onChange={(e) => setAiBioReviewFilter(e.target.value)}
          >
            <option value="all">AI copy review: all</option>
            <option value="required">AI copy review: required</option>
            <option value="complete">AI copy review: complete</option>
          </select>

          <select
            className="border rounded px-3 py-2 text-sm"
            value={updatedByUserFilter}
            onChange={(e) => setUpdatedByUserFilter(e.target.value)}
          >
            <option value="all">Updated by user: all</option>
            <option value="yes">Updated by user: yes</option>
            <option value="no">Updated by user: no</option>
          </select>

          <select
            className="border rounded px-3 py-2 text-sm"
            value={needsReviewFilter}
            onChange={(e) => setNeedsReviewFilter(e.target.value)}
          >
            <option value="all">Needs review: all</option>
            <option value="yes">Needs review: yes</option>
            <option value="no">Needs review: no</option>
          </select>

          <select
            className="border rounded px-3 py-2 text-sm"
            value={videoReviewFilter}
            onChange={(e) => setVideoReviewFilter(e.target.value)}
          >
            <option value="all">Video vetting: all</option>
            <option value="required">Video vetting: required</option>
            <option value="complete">Video vetting: complete</option>
            <option value="none">Video vetting: no videos</option>
          </select>

          <button
            type="button"
            className="border rounded px-3 py-2 text-sm bg-gray-50 hover:bg-gray-100"
            onClick={() => {
              setSearchTerm("");
              setStatusFilter("all");
              setUpdatedByUserFilter("all");
              setNeedsReviewFilter("all");
              setVideoReviewFilter("all");
              setAiBioReviewFilter("all");
              setSortField("clientPriority");
              setSortDirection("desc");
            }}
          >
            Reset
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 mt-3">
          <select
            className="border rounded px-3 py-2 text-sm"
            value={sortField}
            onChange={(e) => setSortField(e.target.value)}
          >
            <option value="clientPriority">Sort: Client priority</option>
            <option value="profileLastEditedAt">Sort: Last edited</option>
            <option value="profileLastReviewedAt">Sort: Last reviewed</option>
            <option value="dateRegistered">Sort: Date registered</option>
            <option value="profileUpdatedByUser">Sort: Updated by user</option>
            <option value="status">Sort: Status</option>
            <option value="needsReview">Sort: Needs review</option>
            <option value="videoReview">Sort: Unvetted videos</option>
          </select>

          <select
            className="border rounded px-3 py-2 text-sm"
            value={sortDirection}
            onChange={(e) => setSortDirection(e.target.value)}
          >
            <option value="desc">Descending</option>
            <option value="asc">Ascending</option>
          </select>
        </div>
      </div>

      {loading ? (
        <p>Loading...</p>
      ) : filteredAndSorted.length === 0 ? (
        <p>No deputies found.</p>
      ) : (
        <div className="overflow-x-auto bg-white border rounded">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 border-b">
              <tr className="text-left">
                <th className="px-4 py-3 font-semibold">Name</th>
                <th className="px-4 py-3 font-semibold">Email</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Review</th>
                <th className="px-4 py-3 font-semibold">Video checks</th>
                <th className="px-4 py-3 font-semibold">Registered</th>
                <th className="px-4 py-3 font-semibold">Last edited</th>
                <th className="px-4 py-3 font-semibold">Last reviewed</th>
                <th className="px-4 py-3 font-semibold">Updated by user</th>
                <th className="px-4 py-3 font-semibold">Actions</th>
              </tr>
            </thead>

           
                 <tbody>
  {filteredAndSorted.map((m) => {
    const needsReview = getNeedsReview(m);

    return (
      <tr
        key={m._id}
        className={`border-b last:border-b-0 align-top ${
          needsReview ? "bg-orange-50 hover:bg-orange-100" : "hover:bg-gray-50"
        }`}
      >
        <td className="px-4 py-3 font-medium">
  <a
    href={`/musician/${m.musicianSlug || m._id}?review=1`}
    target="_blank"
    rel="noopener noreferrer"
    className="text-blue-600 hover:underline"
  >
    {getDisplayName(m)}
  </a>
  {m.clientPriorityStatus ? (
    <div className={`mt-1 w-fit rounded px-2 py-1 text-[10px] font-bold uppercase ${m.clientPriorityStatus === "presented" ? "bg-purple-100 text-purple-800" : "bg-blue-100 text-blue-800"}`}>
      {m.clientPriorityStatus === "presented" ? "Presented to clients — priority" : "Active applicant — priority"}
    </div>
  ) : null}
</td>
        <td className="px-4 py-3 text-gray-600">{m.email || "—"}</td>
        <td className="px-4 py-3">
          <PILL status={m.status} />
        </td>
        <td className="px-4 py-3">
          <REVIEW_PILL needsReview={needsReview} />
          <AI_COPY_PILL
            bioRequired={Boolean(m.aiBioReviewRequired)}
            taglineRequired={Boolean(m.aiTaglineReviewRequired)}
          />
        </td>
        <td className="px-4 py-3">
          <VIDEO_REVIEW_PILL count={Number(m.unvettedVideoCount || 0)} />
          {Number(m.uploadedVideoCount || 0) > 0 && (
            <div className="mt-1 text-xs text-gray-500">
              {m.uploadedVideoCount} uploaded in total
            </div>
          )}
          {Number(m.videoModerationCounts?.processing || 0) > 0 && (
            <div className="mt-1 text-xs font-medium text-blue-700">{m.videoModerationCounts.processing} analysing</div>
          )}
          {Number(m.videoModerationCounts?.manual_required || 0) > 0 && (
            <div className="mt-1 text-xs font-medium text-amber-700">{m.videoModerationCounts.manual_required} manual review</div>
          )}
          {Number(m.moderationFlagCount || 0) > 0 && (
            <div className="mt-1 text-xs font-semibold text-red-700">{m.moderationFlagCount} possible contact/identity flags</div>
          )}
        </td>
        <td className="px-4 py-3 text-gray-600">
          {formatDateTime(m.dateRegistered)}
        </td>
        <td className="px-4 py-3 text-gray-600">
          {formatDateTime(m.profileLastEditedAt)}
        </td>
        <td className="px-4 py-3 text-gray-600">
          {formatDateTime(m.profileLastReviewedAt)}
        </td>
        <td className="px-4 py-3 text-gray-600">
          {m.profileUpdatedByUser ? "Yes" : "No"}
        </td>
        <td className="px-4 py-3">
          <div className="flex gap-2 flex-wrap">
            <button
              className="px-3 py-1 bg-blue-600 text-white rounded"
              onClick={() => navigate(`/moderate-deputy/edit/${m._id}`)}
            >
              View/Edit
            </button>

            <button
              className="px-3 py-1 bg-fuchsia-700 text-white rounded disabled:opacity-50"
              disabled={!Number(m.uploadedVideoCount || 0)}
              onClick={() => navigate(`/musician/${m.musicianSlug || m._id}?review=1`)}
            >
              Review videos
            </button>

            <button
              className="px-3 py-1 bg-purple-700 text-white rounded disabled:opacity-50"
              disabled={!Number(m.uploadedVideoCount || 0) || analysingId === m._id}
              onClick={() => handleVideoAnalysis(m._id)}
            >
              {analysingId === m._id ? "Starting…" : "Check videos"}
            </button>

            <button
              className="px-3 py-1 bg-cyan-700 text-white rounded disabled:opacity-50"
              disabled={generatingBioId === m._id}
              onClick={() => handleGenerateBio(m._id)}
            >
              {generatingBioId === m._id ? "Writing…" : "Generate profile copy"}
            </button>

            <button
              className="px-3 py-1 bg-green-600 text-white rounded"
              onClick={() => handleApproval(m._id, "approve")}
            >
              Approve
            </button>

            <button
              className="px-3 py-1 bg-red-600 text-white rounded"
              onClick={() => handleApproval(m._id, "reject")}
            >
              Reject
            </button>
          </div>
        </td>
      </tr>
    );
  })}
</tbody>
               
          </table>
        </div>
      )}
    </div>
  );
};

export default ModerateDeputies;
