import React, { useEffect, useState } from "react";
import { ArrowLeft, Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck, X } from "lucide-react";
import { toast } from "react-toastify";
import api from "../../utils/api.js";
import "./ForgotPasswordModal.scss";

const ForgotPasswordModal = ({ isOpen, onClose, defaultEmail = "" }) => {
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState(defaultEmail);
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Reset wizard state each time the modal opens
  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setEmail(defaultEmail || "");
      setOtp("");
      setNewPassword("");
      setShowPassword(false);
      setError("");
    }
  }, [isOpen, defaultEmail]);

  if (!isOpen) return null;

  const handleSendOtp = async (e) => {
    e.preventDefault();
    if (!email.trim()) {
      setError("Please enter your email address.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const res = await api.post("/api/auth/forgot-password", {
        email: email.trim(),
      });
      toast.success(res.data?.message || "Reset code sent to your email");
      setStep(2);
    } catch (err) {
      const msg = err?.response?.data?.message || "Failed to send reset code";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!otp.trim() || otp.trim().length !== 6) {
      setError("Please enter the 6-digit OTP code.");
      return;
    }
    if (newPassword.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const res = await api.post("/api/auth/reset-password", {
        email: email.trim(),
        otp: otp.trim(),
        newPassword,
      });
      toast.success(res.data?.message || "Password reset successfully");
      onClose();
    } catch (err) {
      const msg = err?.response?.data?.message || "Invalid or expired reset code";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fp-modal-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="forgot-password-title"
    >
      <div className="fp-modal-box" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="fp-close-btn"
          onClick={onClose}
          aria-label="Close modal"
        >
          <X size={16} />
        </button>

        <div className="fp-modal-icon" aria-hidden="true">
          {step === 1 ? <KeyRound size={18} /> : <ShieldCheck size={18} />}
        </div>

        <h2 id="forgot-password-title" className="fp-modal-title">
          {step === 1 ? "Reset Password" : "Enter Verification Code"}
        </h2>

        <p className="fp-modal-sub">
          {step === 1
            ? "Enter your account email and we'll send a 6-digit verification code."
            : `Enter the 6-digit code sent to ${email} and choose a new password.`}
        </p>

        {error && (
          <div className="fp-error-banner" role="alert">
            {error}
          </div>
        )}

        {step === 1 ? (
          <form className="fp-form" onSubmit={handleSendOtp}>
            <div className="fp-input-wrap">
              <span className="fp-input-icon" aria-hidden="true">
                <Mail size={16} />
              </span>
              <input
                type="email"
                placeholder="Email address"
                aria-label="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="fp-actions">
              <button
                type="button"
                className="fp-btn-secondary"
                onClick={onClose}
                disabled={loading}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="fp-btn-primary"
                disabled={loading}
              >
                {loading ? "Sending..." : "Send OTP"}
              </button>
            </div>
          </form>
        ) : (
          <form className="fp-form" onSubmit={handleResetPassword}>
            <div className="fp-input-wrap">
              <span className="fp-input-icon" aria-hidden="true">
                <ShieldCheck size={16} />
              </span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="6-digit OTP"
                aria-label="6-digit OTP"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                required
                autoFocus
              />
            </div>

            <div className="fp-input-wrap has-toggle">
              <span className="fp-input-icon" aria-hidden="true">
                <Lock size={16} />
              </span>
              <input
                type={showPassword ? "text" : "password"}
                placeholder="New password (min 6 chars)"
                aria-label="New password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={6}
              />
              <button
                type="button"
                className="fp-eye-btn"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>

            <div className="fp-actions">
              <button
                type="button"
                className="fp-btn-secondary"
                onClick={() => {
                  setStep(1);
                  setError("");
                }}
                disabled={loading}
              >
                <ArrowLeft size={14} />
                <span>Back</span>
              </button>
              <button
                type="submit"
                className="fp-btn-primary"
                disabled={loading}
              >
                {loading ? "Resetting..." : "Reset Password"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default ForgotPasswordModal;
