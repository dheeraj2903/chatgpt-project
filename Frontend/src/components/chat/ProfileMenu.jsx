import React, { useState, useRef, useEffect } from "react";
import { LogOut, ChevronsUpDown } from "lucide-react";
import "./ProfileMenu.scss";

const getInitials = (user) => {
  const first = user?.fullName?.firstName?.trim() || "";
  const last = user?.fullName?.lastName?.trim() || "";
  if (first && last) {
    return `${first[0]}${last[0]}`.toUpperCase();
  }
  if (first) {
    return first.slice(0, 2).toUpperCase();
  }
  if (user?.email) {
    return user.email.slice(0, 2).toUpperCase();
  }
  return "U";
};

const ProfileMenu = ({ user, onLogout }) => {
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);

  const toggleMenu = () => setOpen((prev) => !prev);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (!user) return null;

  const initials = getInitials(user);
  const fullName = [user.fullName?.firstName, user.fullName?.lastName]
    .filter(Boolean)
    .join(" ") || "Aurora User";

  return (
    <div className="profile-menu" ref={menuRef}>
      <button
        type="button"
        className="profile-trigger"
        onClick={toggleMenu}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <span className="profile-avatar" aria-hidden="true">
          {initials}
        </span>
        <span className="profile-trigger-info">
          <span className="profile-trigger-name">{fullName}</span>
          {user.email && (
            <span className="profile-trigger-email">{user.email}</span>
          )}
        </span>
        <ChevronsUpDown size={15} className="profile-chevron" aria-hidden="true" />
      </button>

      {open && (
        <div className="profile-dropdown" role="menu">
          <div className="profile-dropdown-header">
            <span className="profile-avatar profile-avatar-lg" aria-hidden="true">
              {initials}
            </span>
            <div className="profile-dropdown-meta">
              <div className="profile-name">{fullName}</div>
              {user.email && <div className="profile-email">{user.email}</div>}
            </div>
          </div>

          <div className="profile-divider" />

          <button
            type="button"
            className="logout-btn"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onLogout();
            }}
          >
            <LogOut size={15} />
            <span>Sign out</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default ProfileMenu;
