import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Lock, Mail, User } from "lucide-react";
import { toast } from "react-toastify";
import api from "../utils/api";
import AuthLayout from "../components/auth/AuthLayout.jsx";

const Register = () => {
  const navigate = useNavigate();

  const [form, setForm] = useState({
    email: "",
    firstName: "",
    lastName: "",
    password: "",
  });

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  function handleChange(e) {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;

    setSubmitting(true);

    try {
      await api.post(
        "/api/auth/register",
        {
          email: form.email,
          password: form.password,
          fullName: {
            firstName: form.firstName,
            lastName: form.lastName,
          },
        },
        { withCredentials: true }
      );

      localStorage.setItem("wasLoggedIn", "true");

      toast.success("Account created");

      navigate("/");
    } catch (err) {
      toast.error(
        err?.response?.data?.message || "Registration failed"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Start your AI journey"
    >
      <form className="auth-form" onSubmit={handleSubmit}>
        <div className="pill-input-wrap">
          <span className="pill-input-icon" aria-hidden="true">
            <Mail size={16} />
          </span>
          <input
            id="register-email"
            type="email"
            name="email"
            placeholder="Email address"
            aria-label="Email address"
            value={form.email}
            onChange={handleChange}
            required
          />
        </div>

        <div className="grid-2">
          <div className="pill-input-wrap">
            <span className="pill-input-icon" aria-hidden="true">
              <User size={16} />
            </span>
            <input
              id="register-first-name"
              type="text"
              name="firstName"
              placeholder="First Name"
              aria-label="First Name"
              value={form.firstName}
              onChange={handleChange}
              required
            />
          </div>

          <div className="pill-input-wrap">
            <span className="pill-input-icon" aria-hidden="true">
              <User size={16} />
            </span>
            <input
              id="register-last-name"
              type="text"
              name="lastName"
              placeholder="Last Name"
              aria-label="Last Name"
              value={form.lastName}
              onChange={handleChange}
            />
          </div>
        </div>

        <div className="pill-input-wrap has-toggle">
          <span className="pill-input-icon" aria-hidden="true">
            <Lock size={16} />
          </span>
          <input
            id="register-password"
            type={showPassword ? "text" : "password"}
            name="password"
            placeholder="Password"
            aria-label="Password"
            value={form.password}
            onChange={handleChange}
            required
            minLength={6}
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
          {submitting ? "Creating..." : "Create Account"}
        </button>
      </form>

      <p className="auth-alt">
        Already have an account? <Link to="/login">Sign in</Link>
      </p>
    </AuthLayout>
  );
};

export default Register;
