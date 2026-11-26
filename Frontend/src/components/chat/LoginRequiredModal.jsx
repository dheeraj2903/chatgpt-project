import React from "react";
import { Lock } from "lucide-react";
import "./LoginRequiredModal.scss";

const LoginRequiredModal = ({ isOpen, onClose, onLogin }) => {
  if (!isOpen) return null;

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-required-title"
      onClick={onClose}
    >
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-icon" aria-hidden="true">
          <Lock size={22} />
        </div>

        <h2 id="login-required-title" className="modal-title">
          Login Required
        </h2>

        <p>Please sign in to create a new chat and save your history.</p>

        <div className="modal-buttons">
          <button type="button" className="cancel-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="login-btn" onClick={onLogin}>
            Login
          </button>
        </div>
      </div>
    </div>
  );
};

export default LoginRequiredModal;
