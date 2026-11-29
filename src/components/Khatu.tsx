"use client";

// Khatu — VoiceKhata's mascot: a little red bahi-khata (ledger book) with a
// gold tie-string and a munim's pencil tucked behind its "ear".
// Pure SVG + CSS animations (see .khatu-* in globals.css), state-driven.

export type KhatuState = "resting" | "idle" | "listening" | "thinking" | "speaking" | "happy" | "confused";

const LABEL: Record<KhatuState, { hi: string; en: string }> = {
  resting: { hi: "आराम", en: "resting" },
  idle: { hi: "तैयार", en: "ready" },
  listening: { hi: "सुन रहा हूँ", en: "listening" },
  thinking: { hi: "सोच रहा हूँ", en: "thinking" },
  speaking: { hi: "बोल रहा हूँ", en: "speaking" },
  happy: { hi: "हो गया!", en: "done!" },
  confused: { hi: "समझा नहीं", en: "huh?" },
};

export function Khatu({ state = "idle", size = 120, label, lang = "hi", className = "" }: {
  state?: KhatuState; size?: number; label?: boolean; lang?: "hi" | "en"; className?: string;
}) {
  const eyesClosed = state === "resting";
  const happy = state === "happy";
  return (
    <figure className={`inline-flex flex-col items-center ${className}`} aria-label={`Khatu: ${LABEL[state].en}`} role="img">
      <svg viewBox="0 0 140 140" width={size} height={size} className={`khatu khatu-${state}`} overflow="visible">
        {/* ground shadow */}
        <ellipse className="k-shadow" cx="70" cy="128" rx="34" ry="5" fill="#1d2438" opacity="0.12" />

        {/* listening waves */}
        <g className="k-waves" fill="none" stroke="#e8890c" strokeWidth="3" strokeLinecap="round">
          <path d="M18 56 q-8 14 0 28" /><path d="M8 50 q-12 20 0 40" />
          <path d="M122 56 q8 14 0 28" /><path d="M132 50 q12 20 0 40" />
        </g>

        <g className="k-body">
          {/* feet */}
          <g fill="#1d2438">
            <rect className="k-foot-l" x="48" y="114" width="14" height="9" rx="4.5" />
            <rect className="k-foot-r" x="78" y="114" width="14" height="9" rx="4.5" />
          </g>
          {/* arms */}
          <g stroke="#1d2438" strokeWidth="6" strokeLinecap="round" fill="none">
            <path className="k-arm-l" d="M30 78 q-12 6 -14 18" />
            <path className="k-arm-r" d="M110 78 q12 6 14 18" />
          </g>

          {/* pages peeking (cream edge) */}
          <rect x="36" y="30" width="74" height="88" rx="10" fill="#fbf0d6" />
          <g className="k-pages" stroke="#e3d3ad" strokeWidth="1.5">
            <line x1="106" y1="40" x2="106" y2="110" /><line x1="103" y1="38" x2="103" y2="112" />
          </g>
          {/* cover */}
          <rect x="28" y="26" width="76" height="92" rx="12" fill="#b3261e" />
          {/* spine */}
          <rect x="28" y="26" width="14" height="92" rx="7" fill="#8c1b15" />
          <g stroke="#e8b34a" strokeWidth="2" opacity="0.9">
            <line x1="31" y1="40" x2="39" y2="40" /><line x1="31" y1="104" x2="39" y2="104" />
          </g>
          {/* gold tie string, wrapping the book */}
          <path d="M42 92 L104 92" stroke="#e8b34a" strokeWidth="4" />
          <g className="k-knot">
            <circle cx="88" cy="92" r="4.5" fill="#e8b34a" />
            <path d="M88 92 q-6 10 -2 16 M88 92 q7 9 5 16" stroke="#e8b34a" strokeWidth="3" fill="none" strokeLinecap="round" />
          </g>
          {/* small diamond motif on the cover */}
          <path d="M66 100 l5 -5 l5 5 l-5 5z" fill="#e8b34a" opacity="0.55" />

          {/* pencil behind the ear */}
          <g className="k-pencil">
            <rect x="92" y="6" width="9" height="34" rx="2" fill="#e8890c" transform="rotate(28 96 23)" />
            <path d="M104 38 l6 9 l-9 -3z" fill="#fbf0d6" transform="rotate(0)" />
            <circle cx="108" cy="45" r="1.8" fill="#1d2438" />
            <rect x="86" y="4" width="9" height="6" rx="2" fill="#f4a3a0" transform="rotate(28 96 23)" />
          </g>

          {/* face */}
          <g className="k-face">
            <ellipse className="k-cheek" cx="50" cy="72" rx="6" ry="3.5" fill="#f08a5d" opacity={happy ? 0.95 : 0.55} />
            <ellipse className="k-cheek" cx="88" cy="72" rx="6" ry="3.5" fill="#f08a5d" opacity={happy ? 0.95 : 0.55} />
            {eyesClosed ? (
              <g stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none">
                <path d="M47 60 q6 5 12 0" /><path d="M79 60 q6 5 12 0" />
              </g>
            ) : happy ? (
              <g stroke="#fff" strokeWidth="3.5" strokeLinecap="round" fill="none">
                <path d="M47 62 q6 -7 12 0" /><path d="M79 62 q6 -7 12 0" />
              </g>
            ) : (
              <g className="k-eyes">
                <ellipse cx="53" cy="59" rx="8" ry={state === "listening" ? 9.5 : 8.5} fill="#fff" />
                <ellipse cx="85" cy="59" rx="8" ry={state === "listening" ? 9.5 : 8.5} fill="#fff" />
                <g className="k-pupils" fill="#1d2438">
                  <circle cx="54" cy="60" r="4" /><circle cx="86" cy="60" r="4" />
                  <circle cx="55.5" cy="58.3" r="1.3" fill="#fff" /><circle cx="87.5" cy="58.3" r="1.3" fill="#fff" />
                </g>
                <g className="k-lids" fill="#b3261e">
                  <rect x="44" y="49" width="18" height="0" /><rect x="76" y="49" width="18" height="0" />
                </g>
              </g>
            )}
            {/* eyebrows */}
            <g className="k-brows" stroke="#5c0f0b" strokeWidth="2.5" strokeLinecap="round">
              <path d={state === "confused" ? "M46 46 l12 -3" : "M46 46 q7 -4 14 0"} />
              <path d={state === "confused" ? "M80 44 l12 4" : "M78 46 q7 -4 14 0"} />
            </g>
            {/* mouth */}
            {state === "speaking" ? (
              <ellipse className="k-mouth-talk" cx="69" cy="80" rx="6" ry="4.5" fill="#5c0f0b" />
            ) : happy ? (
              <path d="M58 76 q11 13 22 0z" fill="#5c0f0b" />
            ) : state === "confused" ? (
              <path d="M60 81 q4 -4 8 0 q4 4 8 0" stroke="#5c0f0b" strokeWidth="2.5" fill="none" strokeLinecap="round" />
            ) : state === "listening" ? (
              <ellipse cx="69" cy="80" rx="3.5" ry="3" fill="#5c0f0b" />
            ) : (
              <path d="M62 78 q7 6 14 0" stroke="#5c0f0b" strokeWidth="2.5" fill="none" strokeLinecap="round" />
            )}
          </g>
        </g>

        {/* state overlays */}
        <g className="k-zzz" fill="#8a8f9e" fontWeight="700" fontFamily="var(--font-inter), sans-serif">
          <text x="104" y="30" fontSize="12">z</text><text x="112" y="20" fontSize="9">z</text>
        </g>
        <g className="k-dots" fill="#2f3d8f">
          <circle cx="58" cy="12" r="3.5" /><circle cx="70" cy="12" r="3.5" /><circle cx="82" cy="12" r="3.5" />
        </g>
        <g className="k-sparkles" fill="#e8890c">
          <path d="M18 30 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2 l6 -2z" />
          <path d="M120 66 l1.5 4.5 l4.5 1.5 l-4.5 1.5 l-1.5 4.5 l-1.5 -4.5 l-4.5 -1.5 l4.5 -1.5z" />
          <path d="M24 100 l1.2 3.6 l3.6 1.2 l-3.6 1.2 l-1.2 3.6 l-1.2 -3.6 l-3.6 -1.2 l3.6 -1.2z" />
        </g>
        <text className="k-question" x="112" y="34" fontSize="22" fontWeight="800" fill="#2f3d8f" fontFamily="var(--font-inter), sans-serif">?</text>
      </svg>
      {label && <figcaption className="mt-1 text-xs font-semibold text-ink-3">{LABEL[state][lang]}</figcaption>}
    </figure>
  );
}
