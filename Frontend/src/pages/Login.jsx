import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "react-toastify";
import api from "../utils/api.js";
import ThemeToggle from "../components/common/ThemeToggle.jsx";

const Login = () => {
  const [form, setForm] = useState({ email: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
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
    <div className="center-min-h-screen auth-page-bg">
      <div className="auth-theme-toggle">
        <ThemeToggle />
      </div>

      <div className="auth-ambient-orb" aria-hidden="true" />

      <div className="auth-card premium-card" role="main">
        <header className="auth-header">
          <h1 className="gradient-text">Welcome Back</h1>
          <p className="auth-sub">Sign in to continue your chats</p>
        </header>

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div className="field-group">
            <label htmlFor="login-email">Email</label>
            <input
              id="login-email"
              name="email"
              type="email"
              placeholder="you@example.com"
              value={form.email}
              onChange={handleChange}
              required
            />
          </div>

          <div className="field-group">
            <label htmlFor="login-password">Password</label>
            <div className="password-input-wrap">
              <input
                id="login-password"
                name="password"
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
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
      </div>
    </div>
  );
};

export default Login;
