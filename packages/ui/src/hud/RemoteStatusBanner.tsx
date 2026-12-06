import { t, type Locale } from "@guildmark/core";
import { Rubric } from "../kit/Buttons";
import type { RemoteStatus } from "../store/types";

/** Guest-only notice that the link to the host's table is down; absent while connected. */
export function RemoteStatusBanner({ status, locale }: { status: RemoteStatus; locale: Locale }) {
  if (status === null) return null;
  return (
    <section class="gm-card gm-remote-status" role="status" aria-live="polite" data-status={status}>
      <Rubric>{t(`remote.${status}`, locale)}</Rubric>
      <p class="gm-aux">{t(`remote.${status}_hint`, locale)}</p>
    </section>
  );
}
