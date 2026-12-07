import ActVideoResubmission from "./pages/ActVideoResubmission";
import React, { useEffect, useMemo, useState } from "react";
import EmailPreferences from "./pages/EmailPreferences";
import Navbar from "./components/Navbar";
import Sidebar from "./components/Sidebar";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import List from "./pages/List";
import MusicianDashboard from "./pages/MusicianDashboard";
import Orders from "./pages/Bookings";
import Login from "./components/Login";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { jwtDecode } from "jwt-decode";
import Moderate from "./pages/Moderate";
import RegisterAsDeputy from "./pages/RegisterAsDeputy";
import DeputyRecruitment, { DeputyRecruitmentReview } from "./pages/DeputyRecruitment";
import EditAct2StepperForm from "./components/EditAct2StepperForm";
import ModerateDeputies from "./pages/ModerateDeputies";
import CreateBooking from "./pages/CreateBooking";
import PendingSongsModeration from "./pages/PendingSongsModeration";
import AddAct2 from "./components/AddAct2StepperForm";
import Modal from "react-modal";
import DeputyForm from "./components/DeputyForm";
import TrashedActs from "./components/TrashedActs";
import Security from "./pages/Security";
import BookingBoard from "./pages/BookingBoard";
import EnquiryBoard from "./pages/EnquiryBoard";
import ActPreSubmissionsPage from "./pages/ActPreSubmissionsPage";
import AgentDashboard from "./pages/AgentDashboard";
import Feedback from './pages/Feedback';
import SetPassword from "./pages/SetPassword";
import ResetPassword from "./pages/ResetPassword";
import Messages from "./pages/Messages";
import Musician from "./pages/Musician";
import DeputyJobs from "./pages/DeputyJobs";
import CreateDeputyJob from "./pages/CreateDeputyJob";
import PayoutSettings from "./pages/PayoutSettings";
import DeputyJobDetail from "./pages/DeputyJobDetail";
import ManageDeputyApplications from "./pages/DeputyJobApplications";
import FinanceDashboard from "./pages/FinanceDashboard";
import FinanceAccounts from "./pages/FinanceAccounts";
import FinanceTransactions from "./pages/FinanceTransactions";
import FinanceReconciliation from "./pages/FinanceReconciliation";
import FinanceForecastEvents from "./pages/FinanceForecastEvents";
import RecurringForecastRules from "./pages/RecurringForecastRules";
import FinanceTransactionImport from "./pages/FinanceTransactionImport";
import FinanceVatForecast from "./pages/FinanceVatForecast";
import FinanceCorporationTaxForecast from "./pages/FinanceCorporationTaxForecast";
import StripeConnectReturn from "./pages/StripeConnectReturn";
import FinanceCommandCentre from "./pages/FinanceCommandCentre";
import MusicianPayments from "./pages/MusicianPayments";
import BandPaymentTerms from './pages/BandPaymentTerms';
import Noticeboard from "./pages/Noticeboard";
import PaymentTracker from "./pages/PaymentTracker";
import Automations from "./pages/Automations";
import ListOriginalProject from "./pages/ListOriginalProject";
import OriginalProjects from "./pages/OriginalProjects";
import MyOriginalProjects from "./pages/MyOriginalProjects";
import ModerateOriginals from "./pages/ModerateOriginals";
import OriginalProjectWorkspace from "./pages/OriginalProjectWorkspace";
import OriginalsPublicPreview from './pages/OriginalsPublicPreview';
import OriginalsReadiness from "./pages/OriginalsReadiness";
import OriginalsOwnerAgreement from "./pages/OriginalsOwnerAgreement";
import RegularDeputies from "./pages/RegularDeputies";
import RegularDeputyDetails from "./pages/RegularDeputyDetails";
import MyDeputyApplications from "./pages/MyDeputyApplications";
import VenueBlackBook from "./pages/VenueBlackBook";
import BookingStories from './pages/BookingStories';
import SeoKeywordTracker from "./pages/SeoKeywordTracker";
import { loginPathFor, loginReturnPath } from "./utils/loginReturnPath";
import { storedSessionToken } from "./utils/sessionToken";
import { canAccessOriginalsPreview } from "./utils/originalsAccess";

export const backendUrl =
  import.meta.env.VITE_BACKEND_URL || "https://tsc-backend-v2.onrender.com";

if (!import.meta.env.VITE_BACKEND_URL) {
  console.warn("VITE_BACKEND_URL missing; using default:", backendUrl);
}

