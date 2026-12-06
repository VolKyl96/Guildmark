import type { ActiveCondition, DynastyHeraldry, PlayerWorldView } from "@guildmark/core";
import { GUILD_IDS } from "@guildmark/core";

export type AgeStage = "youth" | "prime" | "elder";
export type PortraitRegalia = "burgomaster" | "tribune" | "alderman" | null;

export interface MemberPortraitProps {
  readonly memberId: string;
  readonly name: string;
  readonly sex: "m" | "f";
  readonly ageYears: number;
  readonly heraldry: DynastyHeraldry;
  readonly isHead?: boolean;
  readonly conditions?: readonly ActiveCondition[];
  readonly regalia?: PortraitRegalia;
  readonly memorial?: boolean;
  /** Optional 4K portrait atlas URL layered under the gold-leaf bezel when present on disk. */
  readonly portraitUrl?: string;
  readonly size?: number;
}

const ILLNESS_IDS = new Set(["fever", "flux", "chill", "poisoned"]);
const YOUTH_HAIR = ["#5c3822", "#7d4f28", "#342218", "#9a6c32"] as const;
const PRIME_HAIR = ["#472919", "#2a1c14", "#6b3e24", "#584434"] as const;
const SKIN_TONES = ["#dfc4a2", "#d6b792", "#e4ccb0", "#cca782"] as const;

export function ageStageOf(ageYears: number): AgeStage {
  if (ageYears < 25) return "youth";
  if (ageYears < 50) return "prime";
  return "elder";
}

export function deriveMemberRegalia(view: PlayerWorldView, dynastyId: string, isHead: boolean): PortraitRegalia {
  if (!isHead) return null;
  if (view.magistrat.offices.burgomaster.holderDynastyId === dynastyId) return "burgomaster";
  if (view.magistrat.offices.peoples_tribune.holderDynastyId === dynastyId) return "tribune";
  if (GUILD_IDS.some((g) => view.coalitions[g].aldermanDynastyId === dynastyId)) return "alderman";
  return null;
}

