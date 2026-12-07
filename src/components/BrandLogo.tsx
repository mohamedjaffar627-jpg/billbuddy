import React from 'react';

interface BrandLogoProps {
  size?: number;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 32, className = '' }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="9" className="fill-emerald-600" />
      <rect
        x="8"
        y="10.5"
        width="20"
        height="16.5"
        rx="3"
        stroke="white"
        strokeWidth="2"
        fill="none"
      />
      <path d="M8 15.5H28" stroke="white" strokeWidth="2" strokeLinecap="round" />
      <path d="M13 8.5V12" stroke="white" strokeWidth="2" strokeLinecap="round" />
      <path d="M23 8.5V12" stroke="white" strokeWidth="2" strokeLinecap="round" />
      <rect x="19.5" y="18.5" width="6.5" height="5" rx="1.5" fill="white" />
    </svg>
  );
};
