import Link from "next/link";

export const SITE_NAME = "OAuth Guide";

/** The mark: a key with a face. Same drawing as src/app/icon.svg (the favicon). */
export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="4 2 57 57" aria-hidden>
      <rect x="34" y="26" width="25" height="9" rx="4.5" fill="#F7B500" />
      <rect x="45" y="31" width="5" height="11" rx="2" fill="#F7B500" />
      <rect x="53" y="31" width="5" height="8" rx="2" fill="#F7B500" />
      <circle cx="23" cy="30.5" r="17" fill="#F7B500" />
      <circle cx="14.5" cy="34" r="2.6" fill="#FF8A80" opacity=".75" />
      <circle cx="31.5" cy="34" r="2.6" fill="#FF8A80" opacity=".75" />
      <circle cx="18" cy="28" r="2.4" fill="#2B2118" />
      <circle cx="28" cy="28" r="2.4" fill="#2B2118" />
      <path d="M19.5 34.5 Q23 38 26.5 34.5" fill="none" stroke="#2B2118" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function Brand() {
  return (
    <Link href="/" className="group inline-flex items-center gap-2" aria-label={`${SITE_NAME} home`}>
      <span className="transition-transform group-hover:-rotate-12">
        <BrandMark />
      </span>
      <span className="text-[15px] font-semibold tracking-[-0.01em]">{SITE_NAME}</span>
    </Link>
  );
}
