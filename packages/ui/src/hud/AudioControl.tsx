import { useEffect, useState } from "preact/hooks";
import { t, type Locale } from "@guildmark/core";
import {
  getAudioSettings,
  subscribeAudioSettings,
  toggleAudioMute,
  updateAudioSettings,
  type AudioChannel,
} from "../audio/audioBus";
import { CodexButton } from "../kit/Buttons";

const CHANNELS: readonly AudioChannel[] = ["master", "ambience", "foley"];

/** Isolated TopBar sound control & mixer popover: local subscription never re-renders TopBar or StageViewport. */
export function AudioControl({ locale }: { readonly locale: Locale }) {
  const [audio, setAudio] = useState(getAudioSettings);
  const [open, setOpen] = useState(false);

  useEffect(() => subscribeAudioSettings(() => setAudio(getAudioSettings())), []);

  return (
    <div class="gm-audio-control">
      <div class="gm-segment">
        <CodexButton
          variant="ghost"
          data-audio-mute="true"
          aria-pressed={audio.muted}
          aria-label={t("audio.toggle_mute", locale)}
          title={t("audio.toggle_mute", locale)}
          onClick={() => toggleAudioMute()}
        >
          {audio.muted ? "🔇" : "♫"}
        </CodexButton>
        <CodexButton
          variant="ghost"
          data-audio-mixer-toggle="true"
          aria-pressed={open}
          aria-label={t("audio.mixer", locale)}
          title={t("audio.mixer", locale)}
          onClick={() => setOpen((was) => !was)}
        >
          ▾
        </CodexButton>
      </div>
      {open && (
        <div class="gm-card gm-audio-popover" data-audio-mixer="true">
          {CHANNELS.map((ch) => {
            const pct = Math.round(audio[ch] * 100);
            return (
              <label key={ch} class="gm-audio-row">
                <span class="gm-aux">{t(`audio.${ch}`, locale)}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={pct}
                  onInput={(e) => updateAudioSettings({ [ch]: Number(e.currentTarget.value) / 100, muted: false })}
                />
                <span class="gm-aux gm-num">{pct}%</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
