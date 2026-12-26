type P = { size?: number; className?: string };

function base(props: P) {
  return {
    width: props.size ?? 20,
    height: props.size ?? 20,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: props.className,
    'aria-hidden': true,
  };
}

export const PlusIcon = (p: P) => (
  <svg {...base(p)} strokeWidth={2.4}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const SearchIcon = (p: P) => (
  <svg {...base(p)}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.2-3.2" />
  </svg>
);

export const PinIcon = (p: P & { filled?: boolean }) => (
  <svg {...base(p)} fill={p.filled ? 'currentColor' : 'none'}>
    <path d="M9 4h6l-1 7 3 3H7l3-3-1-7Z" />
    <path d="M12 14v7" />
  </svg>
);

export const PaperclipIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="m20 12.5-8.5 8.5a5 5 0 0 1-7-7L13 5.5a3.5 3.5 0 0 1 5 5L9.5 19a2 2 0 0 1-3-3l7-7" />
  </svg>
);

export const FileTextIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M6 3h8l4 4v14H6Z" />
    <path d="M14 3v4h4" />
    <path d="M9 12h6M9 16h6" />
  </svg>
);

export const PdfIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M6 3h8l4 4v14H6Z" />
    <path d="M14 3v4h4" />
    <text x="12" y="19" textAnchor="middle" fontSize="7" fontWeight="800" fill="currentColor" stroke="none" fontFamily="Arial, sans-serif">
      PDF
    </text>
  </svg>
);

export const DownloadIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 4v11m0 0 4-4m-4 4-4-4" />
    <path d="M4 19h16" />
  </svg>
);

export const TrashIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m3 0-1 13H8L7 7" />
    <path d="M10 11v5M14 11v5" />
  </svg>
);

export const BackIcon = (p: P) => (
  <svg {...base(p)} strokeWidth={2.2}>
    <path d="M4 12h15m0 0-6-6m6 6-6 6" />
  </svg>
);

export const XIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

export const ShareIcon = (p: P) => (
  <svg {...base(p)}>
    <circle cx="6" cy="12" r="2.5" />
    <circle cx="17" cy="5" r="2.5" />
    <circle cx="17" cy="19" r="2.5" />
    <path d="m8.2 10.8 6.5-4.4M8.2 13.2l6.5 4.4" />
  </svg>
);

export const CopyIcon = (p: P) => (
  <svg {...base(p)}>
    <rect x="9" y="9" width="12" height="12" rx="2.5" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);

export const ImageIcon = (p: P) => (
  <svg {...base(p)}>
    <rect x="3" y="5" width="18" height="14" rx="2.5" />
    <circle cx="9" cy="10" r="1.6" />
    <path d="m4 18 5-5 3 3 4-4 4 4" />
  </svg>
);

export const FileIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M6 3h8l4 4v14H6Z" />
    <path d="M14 3v4h4" />
  </svg>
);

export const CheckIcon = (p: P) => (
  <svg {...base(p)} strokeWidth={2.4}>
    <path d="m4.5 12.5 5 5L20 6.5" />
  </svg>
);

export const DatabaseIcon = (p: P) => (
  <svg {...base(p)}>
    <ellipse cx="12" cy="5.5" rx="7.5" ry="2.8" />
    <path d="M4.5 5.5v13c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8v-13" />
    <path d="M4.5 12c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8" />
  </svg>
);

export const BookIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M5 3h13a1 1 0 0 1 1 1v16H6a1 1 0 0 1-1-1V3Z" />
    <path d="M5 17a2 2 0 0 1 2-2h12" />
    <path d="M9 7h6" />
  </svg>
);

export const FolderIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
  </svg>
);

export const FolderOpenIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="m2.5 9 1.8-2.2A2 2 0 0 1 5.8 6h3.4l2 2.5h9.3a2 2 0 0 1 2 2.2L21 18a2 2 0 0 1-2 1.7H6.2a2 2 0 0 1-2-1.7L2.5 9Z" />
    <path d="M2.5 9.5 4 17.5A2 2 0 0 0 6 19h12a2 2 0 0 0 2-1.5l1.5-8" />
  </svg>
);

export const UploadIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 16V4m0 0 4 4m-4-4L8 8" />
    <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
  </svg>
);

export const SaveIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M5 3h11l3 3v15H5Z" />
    <path d="M8 3v5h7V3" />
    <rect x="8" y="14" width="8" height="7" rx="1" />
  </svg>
);

export const SlidersIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M5 7h9M18 7h1M5 12h3M12 12h7M5 17h11M20 17h-1" />
    <circle cx="16" cy="7" r="2.2" />
    <circle cx="10" cy="12" r="2.2" />
    <circle cx="18" cy="17" r="2.2" />
  </svg>
);

export const LayoutGridIcon = (p: P) => (
  <svg {...base(p)}>
    <rect x="4" y="4" width="7" height="7" rx="1.8" />
    <rect x="13" y="4" width="7" height="7" rx="1.8" />
    <rect x="4" y="13" width="7" height="7" rx="1.8" />
    <rect x="13" y="13" width="7" height="7" rx="1.8" />
  </svg>
);

export const LayoutListIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M9 6.5h11M9 12h11M9 17.5h11" />
    <circle cx="4.5" cy="6.5" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="4.5" cy="12" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="4.5" cy="17.5" r="1.1" fill="currentColor" stroke="none" />
  </svg>
);

export const LayoutLargeIcon = (p: P) => (
  <svg {...base(p)}>
    <rect x="4" y="5" width="16" height="14" rx="2.5" />
    <path d="M8.5 10h7M8.5 14h4.5" />
  </svg>
);

export const PaletteIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.8 0-.9-.7-1.4-.7-2.3 0-1 .8-1.7 1.9-1.7H17a4 4 0 0 0 4-4c0-4.7-4-8.2-9-8.2Z" />
    <circle cx="7.5" cy="10.5" r="1" fill="currentColor" stroke="none" />
    <circle cx="12" cy="7.5" r="1" fill="currentColor" stroke="none" />
    <circle cx="16" cy="10.5" r="1" fill="currentColor" stroke="none" />
  </svg>
);
