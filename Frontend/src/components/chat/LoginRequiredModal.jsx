import React from "react";
import { Lock, X } from "lucide-react";
import "./LoginRequiredModal.scss";

const LoginRequiredModal = ({ isOpen, onClose, onLogin }) => {
  if (!isOpen) return null;

  return (
    <div
      className="modal-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-required-title"
    >
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="modal-close-btn"
          onClick={onClose}
          aria-label="Close modal"
        >
          <X size={16} />
        </button>

        <div className="modal-icon" aria-hidden="true">
          <Lock size={18} strokeWidth={2} />
        </div>

        <h2 id="login-required-title" className="modal-title">
          Login Required
        </h2>

        <p>Sign in to create new chats and save your conversation history.</p>

        <div className="modal-buttons">
          <button type="button" className="login-btn" onClick={onLogin}>
            Login
          </button>
          <button type="button" className="cancel-btn" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};

export default LoginRequiredModal;
