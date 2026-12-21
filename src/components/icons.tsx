import type { SVGProps } from "react";

export function PawIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 64 64" className="paw-icon" aria-hidden="true" {...props}>
      <g fill="#ffb13c" stroke="#4a2416" strokeWidth="3.4" strokeLinejoin="round">
        <ellipse cx="14" cy="26" rx="7.5" ry="9.5" transform="rotate(-18 14 26)" />
        <ellipse cx="26" cy="15" rx="7.5" ry="10" transform="rotate(-6 26 15)" />
        <ellipse cx="40" cy="15" rx="7.5" ry="10" transform="rotate(8 40 15)" />
        <ellipse cx="51" cy="27" rx="7.5" ry="9.5" transform="rotate(20 51 27)" />
        <path d="M32 30c8 0 17 5.4 17 13.2C49 50 44 53 39.6 52c-2.6-.6-5-1.6-7.6-1.6s-5 1-7.6 1.6C20 53 15 50 15 43.2 15 35.4 24 30 32 30Z" />
      </g>
      <ellipse cx="32" cy="44" rx="7.5" ry="4.6" fill="#ffe2b0" opacity="0.85" />
    </svg>
  );
}

export function SoundOnIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="#4a2416" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M4 9.5v5h3.2L12 18.6V5.4L7.2 9.5H4Z" fill="#ffb13c" />
      <path d="M15.5 9a4.4 4.4 0 0 1 0 6" />
      <path d="M18.2 6.4a8 8 0 0 1 0 11.2" />
    </svg>
  );
}

export function SoundOffIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="#4a2416" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M4 9.5v5h3.2L12 18.6V5.4L7.2 9.5H4Z" fill="#e7d3b4" />
      <path d="m15.5 9.5 5 5" />
      <path d="m20.5 9.5-5 5" />
    </svg>
  );
}

export function PauseIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="#ff9a3c" stroke="#4a2416" strokeWidth="2.4" strokeLinejoin="round" aria-hidden="true" {...props}>
      <rect x="6" y="5" width="4.2" height="14" rx="1.4" />
      <rect x="13.8" y="5" width="4.2" height="14" rx="1.4" />
    </svg>
  );
}

export function PlayIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="#ff9a3c" stroke="#4a2416" strokeWidth="2.4" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M7.5 4.8 19 12 7.5 19.2V4.8Z" />
    </svg>
  );
}

export function RetryIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5" />
      <path d="M4.5 4.5v4h4" />
    </svg>
  );
}

export function SplashIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" {...props}>
      <path d="M10 42c6-4 12-4 18 0s12 4 18 0 8-3 8-3v10c-6 4-12 4-18 0s-12-4-18 0-8 3-8 3V42Z" fill="#bff1f4" stroke="#145a6b" strokeWidth="3.2" strokeLinejoin="round" />
      <path d="M32 10c5 7 9 11 9 17a9 9 0 0 1-18 0c0-6 4-10 9-17Z" fill="#6fd3e0" stroke="#145a6b" strokeWidth="3.2" strokeLinejoin="round" />
      <circle cx="20" cy="26" r="3.4" fill="#bff1f4" stroke="#145a6b" strokeWidth="2.4" />
      <circle cx="46" cy="22" r="2.8" fill="#bff1f4" stroke="#145a6b" strokeWidth="2.4" />
    </svg>
  );
}

export function StarIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path d="m12 2.6 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9L12 2.6Z" fill="#fff3a8" stroke="#6a2a0c" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}
