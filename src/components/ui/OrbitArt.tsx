import { memo, useId } from 'react';

// The same palette follows the active theme, including custom light themes.
export const OrbitArt = memo(function OrbitArt({
  className,
}: {
  className?: string;
}) {
  const id = useId();
  return (
    <svg
      viewBox="0 0 320 116"
      className={className}
      aria-hidden="true"
      focusable="false"
      fill="none"
    >
      <defs>
        <linearGradient id={id} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop stopColor="var(--orbit-light)" />
          <stop offset=".44" stopColor="var(--accent)" />
          <stop offset="1" stopColor="var(--orbit-shadow)" />
        </linearGradient>
        <clipPath id={id + '-disc'}>
          <circle r="35" />
        </clipPath>
        <path
          id={id + '-star'}
          d="M0 -6 Q.7 -.7 5 0 Q.7 .7 0 6 Q-.7 .7 -5 0 Q-.7 -.7 0 -6"
        />
      </defs>
      <g stroke="currentColor">
        <path
          d="M3 88Q90 119 207 73T319 8"
          strokeOpacity=".22"
          strokeDasharray="3 5"
        />
        <path
          d="M16 104Q67 76 129 84T319 68M52 45L93 36 108 50 131 15"
          strokeOpacity=".14"
        />
        <path d="M18 62l32-14m42 45 14-6m163 14 33-14" strokeOpacity=".34" />
      </g>
      <g fill="currentColor">
        <path
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="2"
          d="M93 36h0m15 14h0m23-35h0M40 77h0m79-2h0m151-61h0m-189 5h0m121 80h0m-64-59h0m-78 46h0m238-32h0m-43 38h0M156 9h0m134 16h0"
          opacity=".6"
        />
        <use href={'#' + id + '-star'} x="53" y="45" />
        <use href={'#' + id + '-star'} x="161" y="90" />
        <use href={'#' + id + '-star'} x="285" y="76" />
      </g>
      <g transform="translate(207 55) rotate(-19)">
        <ellipse rx="79" ry="15" stroke="var(--accent)" strokeOpacity=".55" />
        <ellipse rx="68" ry="11" stroke="var(--orbit-light)" strokeWidth="3" />
        <circle r="35" fill={'url(#' + id + ')'} />
        <g clipPath={'url(#' + id + '-disc)'}>
          <path
            d="M-39-21Q0-8 39-21M-39-16Q0-3 39-16M-39 14Q0 26 39 14"
            stroke="white"
            opacity=".25"
            strokeWidth="2"
          />
          <path
            d="M-42-10Q0 6 42-10M-42 23Q0 36 42 23"
            stroke="white"
            strokeWidth="6"
            opacity=".1"
          />
          <path
            d="M-6-40A37 37 0 0 1-28 29L-8 46H42V-42Z"
            fill="var(--orbit-shadow)"
            opacity=".42"
          />
        </g>
        <path
          d="M-68 0A68 11 0 0 0 68 0"
          stroke="var(--orbit-light)"
          strokeWidth="3"
        />
        <path d="M-79 0A79 15 0 0 0 79 0" stroke="var(--accent)" />
      </g>
      <circle cx="94" cy="70" r="7" fill={'url(#' + id + ')'} />
      <circle cx="254" cy="21" r="3" fill="var(--orbit-light)" />
    </svg>
  );
});