export const currency = "£";
const originalsFlag = import.meta.env.VITE_ORIGINALS_ENABLED;
const originalsEnabled =
  originalsFlag === undefined || String(originalsFlag).trim() === ""
    ? true
    : String(originalsFlag).toLowerCase() === "true";

function parseToken(t) {
  if (!t) return {};
  try {
    const d = jwtDecode(t);
    const rawId = d?.userId || d?.id || d?._id || "";
    const isOid = /^[0-9a-fA-F]{24}$/.test(rawId);

    const user = {
      firstName: d?.firstName || "",
      lastName: d?.lastName || "",
      email: d?.email || "",
      phone: d?.phone || "",
      userId: isOid ? rawId : "",
      userRole: d?.role || "",
      password: d?.password || "",
    };

    if (d?.id === "68123dcda79759339808b578") {
      user.userRole = "agent";
    }

    return user;
  } catch {
    return {};
  }
}

const RequireAuth = ({ children }) => {
  const location = useLocation();
  const token = storedSessionToken();

  if (!token) {
    return (
      <Navigate
        to={loginPathFor(location)}
        replace
        state={{
          from: `${location.pathname}${location.search}${location.hash}`,
        }}
      />
    );
  }

  return children;
};

const RequireOriginalsAccess = ({ children, allowed }) => {
  const location = useLocation();
  const token = storedSessionToken();

  // Originals links are commonly opened from email. Keep the requested
  // project URL through login instead of allowing the catch-all route to
  // send a logged-out musician to the public Deputy Jobs page.
  if (!token) {
    return (
      <Navigate
        to={loginPathFor(location)}
        replace
        state={{
          from: `${location.pathname}${location.search}${location.hash}`,
        }}
      />
    );
  }

  if (!allowed) {
    return <Navigate to="/deputy-jobs" replace />;
  }

  return children;
};

const PublicOnlyRoute = ({ children }) => {
  const location = useLocation();
  const token = storedSessionToken();

  if (token && new URLSearchParams(location.search).get("reauth") !== "1") {
    return <Navigate to={loginReturnPath(location)} replace />;
  }

  return children;
};

