import { dayOf, DAYS_PER_YEAR, seasonOf, SEASONS, t, type Locale, type Season } from "@guildmark/core";

const FILL: Readonly<Record<Season, string>> = {
  spring: "#5f7a46",
  summer: "#b8913a",
  autumn: "#9a4a24",
  winter: "#4a6178",
};

const point = (fraction: number, radius: number): [number, number] => {
  const angle = fraction * 2 * Math.PI - Math.PI / 2;
  return [50 + radius * Math.cos(angle), 50 + radius * Math.sin(angle)];
};

function sector(index: number): string {
  const [x0, y0] = point(index / 4, 46);
  const [x1, y1] = point((index + 1) / 4, 46);
  return `M50 50L${x0.toFixed(2)} ${y0.toFixed(2)}A46 46 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}Z`;
}

export interface SeasonWheelProps {
  readonly minute: number;
  readonly locale: Locale;
  /** Rendered pixel size. */
  readonly size?: number;
  /** Large wheels list the season names beneath, as HTML so the type never scales down. */
  readonly legend?: boolean;
}

export function SeasonWheel({ minute, locale, size = 36, legend = false }: SeasonWheelProps) {
  const active = seasonOf(minute);
  const day = dayOf(minute);
  const [markerX, markerY] = point((((day - 1) % DAYS_PER_YEAR) + 0.5) / DAYS_PER_YEAR, 38);
  const label = `${t(`season.${active}`, locale)}, ${t("hud.day", locale, { day })}`;
  return (
    <figure class="gm-wheel" data-season={active}>
      <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={label}>
        <title>{label}</title>
        {SEASONS.map((season, index) => (
          <path
            key={season}
            d={sector(index)}
            fill={FILL[season]}
            opacity={season === active ? 1 : 0.35}
            stroke={season === active ? "#f0d58a" : "#6d5a34"}
            stroke-width={season === active ? 3 : 1}
          />
        ))}
        <circle cx="50" cy="50" r="12" fill="#171310" stroke="#c9a24a" stroke-width="2" />
        <circle cx={markerX.toFixed(2)} cy={markerY.toFixed(2)} r="5" fill="#efe4cc" stroke="#171310" stroke-width="2" />
      </svg>
      {legend && (
        <figcaption class="gm-wheel-legend">
          {SEASONS.map((season) => (
            <span key={season} aria-current={season === active ? "true" : undefined}>
              <i style={{ background: FILL[season] }} />
              {t(`season.${season}`, locale)}
            </span>
          ))}
        </figcaption>
      )}
    </figure>
  );
}
