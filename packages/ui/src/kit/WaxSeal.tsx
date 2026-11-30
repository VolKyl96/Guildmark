import { t, type Locale } from "@guildmark/core";

export interface WaxSealProps {
  readonly status: "sealed" | "broken";
  readonly locale: Locale;
}

/** The outer box is byte-identical in both states, so breaking a seal never shifts layout. */
const FRAME_STYLE = "width:96px;height:96px;min-width:96px;flex:0 0 96px";

const BLOB =
  "M48 5C57 4 62 11 71 13C81 16 84 24 86 33C93 40 92 49 89 57C91 68 83 74 76 79C70 89 60 88 52 91C43 94 36 88 27 86C17 84 15 75 10 67C3 60 6 50 7 43C5 32 14 26 19 19C26 10 37 11 48 5Z";

function Relief() {
  return (
    <g>
      <path d={BLOB} fill="#8e2418" stroke="#5a140c" stroke-width="2" />
      <circle cx="48" cy="48" r="29" fill="#a32e1f" stroke="#631810" stroke-width="3" />
      <circle cx="48" cy="48" r="24" fill="none" stroke="#d0624a" stroke-width="1" stroke-dasharray="2 3" />
      {/* Heraldic shield with a guild star, pressed in relief. */}
      <path d="M35 33H61V50C61 60 54 65 48 68C42 65 35 60 35 50Z" fill="#7a1d12" stroke="#d0624a" stroke-width="1.5" />
      <path d="M48 39L51 47H59L52.5 52L55 60L48 55L41 60L43.5 52L37 47H45Z" fill="#c4503a" />
      <path d="M20 30C26 19 37 13 49 13" fill="none" stroke="#e08a72" stroke-width="2.5" stroke-linecap="round" opacity="0.6" />
    </g>
  );
}

/** Jagged cleft shared by both halves. */
const LEFT_HALF = "0,0 52,0 43,27 55,45 42,64 51,96 0,96";
const RIGHT_HALF = "52,0 96,0 96,96 51,96 42,64 55,45 43,27";

export function WaxSeal({ status, locale }: WaxSealProps) {
  const label = t(status === "sealed" ? "pact.sealed" : "pact.broken", locale);
  // Clip ids are shared by every seal; the geometry is identical, so that is harmless.
  return (
    <div class="gm-wax-seal" style={FRAME_STYLE}>
      <svg viewBox="0 0 96 96" width="96" height="96" role="img" aria-label={label} data-seal={status}>
        <title>{label}</title>
        {status === "sealed" ? (
          <Relief />
        ) : (
          <g>
            <defs>
              <clipPath id="gm-seal-left">
                <polygon points={LEFT_HALF} />
              </clipPath>
              <clipPath id="gm-seal-right">
                <polygon points={RIGHT_HALF} />
              </clipPath>
            </defs>
            <g transform="translate(-4 2) rotate(-7 48 80)">
              <g clip-path="url(#gm-seal-left)">
                <Relief />
              </g>
            </g>
            <g transform="translate(4 -1) rotate(8 48 80)">
              <g clip-path="url(#gm-seal-right)">
                <Relief />
              </g>
            </g>
            <path d="M24 71L31 66M70 22L63 28" stroke="#5a140c" stroke-width="1.5" />
          </g>
        )}
      </svg>
    </div>
  );
}