const App = () => {
  const isOriginalsWorkspace = /^\/originals\/[a-f0-9]{24}\/?$/i.test(useLocation().pathname);
  Modal.setAppElement("#root");

  const initialToken = storedSessionToken();
  const initialUser = parseToken(initialToken);

  const [token, setToken] = useState(initialToken);
  const [firstName, setFirstName] = useState(initialUser.firstName || "");
  const [lastName, setLastName] = useState(initialUser.lastName || "");
  const [phone, setPhone] = useState(initialUser.phone || "");
  const [userId, setUserId] = useState(initialUser.userId || "");
  const [email, setEmail] = useState(initialUser.email || "");
  const [userRole, setUserRole] = useState(initialUser.userRole || "");
  const [password, setPassword] = useState(initialUser.password || "");
  const [hydrated, setHydrated] = useState(true);

  const isAdminAgent =
    userRole === "agent" || email === "hello@thesupremecollective.co.uk";
  const isOriginalsAdmin = canAccessOriginalsPreview({ userId, email });
  const originalsAvailable = originalsEnabled || isOriginalsAdmin;

  const isLoggedIn = Boolean(token) && hydrated;

  const handleLogout = () => {
    setToken("");
    localStorage.clear();
    sessionStorage.clear();
    setFirstName("");
    setLastName("");
    setPhone("");
    setUserId("");
    setEmail("");
    setUserRole("");
    setPassword("");
  };

  useEffect(() => {
    if (initialToken !== token) {
      setToken(initialToken);
    }
  }, [token, initialToken]);

  useEffect(() => {
    if (!token) return;

    const d = parseToken(token);

    setFirstName((prev) => d.firstName || prev);
    setLastName((prev) => d.lastName || prev);
    setEmail((prev) => d.email || prev);
    setPhone((prev) => d.phone || prev);
    setUserId((prev) => d.userId || prev);
    setUserRole((prev) => d.userRole || prev);
    setPassword((prev) => d.password || prev);

    setHydrated(true);
  }, [token]);

  const sidebarProps = useMemo(
    () => ({
      email,
      userRole,
      firstName,
      lastName,
      phone,
      password,
      userId,
    }),
    [email, userRole, firstName, lastName, phone, password, userId],
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => localStorage.getItem("sidebarCollapsed") === "true",
  );

  const toggleSidebar = () => {
    setSidebarCollapsed((current) => {
      const next = !current;
      localStorage.setItem("sidebarCollapsed", String(next));
      return next;
    });
  };

  return (
    <div className="w-full min-h-screen overflow-x-hidden bg-gray-50">
      <ToastContainer
        position="bottom-right"
        autoClose={3000}
        hideProgressBar
        closeButton={false}
        newestOnTop
        draggable={false}
        className="mb-12"
      />

      {isLoggedIn ? <Navbar onLogout={handleLogout} /> : null}
      {isLoggedIn ? <hr /> : null}

      <div className={isLoggedIn ? "flex w-full" : "w-full"}>
        {isLoggedIn ? <div className={isOriginalsWorkspace ? "hidden md:contents" : "contents"}><Sidebar {...sidebarProps} collapsed={sidebarCollapsed} onToggle={toggleSidebar} /></div> : null}

        <div
          className={
            isLoggedIn
              ? `${isOriginalsWorkspace ? "min-w-0 flex-1 px-2 sm:px-4 lg:px-6" : sidebarCollapsed ? "w-[calc(100%-4rem)] px-4" : "min-w-0 flex-1 px-4 lg:px-6"} my-6 text-gray-600 text-base`
              : "w-full min-h-screen"
          }
        >
          <Routes>
            <Route path="/act-video-resubmission" element={<ActVideoResubmission />} />
            <Route path="/email-preferences" element={<EmailPreferences token={token} onProfileDeleted={handleLogout} />} />
            <Route path="/payment-terms/:id" element={<RequireAuth><BandPaymentTerms /></RequireAuth>} />
            <Route path="/regular-deputies/details/:token" element={<RegularDeputyDetails />} />
            {/* PUBLIC ROUTES */}
            <Route path="/deputy-recruitment/band-salsa" element={<DeputyRecruitment firstName={firstName} lastName={lastName} email={email} phone={phone} />} />
            <Route path="/deputy-recruitment/band-salsa/review" element={<RequireAuth><DeputyRecruitmentReview token={token} /></RequireAuth>} />
            <Route
              path="/login"
              element={
                <PublicOnlyRoute>
                  <Login
                    setToken={setToken}
                    setUserEmail={setEmail}
                    setUserRole={setUserRole}
                    setUserFirstName={setFirstName}
                    setUserLastName={setLastName}
                    setUserPhone={setPhone}
                    setUserPassword={setPassword}
                  />
                </PublicOnlyRoute>
              }
            />

            <Route path="/set-password" element={<SetPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />

            {/* PUBLIC DEPUTY JOB ROUTES */}
            <Route path="/deputy-jobs" element={<DeputyJobs />} />
            {isAdminAgent && (
              <Route
                path="/deputy-jobs/payments"
                element={
                  <RequireAuth>
                    <PaymentTracker token={token} />
                  </RequireAuth>
                }
              />
            )}
            <Route path="/deputy-jobs/:id" element={<DeputyJobDetail />} />
            <Route
              path="/my-deputy-applications"
              element={
                <RequireAuth>
                  <MyDeputyApplications />
                </RequireAuth>
              }
            />

            {/* Private musician record preview */}
            <Route
              path="/musician/:slug"
              element={
                <RequireAuth>
                  <Musician />
                </RequireAuth>
              }
            />

            {/* DEFAULT */}
            <Route
              path="/"
              element={
                isLoggedIn ? (
                  <Navigate to="/musicians-dashboard" replace />
                ) : (
                  <Navigate to="/deputy-jobs" replace />
                )
              }
            />

            {/* PROTECTED ROUTES */}
            <Route path="/feedback" element={<RequireAuth><Feedback userRole={userRole} /></RequireAuth>} />
            <Route
              path="/musicians-dashboard"
              element={
                <RequireAuth>
                  <MusicianDashboard
                    uemail={email}
                    userRole={userRole}
                    firstName={firstName}
                    lastName={lastName}
                    phone={phone}
                    password={password}
                  />
                </RequireAuth>
              }
            />
            <Route
              path="/notice-board"
              element={
                <RequireAuth>
<Noticeboard userRole={userRole} email={email} />
                </RequireAuth>
              }
            />

            <Route
              path="/noticeboard"
              element={<Navigate to="/notice-board" replace />}
            />

            <Route
              path="/act-pre-submissions"
              element={
                <RequireAuth>
                  <ActPreSubmissionsPage userRole={userRole} />
                </RequireAuth>
              }
            />

            <Route
              path="/agent-dashboard"
              element={
                <RequireAuth>
                  <AgentDashboard userRole={userRole} />
                </RequireAuth>
              }
            />

            <Route
              path="/add-act-2"
              element={
                <RequireAuth>
                  <AddAct2
                    token={token}
                    email={email}
                    userRole={userRole}
                    firstName={firstName}
                    lastName={lastName}
                    phone={phone}
                    password={password}
                  />
                </RequireAuth>
              }
            />

            <Route
              path="/edit-act-2/:id"
              element={
                <RequireAuth>
                  <EditAct2StepperForm
                    token={token}
                    userRole={userRole}
                    isModeration={true}
                  />
                </RequireAuth>
              }
            />

            <Route
              path="/security"
              element={
                <RequireAuth>
                  <Security
                    token={token}
                    email={email}
                    userRole={userRole}
                    firstName={firstName}
                    lastName={lastName}
                    phone={phone}
                    password={password}
                  />
                </RequireAuth>
              }
            />

            <Route
              path="/list"
              element={
                <RequireAuth>
                  <List token={token} />
                </RequireAuth>
              }
            />

            <Route
              path="/register-as-deputy"
              element={
                <RequireAuth>
                  <RegisterAsDeputy
                    token={token}
                    firstName={firstName}
                    lastName={lastName}
                    email={email}
                    phone={phone}
                    password={password}
                    userId={userId}
                    userRole={userRole}
                  />
                </RequireAuth>
              }
            />

            <Route
              path="/stripe-connect-return"
              element={<StripeConnectReturn />}
            />

            {isAdminAgent && (
              <Route
                path="/moderate-deputy/edit/:id"
                element={
                  <RequireAuth>
                    <DeputyForm token={token} userRole={userRole} />
                  </RequireAuth>
                }
              />
            )}

            <Route
              path="/edit-deputy/:id"
              element={
                <RequireAuth>
                  <DeputyForm
                    token={token}
                    firstName={firstName}
                    lastName={lastName}
                    email={email}
                    phone={phone}
                    userRole={userRole}
                    userId={userId}
                  />
                </RequireAuth>
              }
            />

            <Route
              path="/bookings"
              element={
                <RequireAuth>
                  <Orders token={token} />
                </RequireAuth>
              }
            />

            <Route
              path="/originals"
              element={token ? <RequireOriginalsAccess allowed={originalsAvailable}><OriginalProjects token={token} /></RequireOriginalsAccess> : <OriginalsPublicPreview />}
            />
            <Route
              path="/originals/new"
              element={<RequireOriginalsAccess allowed={originalsAvailable}><ListOriginalProject token={token} /></RequireOriginalsAccess>}
            />
            <Route path="/originals/:id/edit" element={<RequireOriginalsAccess allowed={originalsAvailable}><ListOriginalProject token={token} /></RequireOriginalsAccess>} />
            <Route
              path="/originals/owner-agreement"
              element={<RequireOriginalsAccess allowed={originalsAvailable}><OriginalsOwnerAgreement token={token} /></RequireOriginalsAccess>}
            />
            <Route
              path="/originals/mine"
              element={<RequireOriginalsAccess allowed={originalsAvailable}><MyOriginalProjects token={token} /></RequireOriginalsAccess>}
            />
            <Route
              path="/originals/:id"
              element={token ? <RequireOriginalsAccess allowed={originalsAvailable}><OriginalProjectWorkspace token={token} canModerate={isAdminAgent} /></RequireOriginalsAccess> : <OriginalsPublicPreview />}
            />

            {originalsAvailable && isAdminAgent && (
              <>
                <Route
                  path="/originals/moderation"
                  element={<RequireAuth><ModerateOriginals token={token} /></RequireAuth>}
                />
                <Route
                  path="/originals/readiness"
                  element={<RequireAuth><OriginalsReadiness token={token} /></RequireAuth>}
                />
              </>
            )}

            {isAdminAgent && (
              <Route
                path="/regular-deputies"
                element={<RequireAuth><RegularDeputies token={token} /></RequireAuth>}
              />
            )}

            {isAdminAgent && (
              <Route
                path="/moderate"
                element={
                  <RequireAuth>
                    <Moderate token={token} />
                  </RequireAuth>
                }
              />
            )}

            {isAdminAgent && (
              <Route
                path="/moderate-deputies"
                element={
                  <RequireAuth>
                    <ModerateDeputies token={token} />
                  </RequireAuth>
                }
              />
            )}

            {isAdminAgent && (
              <Route
                path="/create-booking"
                element={
                  <RequireAuth>
                    <CreateBooking token={token} />
                  </RequireAuth>
                }
              />
            )}

            <Route
              path="/moderate/edit/:id"
              element={
                <RequireAuth>
                  <EditAct2StepperForm
                    token={token}
                    userRole={userRole}
                    isModeration={true}
                  />
                </RequireAuth>
              }
            />

            {isAdminAgent && (
              <Route
                path="/moderate-songs"
                element={
                  <RequireAuth>
                    <PendingSongsModeration token={token} />
                  </RequireAuth>
                }
              />
            )}

            <Route
              path="/enquiry-board"
              element={
                <RequireAuth>
                  <EnquiryBoard token={token} />
                </RequireAuth>
              }
            />

            {isAdminAgent && (
              <Route
                path="/booking-board"
                element={
                  <RequireAuth>
                    <BookingBoard token={token} />
                  </RequireAuth>
                }
              />
            )}
            {isAdminAgent && (
              <Route
                path="/booking-stories"
                element={<RequireAuth><BookingStories token={token} /></RequireAuth>}
              />
            )}
            {isAdminAgent && (
              <Route
                path="/venues"
                element={<RequireAuth><VenueBlackBook token={token} /></RequireAuth>}
              />
            )}
            {isAdminAgent && (
              <Route
                path="/automations"
                element={
                  <RequireAuth>
                    <Automations />
                  </RequireAuth>
                }
              />
            )}
            {isAdminAgent && (
              <Route
                path="/seo-keywords"
                element={
                  <RequireAuth>
                    <SeoKeywordTracker token={token} />
                  </RequireAuth>
                }
              />
            )}
            {isAdminAgent && (
              <Route
                path="/finance-command-centre"
                element={<FinanceCommandCentre />}
              />
            )}
            {isAdminAgent && (
              <Route path="/finance" element={<FinanceDashboard />} />
            )}
            {isAdminAgent && (
              <Route path="/finance/accounts" element={<FinanceAccounts />} />
            )}
            {isAdminAgent && (
              <Route path="/finance/musician-payments" element={<MusicianPayments />} />
            )}
            {isAdminAgent && (
              <Route
                path="/finance/transactions"
                element={<FinanceTransactions />}
              />
            )}
            {isAdminAgent && (
              <Route
                path="/finance/reconciliation"
                element={<FinanceReconciliation />}
              />
            )}
            {isAdminAgent && (
              <Route
                path="/finance/forecast-events"
                element={<FinanceForecastEvents />}
              />
            )}
            {isAdminAgent && (
              <Route
                path="/finance/recurring-rules"
                element={<RecurringForecastRules />}
              />
            )}

            {isAdminAgent && (
              <Route
                path="/finance/transactions/import"
                element={<FinanceTransactionImport />}
              />
            )}

            {isAdminAgent && (
              <Route
                path="/finance/vat-forecast"
                element={<FinanceVatForecast />}
              />
            )}
            {isAdminAgent && (
              <Route
                path="/finance/corporation-tax-forecast"
                element={<FinanceCorporationTaxForecast />}
              />
            )}
            <Route
              path="/account/payout-settings"
              element={
                <RequireAuth>
                  <PayoutSettings token={token} />
                </RequireAuth>
              }
            />

            <Route
              path="/messages"
              element={
                <RequireAuth>
                  <Messages token={token} />
                </RequireAuth>
              }
            />

            {isAdminAgent && (
              <Route
                path="/payment-tracker"
                element={
                  <RequireAuth>
                    <PaymentTracker token={token} />
                  </RequireAuth>
                }
              />
            )}

            <Route
              path="/deputy-jobs/create"
              element={
                <RequireAuth>
                  <CreateDeputyJob />
                </RequireAuth>
              }
            />

            <Route
              path="/deputy-jobs/:id/applications"
              element={
                <RequireAuth>
                  <ManageDeputyApplications />
                </RequireAuth>
              }
            />

            <Route
              path="/trash"
              element={
                <RequireAuth>
                  <TrashedActs token={token} />
                </RequireAuth>
              }
            />

            <Route path="*" element={<Navigate to="/deputy-jobs" replace />} />
          </Routes>
        </div>
      </div>
    </div>
  );
};

export default App;
