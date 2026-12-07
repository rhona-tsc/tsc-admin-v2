import React, { useEffect, useState, useMemo } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import { assets } from "../assets/assets";
import { backendUrl } from "../App";
import GatekeeperModal from "./GatekeeperModal";
import { canAccessOriginalsPreview } from "../utils/originalsAccess";

const normalize = (s) => (s || "").toLowerCase().trim();
const isObjectId = (s) => /^[0-9a-fA-F]{24}$/.test(s || "");
const originalsFlag = import.meta.env.VITE_ORIGINALS_ENABLED;
const originalsEnabled =
  originalsFlag === undefined || String(originalsFlag).trim() === ""
    ? true
    : String(originalsFlag).toLowerCase() === "true";

const Sidebar = ({ userRole, firstName, userId, email, collapsed = false, onToggle }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const userFirstName = firstName;
  const userEmail = email;
  const [showGatekeeper, setShowGatekeeper] = useState(false);
  const [feedbackCount, setFeedbackCount] = useState(0);
  const [noticeCount, setNoticeCount] = useState(0);
  const [myDeputyStatus, setMyDeputyStatus] = useState(
    localStorage.getItem("myDeputyStatus") ||
      localStorage.getItem("deputyStatus") ||
      null
  );
  const [pendingDeputyCount, setPendingDeputyCount] = useState(0);
  const [pendingSongCount, setPendingSongCount] = useState(0);
  const [pendingActCount, setPendingActCount] = useState(0);
  const [actPreSubmissions, setActPreSubmissions] = useState(0);
  const isOriginalsAdmin = canAccessOriginalsPreview({ userId, email });
  const originalsAvailable = originalsEnabled || isOriginalsAdmin;

// 🔔 Tech issue modal
const [showTechModal, setShowTechModal] = useState(false);
const handleDeputyClick = (e, path) => {
  e?.preventDefault?.();

  // Allow Rhona to bypass the tech modal and go straight to the deputy page
  if (normalize(userId) === "693ac400ef2c3100595c0ed8" && path) {
    navigate(path, { state: { userRole, userFirstName } });
    return;
  }

  setShowTechModal(true);
};

  useEffect(() => {
    if (!showTechModal) return;
    const onKeyDown = (e) => e.key === "Escape" && setShowTechModal(false);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showTechModal]);

  const isAddOrEdit =
    location.pathname.startsWith("/add") ||
    location.pathname.startsWith("/edit");

  // ✅ derive a safe ObjectId once
  const musicianId = useMemo(() => {
    const fromProps = userId;
    const fromLS =
      localStorage.getItem("musicianId") || localStorage.getItem("userId");
    if (isObjectId(fromProps)) return fromProps;
    if (isObjectId(fromLS)) return fromLS;
    return null;
  }, [userId]);

  // ✅ single CTA helper (accepts id)
const getDeputyCTA = (status, id) => {
  const st = normalize(status);

  const hasExistingProfile =
    id &&
    ["approved", "approved, changes pending", "pending", "rejected", "in_progress"].includes(st);

  if (hasExistingProfile) {
    return {
      label:
        st === "approved, changes pending"
          ? "Update My Profile Submission"
          : "Update My Profile",
      path: `/edit-deputy/${id}`,
    };
  }

  return { label: "Join The Books", path: "/register-as-deputy" };
};

  


  // only fetch deputy if we actually have a valid id AND the user isn’t an agent
  useEffect(() => {
    if (!musicianId || normalize(userRole) === "agent") return;
    (async () => {
      try {
        const token = localStorage.getItem("token");
        const res = await axios.get(
          `${backendUrl}/api/moderation/deputy/${musicianId}`,
          {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            withCredentials: true,
          }
        );
        if (res.data?.success && res.data.deputy) {
          const status = (res.data.deputy.status || "").trim();
          setMyDeputyStatus(status);
          localStorage.setItem("myDeputyStatus", status);
          localStorage.setItem("deputyStatus", status);
        }
      } catch (error) {
        console.error("❌ Failed to fetch deputy:", error);
      }
    })();
  }, [musicianId, userRole]);

useEffect(() => {
  if (normalize(userRole) !== "agent") return;

  (async () => {
    try {
      const token = localStorage.getItem("token");

      const res = await axios.get(
        `${backendUrl}/api/act-pre-submissions/pending-count`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          withCredentials: true,
        }
      );

      // backend returns: { success: true, count }
      setActPreSubmissions(res.data?.count ?? 0);
    } catch (err) {
      console.error("Failed to fetch count:", err);
    }
  })();
}, [userRole]);

  const { label: deputyCtaLabel, path: deputyCtaPath } =
    getDeputyCTA(myDeputyStatus, musicianId);

  useEffect(() => {
    if (normalize(userRole) !== "agent") return;
    (async () => {
      try {
        const res = await axios.get(
          `${backendUrl}/api/moderation/acts/pending-count`
        );
        if (typeof res.data?.count === "number") {
          setPendingActCount(res.data.count);
        }
      } catch (err) {
        console.error("Failed to fetch act count:", err);
      }
    })();
  }, [userRole]);

  useEffect(() => {
    if (normalize(userRole) !== "agent") return;
    (async () => {
      try {
        const res = await axios.get(
          `${backendUrl}/api/moderation/deputies/pending-count`
        );
        if (res.data?.success) {
          setPendingDeputyCount(res.data.count || 0);
        }
      } catch (err) {
        console.error("Failed to fetch deputy count:", err);
      }
    })();
  }, [userRole]);

  useEffect(() => {
    if (normalize(userRole) !== "agent") return;
    (async () => {
      try {
        const res = await axios.get(
          `${backendUrl}/api/moderation/songs/pending-count`
        );
        if (res.data?.success) {
          setPendingSongCount(res.data.count || 0);
        }
      } catch (err) {
        console.error("Failed to fetch song count:", err);
      }
    })();
  }, [userRole]);

  useEffect(() => {
    if (normalize(userRole) !== "agent") return;
    (async () => {
      try {
        const fb = await axios.get(`${backendUrl}/api/feedback/unread-count`);
        const nb = await axios.get(`${backendUrl}/api/noticeboard/new-count`);
        setFeedbackCount(fb.data.count || 0);
        setNoticeCount(nb.data.count || 0);
      } catch (err) {
        console.error("Failed to fetch badge counts:", err);
      }
    })();
  }, [userRole]);

  const handleSubmitActClick = (e) => {
    e.preventDefault();
    if (normalize(userRole) === "agent") {
      navigate("/add-act-2", { state: { userRole } });
      return;
    }
    setShowGatekeeper(true);
  };

  console.log("SIDEBAR props:", { userFirstName, userEmail, userId, musicianId });

  return (
<div className={`${collapsed ? "w-16" : "w-[18%] min-w-[210px]"} relative sticky top-0 h-screen flex-shrink-0 overflow-y-auto border-r border-gray-200 bg-white transition-[width] duration-200`}>
      <button type="button" onClick={onToggle} className="sticky top-2 z-20 ml-auto mr-2 grid h-8 w-8 place-items-center rounded-md border border-gray-200 bg-white text-gray-600 shadow-sm hover:bg-gray-50" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>{collapsed ? "›" : "‹"}</button>
      <div className={`flex flex-col gap-3 pb-6 pt-3 text-[15px] rounded-md ${collapsed ? "px-2 [&_p]:hidden" : "pl-[12%]"}`}>
 {/* Deputy CTA */}
        <NavLink
          className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
          to={deputyCtaPath}
          state={{ userRole, userFirstName }}
        >
          <img className="w-5 h-5" src={assets.deputy_icon} alt="" />
          <p className={`${collapsed ? "hidden" : "hidden md:block"} text-white`}>{deputyCtaLabel}</p>
        </NavLink>



        <button
          onClick={handleSubmitActClick}
          className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l text-left"
        >
          <img className="w-5 h-5" src={assets.add_icon} alt="" />
          <p className="hidden md:block text-white">Submit Act</p>
        </button>

        <NavLink
          className="flex items-center gap-3  bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
          to="/list"
          state={{ userRole }}
        >
          <img className="w-5 h-5" src={assets.your_acts_icon} alt="" />
          <p className="hidden md:block  text-white">Your Acts</p>
        </NavLink>

        <NavLink
          className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
          to="/bookings"
          state={{ userRole }}
        >
          <img className="w-5 h-5" src={assets.order_icon} alt="" />
          <p className="hidden md:block  text-white">Bookings</p>
        </NavLink>

        <NavLink
          className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
          to="/deputy-jobs"
          state={{ userRole }}
        >
          <img className="w-5 h-5" src={assets.deputy_icon} alt="" />
          <p className="hidden md:block text-white">Deputy Job Board</p>
        </NavLink>

   

        <NavLink
          className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
          to="/security"
          state={{ userRole }}
        >
          <img className="w-5 h-5" src={assets.security_icon} alt="" />
          <p className="hidden md:block text-white">Security</p>
        </NavLink>

        <NavLink
          className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l text-white"
          to="/email-preferences"
        >
          <span className="grid h-5 w-5 shrink-0 place-items-center" aria-hidden="true">✉</span>
          <p className="hidden md:block text-white">Email preferences</p>
        </NavLink>

        {originalsAvailable ? (
          <>
            <NavLink className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l" to="/originals/new">
              <span className="grid h-5 w-5 place-items-center rounded bg-white text-xs font-bold text-black">O+</span>
              <p className="hidden md:block text-white">List an Originals Project</p>
            </NavLink>
            <NavLink className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l" to="/originals">
              <span className="grid h-5 w-5 place-items-center rounded bg-white text-xs font-bold text-black">O</span>
              <p className="hidden md:block text-white">Originals Projects</p>
            </NavLink>
            <NavLink className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l" to="/originals/mine">
              <span className="grid h-5 w-5 place-items-center rounded bg-white text-xs font-bold text-black">MY</span>
              <p className="hidden md:block text-white">My Original Projects</p>
            </NavLink>
          </>
        ) : null}

       

        {normalize(userRole) === "agent" && (
          <>

            <NavLink
              className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
              to="/regular-deputies"
            >
              <span className="grid h-5 w-5 place-items-center rounded bg-white text-xs font-bold text-black">RD</span>
              <p className="hidden md:block text-white">Regular Deputies</p>
            </NavLink>
            <NavLink className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l" to="/deputy-recruitment/band-salsa/review">
              <span className="grid h-5 w-5 place-items-center rounded bg-white text-xs font-bold text-black">BS</span>
              <p className="hidden md:block text-white">Band Salsa Applications</p>
            </NavLink>

               <NavLink
          className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
          to="/enquiry-board"
          state={{ userRole }}
        >
          <img
            className="w-5 h-5"
            src={assets.enquiry_board_icon}
            alt="Enquiry Board"
          />
          <p className="hidden md:block text-white">Enquiry Board</p>
        </NavLink>

       <NavLink
          className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
          to="/payment-tracker"
          state={{ userRole }}
        >
          <img className="w-5 h-5" src={assets.payment_icon} alt="" />
          <p className="hidden md:block text-white">Payment Tracker</p>
        </NavLink>

                <NavLink
          className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
          to="/messages"
          state={{ userRole }}
        >
          <img
            className="w-5 h-5"
            src={assets.moderate_icon}
            alt="Messages"
          />
          <p className="hidden md:block text-white">Messages</p>
        </NavLink>

            <NavLink
              className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
              to="/booking-board"
              state={{ userRole }}
            >
              <img
                className="w-5 h-5"
                src={assets.booking_board}
                alt="Booking Board"
              />
              <p className="hidden md:block text-white">Booking Board</p>
            </NavLink>

            <NavLink
              className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
              to="/booking-stories"
              state={{ userRole }}
            >
              <span className="grid h-5 w-5 place-items-center rounded bg-white text-xs font-bold text-black">S</span>
              <p className="hidden md:block text-white">Booking Stories</p>
            </NavLink>

            <NavLink
              className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
              to="/venues"
              state={{ userRole }}
            >
              <span className="grid h-5 w-5 place-items-center rounded bg-white text-xs font-bold text-black">V</span>
              <p className="hidden md:block text-white">Venue Black Book</p>
            </NavLink>

            <NavLink
              className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
              to="/automations"
              state={{ userRole }}
            >
              <span className="grid h-5 w-5 place-items-center rounded bg-white text-xs font-bold text-black">A</span>
              <p className="hidden md:block text-white">Automations</p>
            </NavLink>

            <NavLink
              className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
              to="/seo-keywords"
              state={{ userRole }}
            >
              <span className="grid h-5 w-5 place-items-center rounded bg-white text-xs font-bold text-black">S</span>
              <p className="hidden md:block text-white">SEO &amp; AI Visibility</p>
            </NavLink>

            <NavLink
              className="relative flex items-center justify-between bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
              to="/moderate"
              state={{ userRole }}
            >
              <div className="flex items-center gap-3">
                <img className="w-5 h-5" src={assets.moderate_icon} alt="" />
                <p className="hidden md:block text-white">Moderate Acts</p>
              </div>
              {pendingActCount > 0 && (
                <span className="absolute right-2 top-1/2 -translate-y-1/2 bg-[#ff6667] text-white text-xs font-semibold px-2 py-0.5 rounded-full border border-white">
                  {pendingActCount}
                </span>
              )}
            </NavLink>

            <NavLink
              className="relative flex items-center justify-between bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
              to="/moderate-deputies"
              state={{ userRole }}
            >
              <div className="flex items-center gap-3">
                <img className="w-5 h-5" src={assets.deputy_icon} alt="" />
                <p className="hidden md:block text-white">Moderate Deputies</p>
              </div>
              {pendingDeputyCount > 0 && (
                <span className="absolute right-2 top-1/2 -translate-y-1/2 bg-[#ff6667] text-white text-xs font-semibold px-2 py-0.5 rounded-full border border-white">
                  {pendingDeputyCount}
                </span>
              )}
            </NavLink>

            <NavLink
              className="relative flex items-center justify-between bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
              to="/moderate-songs"
              state={{ userRole }}
            >
              <div className="flex items-center gap-3">
                <img className="w-5 h-5" src={assets.moderate_icon} alt="" />
                <p className="hidden md:block text-white">Moderate Songs</p>
              </div>
              {pendingSongCount > 0 && (
                <span className="absolute right-2 top-1/2 -translate-y-1/2 bg-[#ff6667] text-white text-xs font-semibold px-2 py-0.5 rounded-full border border-white">
                  {pendingSongCount}
                </span>
              )}
            </NavLink>

            {originalsAvailable && isOriginalsAdmin ? (
              <>
              <NavLink
                className="relative flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
                to="/originals/moderation"
              >
                <span className="grid h-5 w-5 place-items-center rounded bg-white text-xs font-bold text-black">O</span>
                <p className="hidden md:block text-white">Moderate Originals</p>
              </NavLink>
              <NavLink
                className="relative flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
                to="/originals/readiness"
              >
                <span className="grid h-5 w-5 place-items-center rounded bg-white text-xs font-bold text-black">✓</span>
                <p className="hidden md:block text-white">Originals Readiness</p>
              </NavLink>
              </>
            ) : null}

            <NavLink
              className="relative flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
              to="/noticeboard"
              state={{ userRole }}
            >
              <div className="flex items-center gap-3">
                <img
                  className="w-5 h-5"
                  src={assets.moderate_icon}
                  alt="Noticeboard"
                />
                <p className="hidden md:block text-white">Noticeboard</p>
              </div>
              {noticeCount > 0 && (
                <span className="absolute right-2 top-1/2 -translate-y-1/2 bg-[#ff6667] text-white text-xs font-semibold px-2 py-0.5 rounded-full border border-white">
                  {noticeCount}
                </span>
              )}
            </NavLink>

            <NavLink
              className="relative flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
              to="/feedback"
              state={{ userRole }}
            >
              <div>
                <img
                  className="w-5 h-5"
                  src={assets.moderate_icon}
                  alt="Feedback"
                />
                <p className="hidden md:block text-white">Feedback & reviews</p>
              </div>
              {feedbackCount > 0 && (
                <span className="absolute right-2 top-1/2 -translate-y-1/2 bg-[#ff6667] text-white text-xs font-semibold px-2 py-0.5 rounded-full border border-white">
                  {feedbackCount}
                </span>
              )}
            </NavLink>

            <NavLink
              className="relative flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
              to="/act-pre-submissions"
              state={{ userRole }}
            >
              <div className="flex items-center gap-3">
                <img
                  className="w-5 h-5"
                  src={assets.actPreSubmissions_icon}
                  alt="Act Pre-Submissions"
                />
                <p className="hidden md:block text-white">Act Pre-Submissions</p>
              </div>
              {actPreSubmissions > 0 && (
                <span className="absolute right-2 top-1/2 -translate-y-1/2 bg-[#ff6667] text-white text-xs font-semibold px-2 py-0.5 rounded-full border border-white">
                  {actPreSubmissions}
                </span>
              )}
            </NavLink>

            <NavLink
              className="relative flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
              to="/agent-dashboard"
              state={{ userRole }}
            >
              <div className="flex items-center gap-3">
                <img
                  className="w-5 h-5"
                  src={assets.moderate_icon}
                  alt="Agent Dashboard"
                />
                <p className="hidden md:block text-white">Agent Dashboard</p>
              </div>
            </NavLink>

            <NavLink
              className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
              to="/trash"
              state={{ userRole }}
            >
              <img className="w-5 h-5" src={assets.bin_icon} alt="" />
              <p className="hidden md:block text-white">Trash</p>
            </NavLink>
      
   <NavLink  className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
          to="/finance-command-centre"><p className="hidden md:block text-white">Finance Command Center</p></NavLink>
          <NavLink  className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
          to="/finance"><p className="hidden md:block text-white">Dashboard</p></NavLink>
          <NavLink  className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
          to="/finance/accounts"><p className="hidden md:block text-white">Accounts</p></NavLink>
          <NavLink className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
          to="/finance/musician-payments"><p className="hidden md:block text-white">Musician payments</p></NavLink>
          <NavLink  className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
          to="/finance/transactions"><p className="hidden md:block text-white">Transactions</p></NavLink>
          <NavLink  className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
          to="/finance/forecast-events"><p className="hidden md:block text-white">Forecast Events</p></NavLink>
          <NavLink  className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
          to="/finance/reconciliation"><p className="hidden md:block text-white">Reconciliation</p></NavLink>
          <NavLink  className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
          to="/finance/recurring-rules"><p className="hidden md:block text-white">Recurring Rules</p></NavLink>
          <NavLink  className="flex items-center gap-3 bg-black hover:bg-[#ff6667] border border-gray-300 border-r-0 px-3 py-2 rounded-l"
          to="/finance/transactions/import"><p className="hidden md:block text-white">Import CSV</p></NavLink>
              </>
        )}
        
      </div>

      <GatekeeperModal
        isOpen={showGatekeeper}
        onClose={() => setShowGatekeeper(false)}
        userFirstName={userFirstName}
        userEmail={userEmail}
        userId={userId}
        musicianId={musicianId}
      />

      {showTechModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tech-issue-title"
        >
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setShowTechModal(false)}
          />
          {/* Dialog */}
          <div className="relative z-10 w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 id="tech-issue-title" className="text-lg font-semibold mb-2">
              Heads up
            </h3>
            <p className="text-sm text-gray-600">
              Sorry — we’re having some technical issues right now. We’ll email
              you when it’s fixed.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                className="px-4 py-2 rounded bg-gray-100 hover:bg-gray-200"
                onClick={() => setShowTechModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Sidebar;
