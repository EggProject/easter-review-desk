import { createI18n } from "@videojs/react/i18n"
import hungarian from "@videojs/react/i18n/locales/hu"
import type { ComponentProps } from "react"
import {
  MediaPlayer,
  MediaPlayerControls,
  MediaPlayerControlsOverlay,
  MediaPlayerFullscreen,
  MediaPlayerPlay,
  MediaPlayerPlaybackSpeed,
  MediaPlayerSeek,
  MediaPlayerTime,
  MediaPlayerVideo,
} from "@/components/ui/media-player"

const { I18nProvider } = createI18n()

export function RecordingPlayer(
  props: Pick<
    ComponentProps<typeof MediaPlayerVideo>,
    "src" | "onLoadedMetadata" | "onTimeUpdate" | "onSeeked"
  >
) {
  return (
    <I18nProvider locale="hu" translations={hungarian}>
      <div className="aspect-video w-full">
        <MediaPlayer label="Felvétel lejátszása">
          <MediaPlayerVideo
            {...props}
            className="size-full"
            fallback={null}
            muted
            loop={false}
            autoPlay={false}
          />
          <MediaPlayerControls className="grid grid-cols-[auto_1fr_auto_auto]">
            <MediaPlayerControlsOverlay />
            <MediaPlayerSeek className="col-span-full" showChapter={false} />
            <MediaPlayerPlay />
            <MediaPlayerTime />
            <MediaPlayerPlaybackSpeed />
            <MediaPlayerFullscreen />
          </MediaPlayerControls>
        </MediaPlayer>
      </div>
    </I18nProvider>
  )
}
