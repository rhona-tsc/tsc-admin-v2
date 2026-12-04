import React, { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import axios from "axios";
import { backendUrl } from "../App";
import CustomToast from "../components/CustomToast";
import { assets } from "../assets/assets";
import { loginReturnPath } from "../utils/loginReturnPath";

const Login = ({
  setToken,
  setUserEmail,
  setUserRole,
  setUserFirstName,
  setUserLastName,
  setUserPhone,
  setUserPassword, // optional
}) => {
  const navigate = useNavigate();
  const location = useLocation();

  const [currentState, setCurrentState] = useState(() => new URLSearchParams(location.search).get('mode') === 'signup' ? 'Sign Up' : 'Login');
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState("");

  const onSubmitHandler = async (event) => {
    event.preventDefault();
    if (busy) return;
    setAuthError("");

    const normEmail = (email || "").trim().toLowerCase();

    const payload =
      currentState === "Sign Up"
        ? { firstName, lastName, email: normEmail, password, phone }
        : { email: normEmail, password };

    if (!payload.email || !payload.password) {
      toast(
        <CustomToast type="error" message="Email and password are required." />,
      );
      return;
    }

    setBusy(true);
    try {
      const endpoint =
        currentState === "Sign Up"
          ? `${backendUrl}/api/musician-login/register`
          : `${backendUrl}/api/musician-login/login`;

      const response = await axios.post(endpoint, payload, {
        headers: { "Content-Type": "application/json" },
        withCredentials: false,
        timeout: 15000,
      });

      if (!response?.data?.success) {
        throw new Error(response?.data?.message || "Authentication failed");
      }

      const {
        token,
        email: resEmail,
        role,
        firstName: resFirstName,
        lastName: resLastName,
        phone: resPhone,
        userId,
        mustChangePassword,
      } = response.data;

      localStorage.removeItem("myDeputyStatus");
      localStorage.removeItem("deputyStatus");

      localStorage.setItem("userId", userId);
      sessionStorage.setItem("userId", userId);

      localStorage.setItem("userEmail", resEmail || "");
      localStorage.setItem("userRole", role || "");
      localStorage.setItem("userFirstName", resFirstName || "");
      localStorage.setItem("userLastName", resLastName || "");
      localStorage.setItem("userPhone", resPhone || "");

      localStorage.setItem("token", token);
      setToken(token);

      setUserEmail?.(resEmail || "");
      setUserRole?.(role || "");
      setUserFirstName?.(resFirstName || "");
      setUserLastName?.(resLastName || "");
      setUserPhone?.(resPhone || "");

      // never store plaintext password
      setUserPassword?.("");

      const redirectPath = loginReturnPath(location);

      if (mustChangePassword) {
        navigate("/security", { state: { from: redirectPath } });
      } else {
        navigate(redirectPath, { replace: true });
      }
    } catch (err) {
      const status = err?.response?.status;
      const apiMsg = err?.response?.data?.message;

      const pretty =
        apiMsg ||
        (status === 404 && "No account found for that email.") ||
        (status === 422 && "This account has no password set.") ||
        (status === 401 && "Incorrect password.") ||
        err?.message ||
        "Authentication failed";

      setAuthError(pretty);
      console.error("❌ Auth error:", {
        message: err?.message,
        code: err?.code,
        status,
        data: err?.response?.data,
      });

      toast(<CustomToast type="error" message={pretty} />);
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    const normEmail = (email || "").trim().toLowerCase();
    if (!normEmail) {
      toast(
        <CustomToast
          type="info"
          message="Enter your email above, then click ‘Forgot your password?’"
        />,
      );
      return;
    }

    try {
      await axios.post(
        `${backendUrl}/api/musician-login/forgot-password`,
        { email: normEmail },
        { headers: { "Content-Type": "application/json" }, timeout: 15000 },
      );

      toast(
        <CustomToast
          type="success"
          message="If that email exists, we’ve sent a reset link."
        />,
      );
    } catch (err) {
      console.error("Forgot password error:", err?.response?.data || err);
      toast(
        <CustomToast
          type="error"
          message="Couldn’t start password reset. Please try again."
        />,
      );
    }
  };

  return (
    <>
      <div className="w-full overflow-hidden">

        <img

          src={assets.hero_w_TSC_logo}

          alt="The Supreme Collective Logo"

          className="w-full h-32 md:h-auto object-cover object-center"

        />

      </div>

           <form
        onSubmit={onSubmitHandler}
        className="flex flex-col items-center w-full max-w-[560px] px-5 mx-auto gap-3 text-gray-800"
      >
        <div className="mt-8 w-full text-center md:mt-10"><p className="text-xs font-semibold uppercase tracking-widest text-rose-700">The Supreme Collective</p><h1 className="mt-2 text-3xl font-semibold">Musician portal</h1><p className="mt-3 text-sm text-gray-600">Your space for original collaborations, gig opportunities and your musician profile.</p></div>
        <div className="my-4 grid w-full grid-cols-2 gap-3" aria-label="Choose sign in or create an account"><button type="button" aria-pressed={currentState === 'Login'} onClick={() => { setCurrentState('Login'); setAuthError(''); }} className={`min-h-12 rounded border px-4 py-3 font-semibold ${currentState === 'Login' ? 'border-black bg-black text-white' : 'border-gray-300 bg-white'}`}>Sign in</button><button type="button" aria-pressed={currentState === 'Sign Up'} onClick={() => { setCurrentState('Sign Up'); setAuthError(''); }} className={`min-h-12 rounded border px-4 py-3 font-semibold ${currentState === 'Sign Up' ? 'border-black bg-black text-white' : 'border-rose-300 bg-rose-50 text-rose-900'}`}>Create an account</button></div>

        {currentState === "Sign Up" && (
          <>
            <input
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="First name"
              required
              className="w-full px-4 py-3 border border-gray-800 bg-white"
            />
            <input
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Last Name"
              required
             className="w-full px-4 py-3 border border-gray-800 bg-white"
            />
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone number"
              required
            className="w-full px-4 py-3 border border-gray-800 bg-white"
            />
          </>
        )}

        {authError && <p role="alert" className="w-full rounded bg-red-50 p-3 text-sm text-red-800">{authError}</p>}
        <input
          aria-label="Email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          type="email"
          placeholder="Email"
          required
          className="w-full px-3 py-2 border border-gray-800"
        />

        <input
          aria-label="Password"
          autoComplete={currentState === "Login" ? "current-password" : "new-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          type="password"
          placeholder="Password"
          required
          className="w-full px-3 py-2 border border-gray-800"
        />

        <div className="w-full flex justify-between gap-3 text-[12px] md:text-sm mt-[-6px]">
          <button type="button" className="min-h-11 text-left underline"
            onClick={handleForgotPassword}
          >
            Forgot your password?
          </button>

          {currentState === "Login" ? (
            <button type="button"
              onClick={() => { setCurrentState("Sign Up"); setAuthError(""); }}
              className="min-h-11"
            >
              New to TSC? Create an account
            </button>
          ) : (
            <button type="button"
              onClick={() => { setCurrentState("Login"); setAuthError(""); }}
              className="min-h-11"
            >
              Already registered? Sign in
            </button>
          )}
        </div>

        <button type="submit" disabled={busy} className="bg-black text-white font-light px-8 py-3 mt-4 min-w-[160px] disabled:opacity-50">
          {busy ? "Please wait…" : currentState === "Login" ? "Sign in" : "Create my musician account"}
        </button>
      </form>
    </>
  );
};

export default Login;
