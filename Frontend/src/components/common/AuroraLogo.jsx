import React, { useId } from "react";

const AuroraLogo = ({ size = 22, className = "" }) => {
  const uid = useId().replace(/:/g, "");
  const prismId = `aurora-prism-${uid}`;
  const ringId = `aurora-ring-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={prismId} x1="6" y1="4" x2="26" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="currentColor" stopOpacity="1" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.62" />
        </linearGradient>
        <linearGradient id={ringId} x1="3" y1="3" x2="29" y2="29" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.55" />
          <stop offset="50%" stopColor="currentColor" stopOpacity="0.14" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.48" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="13.25" stroke={`url(#${ringId})`} strokeWidth="1.5" />
      <path
        d="M16 6.2L24.2 24.4H20.6L16 13.8L11.4 24.4H7.8L16 6.2Z"
        fill={`url(#${prismId})`}
      />
      <path
        d="M12.2 19.6H19.8L18.6 17H13.4L12.2 19.6Z"
        fill={`url(#${prismId})`}
        fillOpacity="0.72"
      />
    </svg>
  );
};

export default AuroraLogo;
