import React from "react";

const AuroraLogo = ({ size = 20, className = "" }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M12 2C12.75 7.45 16.55 11.25 22 12C16.55 12.75 12.75 16.55 12 22C11.25 16.55 7.45 12.75 2 12C7.45 11.25 11.25 7.45 12 2Z"
        fill="currentColor"
      />
    </svg>
  );
};

export default AuroraLogo;
