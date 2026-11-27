import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Brain, Layers, Zap } from "lucide-react";
import ThemeToggle from "../common/ThemeToggle.jsx";
import AuroraLogo from "../common/AuroraLogo.jsx";
import "./AuthLayout.scss";

const CAPABILITY_PILLS = [
  { icon: Zap, label: "Real-time Streaming" },
  { icon: Brain, label: "Long-Term Memory" },
  { icon: Layers, label: "Multimodal Analysis" },
];

const AuthLayout = ({ title, subtitle, children }) => {
  return (
    <div className="auth-shell">
      <div className="auth-ambient-glow" aria-hidden="true" />

      {/* Left Showcase Panel (Desktop 46%) */}
      <aside className="auth-showcase" aria-label="Aurora AI overview">
        <div className="auth-showcase-inner">
          <div className="auth-brand-badge">
            <AuroraLogo size={18} className="auth-brand-svg" />
            <span>Aurora AI</span>
          </div>

          <div className="auth-showcase-orb-stage" aria-hidden="true">
            <div className="auth-orb-glow" />
            <div className="auth-orb" />
          </div>

          <h2 className="auth-editorial-headline">
            Your intelligent workspace, reimagined.
          </h2>

          <p className="auth-editorial-copy">
            Focused reasoning, persistent context, and multimodal clarity in a
            calm, distraction-free interface.
          </p>

          <div className="auth-capability-pills">
            {CAPABILITY_PILLS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="auth-capability-pill">
                  <Icon size={14} aria-hidden="true" />
                  <span>{item.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Right Auth Panel (Desktop 54%, Full on Mobile) */}
      <section className="auth-panel">
        <header className="auth-topbar">
          <Link to="/" className="auth-back-link">
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back to Home</span>
          </Link>
          <ThemeToggle className="auth-panel-theme-toggle" />
        </header>

        <main className="auth-center-stage">
          <div className="auth-unified-card" role="main">
            <div className="auth-card-header">
              <div className="auth-logo-mark">
                <AuroraLogo size={22} />
              </div>
              <h1>{title}</h1>
              {subtitle && <p className="auth-sub">{subtitle}</p>}
            </div>

            {children}
          </div>
        </main>
      </section>
    </div>
  );
};

export default AuthLayout;
