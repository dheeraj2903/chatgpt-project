import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Lock, Mail } from "lucide-react";
import { toast } from "react-toastify";
import api from "../utils/api.js";
import AuthLayout from "../components/auth/AuthLayout.jsx";
import ForgotPasswordModal from "../components/auth/ForgotPasswordModal.jsx";

const Login = () => {
  const [form, setForm] = useState({ email: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const navigate = useNavigate();

  function handleChange(e) {
    const { name, value } = e.target;
    setForm({ ...form, [name]: value });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);

    api
      .post(
        "/api/auth/login",
        {
          email: form.email,
          password: form.password,
        },
        { withCredentials: true }
      )
      .then(() => {
        localStorage.setItem("wasLoggedIn", "true");
        toast.success("Login Successful 👋");
        navigate("/");
      })
      .catch((err) => {
        toast.error(
          err?.response?.data?.message || "Invalid email or password"
        );
      })
      .finally(() => {
        setSubmitting(false);
      });
  }

  return (
    <>
      <AuthLayout
        title="Welcome back"
        subtitle="Sign in to continue your chats"
      >
        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div className="pill-input-wrap">
            <span className="pill-input-icon" aria-hidden="true">
              <Mail size={16} />
            </span>
            <input
              id="login-email"
              name="email"
              type="email"
              placeholder="Email address"
              aria-label="Email address"
              value={form.email}
              onChange={handleChange}
              required
            />
          </div>

          <div className="auth-password-meta">
            <button
              type="button"
              className="auth-forgot-link"
              onClick={() => setForgotOpen(true)}
            >
              Forgot password?
            </button>
          </div>

          <div className="pill-input-wrap has-toggle">
            <span className="pill-input-icon" aria-hidden="true">
              <Lock size={16} />
            </span>
            <input
              id="login-password"
              name="password"
              type={showPassword ? "text" : "password"}
              placeholder="Password"
              aria-label="Password"
              value={form.password}
              onChange={handleChange}
              required
            />
            <button
              type="button"
              className="password-toggle-btn"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              title={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>

          <button
            type="submit"
            className="primary-btn premium-btn"
            disabled={submitting}
          >
            {submitting ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <p className="auth-alt">
          Need an account? <Link to="/register">Create one</Link>
        </p>
      </AuthLayout>

      <ForgotPasswordModal
        isOpen={forgotOpen}
        onClose={() => setForgotOpen(false)}
        defaultEmail={form.email}
      />
    </>
  );
};

export default Login;
