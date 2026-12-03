import React from "react";
import "./AuroraLogo.scss";

const AuroraLogo = ({ size = 22, className = "" }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`aurora-logo ${className}`.trim()}
      aria-hidden="true"
    >
      <path
        d="M12 2V22M2 12H22M4.93 4.93L19.07 19.07M19.07 4.93L4.93 19.07"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M12 6.5L17.5 12L12 17.5L6.5 12L12 6.5Z"
        fill="var(--color-surface, #09090b)"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export default AuroraLogo;