/** Deterministic FNV-1a 32-bit hash for reproducible Black Hours likeness from member id. */
function hashId32(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Illuminated "Black Hours" medallion portrait rendered in deterministic vector craft
 * across youth (<25), prime (25-49), and elder (50+) age stages with zero CLS.
 */
export function MemberPortrait({
  memberId,
  name,
  sex,
  ageYears,
  heraldry,
  isHead = false,
  conditions = [],
  regalia = null,
  memorial = false,
  portraitUrl,
  size = 56,
}: MemberPortraitProps) {
  const stage = ageStageOf(ageYears);
  const h = hashId32(memberId);
  const hasScar = conditions.some((c) => c.id === "battle_scar");
  const isIll = conditions.some((c) => ILLNESS_IDS.has(c.id));

  const jawShift = (h % 3) - 1; // -1..1 px silhouette variation
  const hairVariant = (h >>> 4) % 3;
  const hasBeard = sex === "m" && stage !== "youth" && (stage === "elder" || ((h >>> 7) % 3) !== 0);
  const browTilt = ((h >>> 10) % 3) - 1;

  const skin = memorial ? "#c6b59d" : isIll ? "#abb08d" : SKIN_TONES[h % SKIN_TONES.length];
  const hair = memorial
    ? "#7b7061"
    : stage === "elder"
      ? "#d6d0c4"
      : (stage === "youth" ? YOUTH_HAIR : PRIME_HAIR)[(h >>> 2) % 4];
  const tunicMain = memorial ? "#3c3228" : heraldry.primaryHex;
  const tunicTrim = memorial ? "#9e8b69" : heraldry.accentHex;
  const haloBg = memorial ? "#241e18" : "#171310";
  const shoulderW = stage === "youth" ? 13 : stage === "prime" ? 16 : 17;
  const rimStroke = isHead ? "#f0d58a" : "#c9a24a";

  // Identical box dimensions across all states guarantee zero layout shift (Zero CLS).
  const frameStyle = `width:${size}px;height:${size}px;min-width:${size}px;flex:0 0 ${size}px`;

  return (
    <div
      class="gm-portrait"
      style={frameStyle}
      data-member-portrait={memberId}
      data-age-stage={stage}
      data-regalia={regalia ?? undefined}
      data-has-scar={hasScar ? "true" : undefined}
      data-memorial={memorial ? "true" : undefined}
    >
      {portraitUrl && <img class="gm-portrait-img" src={portraitUrl} alt={name} width={size} height={size} />}
      <svg viewBox="0 0 64 64" width={size} height={size} role="img" aria-label={name}>
        <title>{name}</title>
        {/* Obsidian & heraldic medallion ground */}
        <circle cx="32" cy="32" r="29" fill={haloBg} stroke={rimStroke} stroke-width={isHead ? "2.4" : "1.8"} />
        <path d="M8 32A24 24 0 0 1 56 32Z" fill={tunicMain} opacity={portraitUrl ? "0.18" : "0.42"} />
        <path d="M12 38A22 22 0 0 0 52 38Z" fill={tunicTrim} opacity={portraitUrl ? "0.1" : "0.18"} />
        <circle cx="32" cy="32" r="25" fill="none" stroke="#c9a24a" stroke-width="0.9" opacity="0.65" />

        {!portraitUrl && (
          <g opacity={memorial ? "0.9" : "1"}>
            {/* Tunic & mantle scaled to life stage */}
            <path
              d={`M${32 - shoulderW} 56C${32 - shoulderW + 2} 45 ${32 - 8} 43 32 43C${32 + 8} 43 ${32 + shoulderW - 2} 45 ${32 + shoulderW} 56Z`}
              fill={tunicMain}
              stroke="#100d0b"
              stroke-width="1.3"
            />
            {/* Collar / gorget */}
            <path
              d={`M25 44Q32 ${stage === "elder" ? 50 : 48} 39 44`}
              fill="none"
              stroke={tunicTrim}
              stroke-width={stage === "elder" ? "2.8" : "2"}
              stroke-linecap="round"
            />

            {/* Back hair / medieval wimple or cap */}
            {sex === "f" ? (
              <path
                d="M20 26C19 16 25 11 32 11C39 11 45 16 44 26L45 40C41 42 38 40 37 36H27C26 40 23 42 19 40Z"
                fill={stage === "prime" && hairVariant === 1 ? tunicMain : hair}
                stroke="#100d0b"
                stroke-width="1.1"
              />
            ) : (
              <path
                d={`M21 27C21 16 25 12 32 12C39 12 43 16 43 27Z`}
                fill={hair}
              />
            )}

            {/* Neck */}
            <rect x="28" y="36" width="8" height="9" rx="3" fill={skin} />

            {/* Face silhouette */}
            <path
              d={`M${23 + jawShift} 25C${23 + jawShift} 18 27 15 32 15C37 15 ${41 - jawShift} 18 ${41 - jawShift} 25C${41 - jawShift} 34 ${37 - jawShift} 39 32 40C${27 + jawShift} 39 ${23 + jawShift} 34 ${23 + jawShift} 25Z`}
              fill={skin}
              stroke="#4d3928"
              stroke-width="1.1"
            />

            {/* Crown/cap or parted hair highlight */}
            {sex === "f" && stage !== "youth" ? (
              <path d="M21 21C25 13 39 13 43 21C38 19 26 19 21 21Z" fill="#efe4cc" opacity="0.88" stroke="#6c5942" stroke-width="0.9" />
            ) : hairVariant === 2 && sex === "m" ? (
              <path d="M21 20C23 12 41 12 43 20Z" fill={tunicMain} stroke={tunicTrim} stroke-width="1" />
            ) : (
              <path d="M22 23C24 16 30 15 35 16C39 16 41 19 42 23C39 20 26 20 22 23Z" fill={hair} />
            )}

            {/* Eyes & brows */}
            <path d={`M25.5 ${24.5 + browTilt * 0.5}L29.5 24.5M34.5 24.5L38.5 ${24.5 + browTilt * 0.5}`} stroke="#3c2a1d" stroke-width="1.2" stroke-linecap="round" />
            <circle cx="27.5" cy="27" r="1.15" fill="#1d1510" />
            <circle cx="36.5" cy="27" r="1.15" fill="#1d1510" />

            {/* Nose & mouth */}
            <path d="M32 26V31.5L30.8 32.3" fill="none" stroke="#6c503a" stroke-width="1.05" stroke-linecap="round" />
            <path d="M29 34.8Q32 35.8 35 34.8" fill="none" stroke="#75493a" stroke-width="1.15" stroke-linecap="round" />

            {/* Elder wisdom lines */}
            {stage === "elder" && (
              <g stroke="#6a523e" stroke-width="0.8" opacity="0.7" fill="none">
                <path d="M24 29Q26 32 27 33" />
                <path d="M40 29Q38 32 37 33" />
                <path d="M28 21.5H36" />
              </g>
            )}

            {/* Male beard by stage */}
            {hasBeard && (
              <path
                d={
                  stage === "elder"
                    ? "M24 31C24 39 28 45 32 45C36 45 40 39 40 31C38 34 35 36 32 36C29 36 26 34 24 31Z"
                    : "M24.5 32C25.5 38 29 41.5 32 41.5C35 41.5 38.5 38 39.5 32C37.5 35.5 34.5 37 32 37C29.5 37 26.5 35.5 24.5 32Z"
                }
                fill={hair}
                opacity="0.92"
              />
            )}

            {/* Illness shadow under eyes */}
            {isIll && (
              <g stroke="#53573f" stroke-width="1" opacity="0.75">
                <path d="M26 29.2H29" />
                <path d="M35 29.2H38" />
              </g>
            )}
          </g>
        )}

        {/* Battle scar badge overlay */}
        {hasScar && (
          <g>
            <path d="M34.5 23L39.5 32.5" stroke="#c8432f" stroke-width="1.6" stroke-linecap="round" />
            <path d="M35 26.2L38 25.4M36.5 29.5L39.2 28.8" stroke="#8e2418" stroke-width="1" stroke-linecap="round" />
          </g>
        )}

        {/* Magistrat & Guild Regalia */}
        {regalia === "burgomaster" && (
          <g fill="none" stroke="#f0d58a">
            <path d="M19 46Q32 57 45 46" stroke-width="2.4" stroke-dasharray="2.5 1.8" />
            <circle cx="32" cy="52" r="3" fill="#f0d58a" stroke="#7d5d1d" stroke-width="1" />
          </g>
        )}
        {regalia === "tribune" && (
          <g>
            <path d="M22 44L39 55" stroke="#b83a2a" stroke-width="3.2" stroke-linecap="round" />
            <circle cx="29" cy="48.5" r="2.6" fill="#c9a24a" stroke="#261d15" stroke-width="0.8" />
          </g>
        )}
        {regalia === "alderman" && (
          <path d="M32 45L33.5 48.5H37L34.2 50.6L35.2 54L32 52L28.8 54L29.8 50.6L27 48.5H30.5Z" fill="#f0d58a" stroke="#55432f" stroke-width="0.7" />
        )}

        {/* Head-of-house cardinal gold finials */}
        {isHead && (
          <g fill="#f0d58a">
            <circle cx="32" cy="3" r="2" />
            <circle cx="3" cy="32" r="1.4" />
            <circle cx="61" cy="32" r="1.4" />
          </g>
        )}
      </svg>
    </div>
  );
}
