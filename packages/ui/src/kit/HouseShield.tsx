export function HouseShield({ primary, accent }: { readonly primary: string; readonly accent: string }) {
  return (
    <svg class="gm-shield" viewBox="0 0 32 38" width="32" height="38" aria-hidden="true">
      <path d="M2 2H30V20C30 29 22 34 16 36C10 34 2 29 2 20Z" fill={primary} stroke={accent} stroke-width="2" />
      <path d="M16 8L19 16H27L20.5 21L23 29L16 24L9 29L11.5 21L5 16H13Z" fill={accent} />
    </svg>
  );
}
