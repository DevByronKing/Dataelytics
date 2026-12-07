import React from 'react'

type IconProps = { className?: string; size?: number }

const Svg = ({
  children,
  className = 'w-4 h-4',
  size,
}: IconProps & { children: React.ReactNode }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.85}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    style={size ? { width: size, height: size } : undefined}
    aria-hidden="true"
  >
    {children}
  </svg>
)

export const Icons = {
  Home: (p: IconProps) => (
    <Svg {...p}><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20a1 1 0 0 0 1 1h4.5v-6h3v6H18a1 1 0 0 0 1-1V9.5" /></Svg>
  ),
  Dashboard: (p: IconProps) => (
    <Svg {...p}><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="5" rx="2" /><rect x="13" y="10" width="8" height="11" rx="2" /><rect x="3" y="13" width="8" height="8" rx="2" /></Svg>
  ),
  Truck: (p: IconProps) => (
    <Svg {...p}><path d="M3 6h11v10H3z" /><path d="M14 9h4l3 3v4h-7z" /><circle cx="7.5" cy="17.5" r="2" /><circle cx="17.5" cy="17.5" r="2" /></Svg>
  ),
  Factory: (p: IconProps) => (
    <Svg {...p}><path d="M3 21V9l6 4V9l6 4V5h6v16H3z" /><path d="M7 17h2M12 17h2M17 17h2M17 13h2M17 9h2" /></Svg>
  ),
  Trend: (p: IconProps) => (
    <Svg {...p}><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></Svg>
  ),
  Box: (p: IconProps) => (
    <Svg {...p}><path d="M12 2 3.5 6.5v11L12 22l8.5-4.5v-11L12 2z" /><path d="M3.5 6.5 12 11l8.5-4.5M12 11v11" /></Svg>
  ),
  Radio: (p: IconProps) => (
    <Svg {...p}><circle cx="12" cy="12" r="2.2" /><path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.5 5.5a9 9 0 0 0 0 13M18.5 5.5a9 9 0 0 1 0 13" /></Svg>
  ),
  Route: (p: IconProps) => (
    <Svg {...p}><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="6" r="2.5" /><path d="M8.5 18H13a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h4.5" /></Svg>
  ),
  Cpu: (p: IconProps) => (
    <Svg {...p}><rect x="6" y="6" width="12" height="12" rx="2" /><rect x="9.5" y="9.5" width="5" height="5" rx="1" /><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" /></Svg>
  ),
  Star: (p: IconProps) => (
    <Svg {...p}><path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.8 1-6.1-4.4-4.3 6.1-.9L12 3z" /></Svg>
  ),
  Users: (p: IconProps) => (
    <Svg {...p}><circle cx="9" cy="8" r="3.5" /><path d="M3 19.5c0-3 2.7-5 6-5s6 2 6 5" /><circle cx="17" cy="9" r="2.5" /><path d="M17.5 14.7c2 .4 3.5 1.8 3.5 3.8" /></Svg>
  ),
  Tv: (p: IconProps) => (
    <Svg {...p}><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></Svg>
  ),
  Sparkles: (p: IconProps) => (
    <Svg {...p}><path d="M12 3l1.8 4.8L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.7L12 3z" /><path d="M19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2-2.2-.8 2.2-.8L19 15z" /></Svg>
  ),
  Sun: (p: IconProps) => (
    <Svg {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></Svg>
  ),
  Moon: (p: IconProps) => (
    <Svg {...p}><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" /></Svg>
  ),
  Building: (p: IconProps) => (
    <Svg {...p}><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M10 21v-3h4v3" /></Svg>
  ),
  Sliders: (p: IconProps) => (
    <Svg {...p}><path d="M4 6h16M4 12h16M4 18h16" /><circle cx="9" cy="6" r="2" fill="currentColor" /><circle cx="15" cy="12" r="2" fill="currentColor" /><circle cx="10" cy="18" r="2" fill="currentColor" /></Svg>
  ),
  Download: (p: IconProps) => (
    <Svg {...p}><path d="M12 3v12m0 0-4-4m4 4 4-4" /><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" /></Svg>
  ),
  Plus: (p: IconProps) => (
    <Svg {...p}><path d="M12 5v14M5 12h14" /></Svg>
  ),
  Check: (p: IconProps) => (
    <Svg {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></Svg>
  ),
  Alert: (p: IconProps) => (
    <Svg {...p}><path d="M12 3.5 2.6 19.5a1 1 0 0 0 .9 1.5h17a1 1 0 0 0 .9-1.5L12 3.5z" /><path d="M12 9.5v4.5M12 17h.01" /></Svg>
  ),
  Clock: (p: IconProps) => (
    <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.2 2" /></Svg>
  ),
  Activity: (p: IconProps) => (
    <Svg {...p}><path d="M3 12h4l2.5-7 5 14 2.5-7H21" /></Svg>
  ),
  ArrowUpRight: (p: IconProps) => (
    <Svg {...p}><path d="M7 17 17 7M9 7h8v8" /></Svg>
  ),
  Clipboard: (p: IconProps) => (
    <Svg {...p}><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4.5h6v2H9zM8.5 11h7M8.5 15h5" /></Svg>
  ),
  Dollar: (p: IconProps) => (
    <Svg {...p}><path d="M12 2v20M16.5 6.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 1.5 2.5 4.5 3.2 4.5 1.7 4.5 3.5-2 3.3-4.5 3.3-4.5-1.3-4.5-3" /></Svg>
  ),
}
