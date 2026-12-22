"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { useIsoLayoutEffect } from "@base-ui/utils/useIsoLayoutEffect";
import {
  AirPlayButton,
  BufferingIndicator,
  CaptionsButton,
  CastButton,
  Container,
  Controls,
  createPlayer,
  type DeriveCustomStatus,
  Dialog,
  ErrorDialog,
  FullscreenButton,
  Gesture,
  Hotkey,
  isMediaSeekCapable,
  type MediaResolution,
  type MediaTextTrack,
  MuteButton,
  PiPButton,
  PlayButton,
  SeekButton,
  SeekIndicator,
  Slider,
  StatusAnnouncer,
  StatusIndicator,
  Time,
  TimeSlider,
  Tooltip,
  useAudioTrackOptions,
  useCaptionsOptions,
  useContainer,
  useHotkey,
  useHotkeyShortcut,
  usePlaybackRateOptions,
  useQualityOptions,
  useTranslator,
  VolumeIndicator,
  VolumeSlider,
} from "@videojs/react";
import { Audio } from "@videojs/react/audio";
import { Video, videoFeatures } from "@videojs/react/video";
import { cn } from "cn";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { useDirection } from "@/components/ui/direction";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Loader2Icon, AlertTriangleIcon, ChevronsLeftIcon, ChevronsRightIcon, PlayIcon, PauseIcon, ChevronLeftIcon, ChevronRightIcon, SkipBackIcon, SkipForwardIcon, RewindIcon, FastForwardIcon, VolumeXIcon, Volume1Icon, Volume2Icon, SettingsIcon, RepeatIcon, Maximize2Icon, Minimize2Icon, PictureInPicture2Icon, PictureInPictureIcon, AirplayIcon, CastIcon, SubtitlesIcon, CaptionsOffIcon, DownloadIcon, XIcon } from "lucide-react";

const ROOT_NAME = "MediaPlayer";

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const SEEK_STEP_SHORT = 5;
const SEEK_STEP_LONG = 10;
const DEFAULT_FRAME_DURATION = 1 / 30;
const FRAME_SAMPLES = 8;
const CHAPTER_START_TOLERANCE = 0.1;
const CHAPTER_RESTART_TIME = 1;
const FLOATING_MENU_SIDE_OFFSET = 10;
const MENU_COLLISION_PADDING = 8;
const TIME_UPDATE_STEPS = 1000;

const playbackRatesCache = new Map<string, number[]>();

const VIDEO_PROPS = { "data-slot": "media-player-video", playsInline: true };
const AUDIO_PROPS = {
  "data-slot": "media-player-audio",
} as React.ComponentProps<"audio">;

const {
  Player,
  usePlayer: useMediaPlayer,
  useMedia,
} = createPlayer({
  features: videoFeatures.map(getSteadyFeature) as typeof videoFeatures,
  displayName: ROOT_NAME,
});

type Feature = (typeof videoFeatures)[number];

interface FeatureContext {
  target: { media: Partial<HTMLMediaElement>; container?: Element | null };
  signal: AbortSignal;
  get: () => Record<string, unknown>;
  set: (patch: Record<string, unknown>) => void;
}

interface FeatureParts {
  name: string;
  attach?: (context: FeatureContext) => void;
  derived?: Record<string, (context: unknown) => unknown>;
}

// Video.js 10.7 writes currentTime every animation frame and rebuilds playbackRates on every read, which re-renders subscribers each frame.
// Reading the media as paused keeps the time feature on timeupdate events instead of its frame loop.
function getSteadyFeature(feature: Feature): Feature {
  const { name, attach, derived } = feature as unknown as FeatureParts;

  if (name === "time" && attach) {
    return {
      ...feature,
      attach: (context: FeatureContext) => {
        const { media, container } = context.target;
        const eventDrivenMedia = new Proxy(media, {
          get: (target, key) => {
            if (key === "paused") return true;
            const value = Reflect.get(target, key);
            return typeof value === "function" ? value.bind(target) : value;
          },
        });
        const visibility = watchVisibility(container, context.signal, () => {
          const state = context.get();
          if (state.seeking || media.currentTime === undefined) return;
          const patch = { currentTime: media.currentTime };
          if (hasVisibleTimeChange(patch, state, true)) context.set(patch);
        });

        return attach({
          ...context,
          target: { ...context.target, media: eventDrivenMedia },
          set: (patch) => {
            const isPlaying = !media.paused && !media.ended && !media.seeking;
            if (
              isPlaying &&
              !hasVisibleTimeChange(patch, context.get(), visibility.isVisible)
            ) {
              return;
            }
            context.set(patch);
          },
        });
      },
    };
  }

  if (name === "playbackRate" && derived?.playbackRates) {
    const getPlaybackRates = derived.playbackRates;

    return {
      ...feature,
      derived: {
        ...derived,
        playbackRates: (context: unknown) => {
          const rates = getPlaybackRates(context) as number[];
          const key = rates.join();
          const cachedRates = playbackRatesCache.get(key);
          if (cachedRates) return cachedRates;
          playbackRatesCache.set(key, rates);
          return rates;
        },
      },
    } as unknown as Feature;
  }

  return feature;
}

function watchVisibility(
  container: Element | null | undefined,
  signal: AbortSignal,
  onSync: () => void,
) {
  const visibility = { isVisible: !document.hidden };
  let isIntersecting = true;

  function update() {
    const isVisible = isIntersecting && !document.hidden;
    if (isVisible === visibility.isVisible) return;
    visibility.isVisible = isVisible;
    onSync();
  }

  document.addEventListener("visibilitychange", update, { signal });

  if (!container || typeof IntersectionObserver === "undefined") {
    return visibility;
  }

  const observer = new IntersectionObserver((entries) => {
    const entry = entries[entries.length - 1];
    if (!entry) return;
    isIntersecting = entry.isIntersecting;
    update();
  });
  observer.observe(container);
  signal.addEventListener("abort", () => observer.disconnect(), {
    once: true,
  });

  // Intersection reports arrive after paint, so a player scrolled into view would show one stale frame without this.
  document.addEventListener(
    "scroll",
    () => {
      if (visibility.isVisible || document.hidden) return;
      const rect = container.getBoundingClientRect();
      if (
        rect.bottom > 0 &&
        rect.right > 0 &&
        rect.top < window.innerHeight &&
        rect.left < window.innerWidth
      ) {
        onSync();
      }
    },
    { capture: true, passive: true, signal },
  );
  container.addEventListener(
    "keydown",
    () => {
      if (!visibility.isVisible) onSync();
    },
    { capture: true, signal },
  );

  return visibility;
}

function hasVisibleTimeChange(
  patch: Record<string, unknown>,
  state: Record<string, unknown>,
  isVisible: boolean,
) {
  for (const key of Object.keys(patch)) {
    if (key !== "currentTime" && !Object.is(patch[key], state[key]))
      return true;
  }

  if (!isVisible) return false;

  const nextTime = Number(patch.currentTime);
  const currentTime = Number(state.currentTime);
  const step = Number(state.duration) / TIME_UPDATE_STEPS;

  return (
    Math.floor(nextTime) !== Math.floor(currentTime) ||
    Math.abs(nextTime - currentTime) >= step
  );
}

type Direction = "ltr" | "rtl";

interface DivProps extends Omit<React.ComponentProps<"div">, "render"> {
  render?: React.ReactElement;
}

interface ButtonProps extends Omit<
  React.ComponentProps<typeof Button>,
  "render" | "className" | "style"
> {
  render?: React.ReactElement;
  className?: string;
  style?: React.CSSProperties;
}

interface MediaPlayerContextValue {
  dir: Direction;
  disabled: boolean;
  autoHide: boolean;
  showTooltip: boolean;
  tooltipSideOffset: number;
  isHotkeyLocked: boolean;
  lockHotkeys: () => () => void;
}

const MediaPlayerContext = React.createContext<MediaPlayerContextValue | null>(
  null,
);

function useMediaPlayerContext(consumerName: string) {
  const context = React.useContext(MediaPlayerContext);
  if (!context) {
    throw new Error(`\`${consumerName}\` must be used within \`${ROOT_NAME}\``);
  }
  return context;
}

interface MediaPlayerProps extends React.ComponentProps<typeof Container> {
  label?: string;
  dir?: Direction;
  speeds?: number[];
  autoHide?: boolean;
  disabled?: boolean;
  showTooltip?: boolean;
  tooltipDelay?: number;
  tooltipSideOffset?: number;
  storageKey?: string;
}

function MediaPlayer({
  label,
  dir: dirProp,
  storageKey,
  speeds = SPEEDS,
  autoHide = false,
  disabled = false,
  showTooltip = true,
  tooltipDelay = 600,
  tooltipSideOffset = FLOATING_MENU_SIDE_OFFSET,
  className,
  children,
  ...props
}: MediaPlayerProps) {
  const contextDir = useDirection();
  const dir = dirProp ?? contextDir;
  const [hotkeyLockCount, setHotkeyLockCount] = React.useState(0);

  const isHotkeyLocked = hotkeyLockCount > 0;

  const lockHotkeys = React.useCallback(() => {
    setHotkeyLockCount((count) => count + 1);
    return () => setHotkeyLockCount((count) => count - 1);
  }, []);

  return (
    <Player defaultPlaybackRates={speeds}>
      <MediaPlayerContext.Provider
        value={{
          dir,
          disabled,
          autoHide,
          showTooltip,
          tooltipSideOffset,
          isHotkeyLocked,
          lockHotkeys,
        }}
      >
        <Container
          aria-label={label}
          aria-disabled={disabled || undefined}
          data-disabled={disabled ? "" : undefined}
          data-slot="media-player"
          dir={dir}
          {...props}
          data-mode="dark"
          className={cn("relative isolate flex size-full flex-col overflow-hidden rounded-lg bg-background outline-none focus-visible:ring-3 focus-visible:ring-ring/50 text-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_video]:object-contain [&:fullscreen_video]:size-full [&_video::-webkit-media-text-track-display]:transition-transform has-[[data-slot=media-player-controls][data-visible]]:[&_video::-webkit-media-text-track-display]:-translate-y-14 [&_video::cue]:bg-video-cue", className)}
        >
          <Tooltip.Provider delay={tooltipDelay}>{children}</Tooltip.Provider>
          <MediaPlayerHotkeys disabled={disabled || isHotkeyLocked} />
          {storageKey && <MediaPlayerStorage storageKey={storageKey} />}
          <StatusAnnouncer className="sr-only" />
        </Container>
      </MediaPlayerContext.Provider>
    </Player>
  );
}

interface StoredCaptions {
  language: string;
  label: string;
}

interface StoredPreferences {
  volume?: number;
  muted?: boolean;
  playbackRate?: number;
  captions?: StoredCaptions | null;
  time?: { src: string; value: number };
}

function MediaPlayerStorage({ storageKey }: { storageKey: string }) {
  const store = useMediaPlayer();
  const media = useMedia();

  React.useEffect(() => {
    const saved = readPreferences(storageKey);
    let lastWrite = "";
    let hasRestoredVolume = false;
    let restoredSrc: string | null = null;
    let restoredCaptionsSrc: string | null = null;

    function onStateChange() {
      if (!store.target || !media) return;
      const state = store.state;
      const src = getSourceKey(media, state.currentSrc);
      const subtitles = state.textTrackList.filter(isSubtitlesTrack);
      const isLive = getIsLive(media);

      if (!hasRestoredVolume) {
        hasRestoredVolume = true;
        if (state.autoplay && state.muted) {
          if (saved.volume !== undefined && "volume" in media) {
            media.volume = saved.volume;
          }
        } else {
          if (saved.volume !== undefined) store.setVolume(saved.volume);
          if (saved.muted !== undefined) store.setMuted(saved.muted);
        }
      }

      if (restoredSrc !== src && state.duration > 0) {
        restoredSrc = src;
        if (saved.playbackRate !== undefined) {
          store.setPlaybackRate(saved.playbackRate);
        }
        const time = saved.time?.src === src ? saved.time.value : 0;
        if (!isLive && time > 0 && time < state.duration - 1) {
          void store.seek(time);
        }
      }

      if (
        restoredCaptionsSrc !== src &&
        state.duration > 0 &&
        subtitles.length > 0
      ) {
        restoredCaptionsSrc = src;
        if (saved.captions !== undefined) {
          store.selectSubtitlesTrack(
            findSubtitlesTrack(subtitles, saved.captions)?.id ?? null,
          );
        }
        return;
      }

      saved.volume = state.volume;
      saved.muted = state.muted;

      if (restoredSrc === src) {
        saved.playbackRate = state.playbackRate;
        if (state.ended || isLive) {
          delete saved.time;
        } else if (!state.seeking) {
          saved.time = {
            src,
            value: Math.floor(getMediaTime(media, state.currentTime)),
          };
        }
      }

      if (restoredCaptionsSrc === src) {
        const showing = subtitles.find((track) => track.mode === "showing");
        saved.captions = showing
          ? { language: showing.language, label: showing.label }
          : null;
      }

      const value = JSON.stringify(saved);
      if (value === lastWrite) return;
      lastWrite = value;
      writePreferences(storageKey, value);
    }

    onStateChange();
    const mediaEvents: EventTarget | null = media;
    mediaEvents?.addEventListener("timeupdate", onStateChange);
    const unsubscribe = store.subscribe(onStateChange);
    return () => {
      unsubscribe();
      mediaEvents?.removeEventListener("timeupdate", onStateChange);
    };
  }, [store, media, storageKey]);

  return null;
}

// The store reports a live stream's seekable end as its duration.
function getIsLive(media: object) {
  return "duration" in media && media.duration === Number.POSITIVE_INFINITY;
}

// Streaming engines play from a `blob:` URL that changes on every load.
function getSourceKey(media: object, currentSrc: string) {
  const src = "src" in media && typeof media.src === "string" ? media.src : "";
  return src && !src.startsWith("blob:") ? src : currentSrc;
}

function isSubtitlesTrack(track: MediaTextTrack) {
  return track.kind === "captions" || track.kind === "subtitles";
}

function findSubtitlesTrack(
  tracks: MediaTextTrack[],
  captions: StoredCaptions | null,
) {
  if (!captions) return undefined;
  return (
    tracks.find(
      (track) =>
        track.language === captions.language && track.label === captions.label,
    ) ?? tracks.find((track) => track.language === captions.language)
  );
}

function readPreferences(storageKey: string): StoredPreferences {
  try {
    const value: unknown = JSON.parse(
      window.localStorage.getItem(storageKey) ?? "{}",
    );
    if (!isRecord(value)) return {};

    const preferences: StoredPreferences = {};
    if (isFraction(value.volume)) preferences.volume = value.volume;
    if (typeof value.muted === "boolean") preferences.muted = value.muted;
    if (isPositiveNumber(value.playbackRate)) {
      preferences.playbackRate = value.playbackRate;
    }
    if (value.captions === null) preferences.captions = null;
    if (
      isRecord(value.captions) &&
      typeof value.captions.language === "string" &&
      typeof value.captions.label === "string"
    ) {
      preferences.captions = {
        language: value.captions.language,
        label: value.captions.label,
      };
    }
    if (
      isRecord(value.time) &&
      typeof value.time.src === "string" &&
      isPositiveNumber(value.time.value)
    ) {
      preferences.time = { src: value.time.src, value: value.time.value };
    }
    return preferences;
  } catch {
    return {};
  }
}

// Storage throws when it's blocked, full, or disabled by the browser.
function writePreferences(storageKey: string, value: string) {
  try {
    window.localStorage.setItem(storageKey, value);
  } catch {}
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isFraction(value: unknown): value is number {
  return typeof value === "number" && value >= 0 && value <= 1;
}

function isPositiveNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function MediaPlayerHotkeys({ disabled }: { disabled: boolean }) {
  useFrameStep(disabled);
  useChapterJump(disabled);

  return (
    <>
      <Hotkey disabled={disabled} keys="Space" action="togglePaused" />
      <Hotkey disabled={disabled} keys="k" action="togglePaused" />
      <Hotkey disabled={disabled} keys="m" action="toggleMuted" />
      <Hotkey disabled={disabled} keys="f" action="toggleFullscreen" />
      <Hotkey disabled={disabled} keys="c" action="toggleSubtitles" />
      <Hotkey disabled={disabled} keys="p" action="togglePictureInPicture" />
      <Hotkey
        disabled={disabled}
        keys="ArrowLeft"
        action="seekStep"
        value={-SEEK_STEP_SHORT}
      />
      <Hotkey
        disabled={disabled}
        keys="ArrowRight"
        action="seekStep"
        value={SEEK_STEP_SHORT}
      />
      <Hotkey
        disabled={disabled}
        keys="j"
        action="seekStep"
        value={-SEEK_STEP_LONG}
      />
      <Hotkey
        disabled={disabled}
        keys="l"
        action="seekStep"
        value={SEEK_STEP_LONG}
      />
      <Hotkey disabled={disabled} keys="ArrowUp" action="volumeStep" />
      <Hotkey disabled={disabled} keys="ArrowDown" action="volumeStep" />
      <Hotkey disabled={disabled} keys="0-9" action="seekToPercent" />
      <Hotkey
        disabled={disabled}
        keys="Home"
        action="seekToPercent"
        value={0}
      />
      <Hotkey
        disabled={disabled}
        keys="End"
        action="seekToPercent"
        value={100}
      />
      <Hotkey disabled={disabled} keys=">" action="speedUp" />
      <Hotkey disabled={disabled} keys="<" action="speedDown" />
    </>
  );
}

interface FrameClock {
  frameDuration: number | null;
  mediaTime: number | null;
  video: HTMLVideoElement | null;
}

function useFrameStep(disabled: boolean) {
  const store = useMediaPlayer();
  const media = useMedia();
  const container = useContainer();
  const clockRef = React.useRef<FrameClock>({
    frameDuration: null,
    mediaTime: null,
    video: null,
  });

  React.useEffect(() => {
    const video = media ? (container?.querySelector("video") ?? null) : null;
    const clock: FrameClock = {
      frameDuration: null,
      mediaTime: null,
      video,
    };
    clockRef.current = clock;
    if (!video || typeof video.requestVideoFrameCallback !== "function") return;

    const controller = new AbortController();
    let handle: number | null = null;
    let previous: VideoFrameCallbackMetadata | null = null;
    let samples = 0;

    function onFrame(_now: number, frame: VideoFrameCallbackMetadata) {
      handle = null;
      clock.mediaTime = frame.mediaTime;
      if (!video || video.paused) return;

      // Above 1x the display drops frames, so presented frames undercount decoded ones.
      if (
        video.playbackRate <= 1 &&
        previous &&
        frame.presentedFrames > previous.presentedFrames &&
        frame.mediaTime > previous.mediaTime
      ) {
        const frameDuration =
          (frame.mediaTime - previous.mediaTime) /
          (frame.presentedFrames - previous.presentedFrames);
        clock.frameDuration = Math.min(
          clock.frameDuration ?? frameDuration,
          frameDuration,
        );
        samples++;
      }
      previous = frame;
      if (samples < FRAME_SAMPLES) watch();
    }

    function watch() {
      if (video && handle === null) {
        handle = video.requestVideoFrameCallback(onFrame);
      }
    }

    function onSourceChange() {
      clock.frameDuration = null;
      clock.mediaTime = null;
      samples = 0;
    }

    function onDiscontinuity() {
      previous = null;
      watch();
    }

    watch();
    const options = { signal: controller.signal };
    video.addEventListener("loadstart", onSourceChange, options);
    video.addEventListener("play", onDiscontinuity, options);
    video.addEventListener("seeking", onDiscontinuity, options);

    return () => {
      controller.abort();
      if (handle !== null) video.cancelVideoFrameCallback(handle);
    };
  }, [container, media]);

  function onFrameStep(direction: number) {
    const { paused, duration } = store.state;
    if (!paused || !store.target) return;

    const clock = clockRef.current;
    const frameDuration = clock.frameDuration ?? DEFAULT_FRAME_DURATION;
    const currentTime = clock.video?.currentTime ?? store.state.currentTime;
    const mediaTime = clock.mediaTime;
    // Seeking to the middle of a frame keeps float error from landing on the frame before.
    const time =
      mediaTime !== null && Math.abs(currentTime - mediaTime) < frameDuration
        ? mediaTime + frameDuration * (direction > 0 ? 1.5 : -0.5)
        : currentTime + frameDuration * direction;

    clock.mediaTime = null;
    void store.seek(Math.min(Math.max(time, 0), duration));
  }

  useHotkey({
    keys: ",",
    action: "frameStep",
    value: -1,
    disabled,
    onActivate: () => onFrameStep(-1),
  });
  useHotkey({
    keys: ".",
    action: "frameStep",
    value: 1,
    disabled,
    onActivate: () => onFrameStep(1),
  });
}

function useChapterJump(disabled: boolean) {
  const store = useMediaPlayer();
  const media = useMedia();
  const hasChapters = useMediaPlayer((state) => state.chaptersCues.length > 1);
  const modifier = useIsMac() ? "Alt" : "Ctrl";

  function onChapterJump(direction: number) {
    const cue = findChapterCue(
      store.state.chaptersCues,
      getMediaTime(media, store.state.currentTime),
      direction,
    );
    if (cue) void store.seek(cue.startTime);
  }

  useHotkey({
    keys: `${modifier}+ArrowLeft`,
    action: "seekChapter",
    value: -1,
    disabled: disabled || !hasChapters,
    onActivate: () => onChapterJump(-1),
  });
  useHotkey({
    keys: `${modifier}+ArrowRight`,
    action: "seekChapter",
    value: 1,
    disabled: disabled || !hasChapters,
    onActivate: () => onChapterJump(1),
  });
}

function getMediaTime(media: object | null, fallback: number) {
  return media &&
    "currentTime" in media &&
    typeof media.currentTime === "number"
    ? media.currentTime
    : fallback;
}

function findChapterCue<Cue extends { startTime: number }>(
  cues: Cue[],
  currentTime: number,
  direction: number,
) {
  if (direction > 0) {
    return cues.find(
      (cue) => cue.startTime > currentTime + CHAPTER_START_TOLERANCE,
    );
  }
  const previous = cues.filter(
    (cue) => cue.startTime < currentTime - CHAPTER_RESTART_TIME,
  );
  return previous[previous.length - 1];
}

function subscribeToPlatform() {
  return () => {};
}

function getIsMac() {
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform);
}

function getIsMacOnServer() {
  return false;
}

function useIsMac() {
  return React.useSyncExternalStore(
    subscribeToPlatform,
    getIsMac,
    getIsMacOnServer,
  );
}

interface AutoResolutionSource {
  maxAutoResolution?: MediaResolution;
}

function hasAutoResolutionSource(
  media: object | null,
): media is { source: AutoResolutionSource | null } {
  return !!media && "source" in media && "videoRenditions" in media;
}

function applyMaxAutoResolution(
  media: object | null,
  maxAutoResolution: MediaResolution | null,
  applied: MediaResolution | null,
) {
  if (!hasAutoResolutionSource(media) || !media.source) return applied;

  const current = media.source.maxAutoResolution;
  const isOwnCap = current === undefined || current === applied;
  const next = maxAutoResolution ?? undefined;

  if (!isOwnCap || current === next) return applied;

  media.source = { ...media.source, maxAutoResolution: next };
  return maxAutoResolution;
}

function useMaxAutoResolution(maxAutoResolution: MediaResolution | null) {
  const media = useMedia();
  const appliedRef = React.useRef<MediaResolution | null>(null);

  // The adapter writes its own `source` prop on every commit, so the cap is checked after each one.
  useIsoLayoutEffect(() => {
    appliedRef.current = applyMaxAutoResolution(
      media,
      maxAutoResolution,
      appliedRef.current,
    );
  });
}

interface MediaPlayerVideoProps extends React.ComponentProps<typeof Video> {
  maxAutoResolution?: MediaResolution | null;
  render?: React.ReactElement;
}

function MediaPlayerVideo({
  maxAutoResolution = "720p",
  render,
  className,
  ...props
}: MediaPlayerVideoProps) {
  const { disabled } = useMediaPlayerContext("MediaPlayerVideo");

  useMaxAutoResolution(maxAutoResolution);

  const video = useRender({
    render: render ?? <Video />,
    props: mergeProps<"video">(VIDEO_PROPS, props, {
      className: cn("relative w-full", className),
    }),
  });

  return (
    <>
      {video}
      <Gesture
        disabled={disabled}
        type="tap"
        action="togglePaused"
        pointer="mouse"
      />
      <Gesture
        disabled={disabled}
        type="tap"
        action="toggleControls"
        pointer="touch"
      />
      <Gesture
        disabled={disabled}
        type="doubletap"
        action="seekStep"
        value={-SEEK_STEP_LONG}
        region="left"
      />
      <Gesture
        disabled={disabled}
        type="doubletap"
        action="toggleFullscreen"
        region="center"
      />
      <Gesture
        disabled={disabled}
        type="doubletap"
        action="seekStep"
        value={SEEK_STEP_LONG}
        region="right"
      />
    </>
  );
}

interface MediaPlayerAudioProps extends React.ComponentProps<typeof Audio> {
  render?: React.ReactElement;
}

function MediaPlayerAudio({ render, ...props }: MediaPlayerAudioProps) {
  return useRender({
    render: render ?? <Audio />,
    props: mergeProps<"audio">(AUDIO_PROPS, props),
  });
}

function MediaPlayerControls({ render, className, ...props }: DivProps) {
  const { autoHide, dir } = useMediaPlayerContext("MediaPlayerControls");

  return (
    <Controls.Root visibility={autoHide ? "auto" : "always"}>
      <Controls.Content
        data-slot="media-player-controls"
        data-mode="dark"
        dir={dir}
        render={render}
        className={cn(
          "pointer-events-none absolute right-0 bottom-0 left-0 z-50 flex items-center gap-1.5 px-2.5 py-2 text-foreground opacity-0 transition-opacity duration-200 in-[:fullscreen]:px-2.5 in-[:fullscreen]:py-2.5 data-visible:pointer-events-auto data-visible:opacity-100 @container/media-player-controls",
          className,
        )}
        {...props}
      />
    </Controls.Root>
  );
}

function MediaPlayerControlsOverlay({ render, className, ...props }: DivProps) {
  return (
    <Controls.Backdrop
      data-slot="media-player-controls-overlay"
      render={render}
      className={cn("pointer-events-none absolute inset-0 -z-10 bg-linear-to-t from-video-scrim to-transparent", className)}
      {...props}
    />
  );
}

interface MediaPlayerLoadingProps extends DivProps {
  delayMs?: number;
}

function MediaPlayerLoading({
  delayMs = 500,
  render,
  className,
  children,
  ...props
}: MediaPlayerLoadingProps) {
  return (
    <BufferingIndicator
      delay={delayMs}
      data-slot="media-player-loading"
      render={render}
      className={cn("pointer-events-none absolute inset-0 z-50 hidden items-center justify-center data-visible:flex", className)}
      {...props}
    >
      {children ?? (
        <Loader2Icon className="size-20 animate-spin stroke-[.0938rem] text-primary-text" />
      )}
    </BufferingIndicator>
  );
}

interface MediaPlayerErrorProps extends React.ComponentProps<"div"> {
  label?: React.ReactNode;
  description?: React.ReactNode;
}

function MediaPlayerError({
  label,
  description,
  className,
  children,
  ...props
}: MediaPlayerErrorProps) {
  return (
    <ErrorDialog.Root>
      <ErrorDialog.Popup
        data-slot="media-player-error"
        className={cn(
          "absolute inset-0 z-60 flex flex-col items-center justify-center-safe gap-1.5 overflow-y-auto overscroll-contain bg-video-scrim px-2.5 py-2 text-center text-video-foreground backdrop-blur-sm @container/media-player-error",
          className,
        )}
        {...props}
      >
        {children ?? (
          <>
            <AlertTriangleIcon className="mb-1.5 size-12 shrink-0 text-destructive @max-md/media-player-error:mb-0 @max-md/media-player-error:size-8 @max-sm/media-player-error:hidden" />
            <ErrorDialog.Title className={cn("mb-1.5 text-xl font-medium tracking-tight @max-md/media-player-error:mb-0 @max-md/media-player-error:text-base @max-sm/media-player-error:text-sm")}>
              {label}
            </ErrorDialog.Title>
            <ErrorDialog.Description
              className={cn("mb-1.5 max-w-md text-sm leading-relaxed text-balance wrap-anywhere text-muted-foreground @max-md/media-player-error:mb-0 @max-sm/media-player-error:text-xs @max-sm/media-player-error:leading-snug")}
            >
              {description}
            </ErrorDialog.Description>
            <ErrorDialog.Close
              render={<Button type="button" variant="secondary" size="sm" />}
            />
          </>
        )}
      </ErrorDialog.Popup>
    </ErrorDialog.Root>
  );
}

function MediaPlayerVolumeIndicator({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <VolumeIndicator.Root
      aria-hidden="true"
      data-slot="media-player-volume-indicator"
      className={cn("pointer-events-none absolute top-1/2 left-1/2 z-50 flex w-40 -translate-1/2 items-center gap-2 rounded-lg bg-video-indicator px-2.5 py-2 text-video-foreground opacity-0 backdrop-blur-xs transition-opacity duration-200 data-open:opacity-100", className)}
      {...props}
    >
      <VolumeIndicator.Fill
        className={cn("relative h-1.5 flex-1 overflow-hidden rounded-full bg-video-track before:absolute before:inset-y-0 before:left-0 before:w-(--media-volume-fill) before:bg-video-track-fill")}
      />
      <VolumeIndicator.Value
        className={cn("w-10 text-right text-sm font-medium tabular-nums")}
      />
    </VolumeIndicator.Root>
  );
}

function MediaPlayerSeekIndicator({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <SeekIndicator.Root
      aria-hidden="true"
      data-slot="media-player-seek-indicator"
      className={cn(
        "pointer-events-none absolute top-1/2 z-50 flex -translate-y-1/2 items-center gap-1 rtl:flex-row-reverse rounded-lg bg-video-indicator px-2.5 py-2 text-sm font-medium text-video-foreground tabular-nums opacity-0 backdrop-blur-xs transition-[opacity,translate] duration-200 not-data-direction:left-1/2 not-data-direction:-translate-x-1/2 data-open:opacity-100 data-[direction=backward]:left-[8%] data-[direction=forward]:right-[8%] motion-safe:data-starting-style:data-[direction=backward]:translate-x-3 motion-safe:data-starting-style:data-[direction=forward]:-translate-x-3 group/seek-indicator",
        className,
      )}
      {...props}
    >
      <ChevronsLeftIcon className="hidden size-5 shrink-0 group-data-[direction=backward]/seek-indicator:block" />
      <SeekIndicator.Value
        // Video.js labels a percentage seek with the time from before it, so the live time stands in.
        render={(valueProps, state) => (
          <div {...valueProps}>
            {state.value ?? <Time.Value type="current" />}
          </div>
        )}
      />
      <ChevronsRightIcon className="hidden size-5 shrink-0 group-data-[direction=forward]/seek-indicator:block" />
    </SeekIndicator.Root>
  );
}

const STATUS_INDICATOR_ACTIONS = ["togglePaused", "frameStep", "seekChapter"];

function MediaPlayerStatusIndicator({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const store = useMediaPlayer();
  const media = useMedia();
  const t = useTranslator();

  const deriveCustomStatus: DeriveCustomStatus = (event, snapshot) => {
    if (!event.value) return null;
    const isForward = event.value > 0;

    if (event.action === "frameStep") {
      if (!snapshot.paused) return null;
      return {
        status: isForward ? "frame-forward" : "frame-backward",
        label: isForward
          ? t("indicators.nextFrame", { default: "Next frame" })
          : t("indicators.previousFrame", { default: "Previous frame" }),
        value: null,
      };
    }

    if (event.action === "seekChapter") {
      const cue = findChapterCue(
        store.state.chaptersCues,
        getMediaTime(media, snapshot.currentTime ?? 0),
        event.value,
      );
      if (!cue) return null;
      return {
        status: isForward ? "chapter-forward" : "chapter-backward",
        label:
          cue.text ||
          (isForward
            ? t("indicators.nextChapter", { default: "Next chapter" })
            : t("indicators.previousChapter", {
                default: "Previous chapter",
              })),
        value: null,
      };
    }

    return null;
  };

  return (
    <StatusIndicator.Root
      aria-hidden="true"
      actions={STATUS_INDICATOR_ACTIONS}
      deriveCustomStatus={deriveCustomStatus}
      data-slot="media-player-status-indicator"
      className={cn(
        "pointer-events-none absolute inset-x-4 top-1/2 z-50 mx-auto flex w-fit max-w-[calc(100%-2rem)] -translate-y-1/2 items-center gap-2 rounded-lg bg-video-indicator px-2.5 py-2 text-sm font-medium text-video-foreground opacity-0 backdrop-blur-xs transition-[opacity,scale] duration-300 data-open:opacity-100 data-[status=pause]:p-2 data-[status=pause]:rounded-full data-[status=play]:rounded-full data-[status=play]:p-2 motion-safe:data-starting-style:scale-90 motion-safe:data-ending-style:data-[status=pause]:scale-125 motion-safe:data-ending-style:data-[status=play]:scale-125 group/status-indicator",
        className,
      )}
      {...props}
    >
      <PlayIcon className="hidden size-6 shrink-0 fill-current group-data-[status=play]/status-indicator:block" />
      <PauseIcon className="hidden size-6 shrink-0 fill-current group-data-[status=pause]/status-indicator:block" />
      <ChevronLeftIcon className="hidden size-4 shrink-0 group-data-[status=frame-backward]/status-indicator:block" />
      <ChevronRightIcon className="hidden size-4 shrink-0 group-data-[status=frame-forward]/status-indicator:block" />
      <SkipBackIcon className="hidden size-4 shrink-0 group-data-[status=chapter-backward]/status-indicator:block" />
      <SkipForwardIcon className="hidden size-4 shrink-0 group-data-[status=chapter-forward]/status-indicator:block" />
      <StatusIndicator.Value
        className={cn("min-w-0 truncate group-data-[status=pause]/status-indicator:hidden group-data-[status=play]/status-indicator:hidden")}
      />
    </StatusIndicator.Root>
  );
}

function MediaPlayerPlay({
  render,
  className,
  children,
  ...props
}: ButtonProps) {
  const { disabled } = useMediaPlayerContext("MediaPlayerPlay");

  return (
    <MediaPlayerTooltip>
      <PlayButton
        data-slot="media-player-play"
        disabled={disabled}
        render={render ?? <Button type="button" variant="ghost" size="icon" />}
        className={cn("size-8 [&_svg:not([class*='fill-'])]:fill-current group/play", className)}
        {...props}
      >
        {children ?? (
          <>
            <PlayIcon className="hidden group-data-paused/play:block" />
            <PauseIcon className="block group-data-paused/play:hidden" />
          </>
        )}
      </PlayButton>
    </MediaPlayerTooltip>
  );
}

interface MediaPlayerSeekButtonProps extends ButtonProps {
  seconds?: number;
}

const SEEK_SHORTCUTS: Record<number, string> = {
  [-SEEK_STEP_SHORT]: "←",
  [SEEK_STEP_SHORT]: "→",
  [-SEEK_STEP_LONG]: "J",
  [SEEK_STEP_LONG]: "L",
};

function MediaPlayerSeekBackward({
  seconds = SEEK_STEP_SHORT,
  render,
  className,
  children,
  ...props
}: MediaPlayerSeekButtonProps) {
  const { disabled } = useMediaPlayerContext("MediaPlayerSeekBackward");

  return (
    <MediaPlayerTooltip shortcut={SEEK_SHORTCUTS[-seconds]}>
      <SeekButton
        data-slot="media-player-seek-backward"
        seconds={-seconds}
        disabled={disabled}
        render={render ?? <Button type="button" variant="ghost" size="icon" />}
        className={cn("size-8", className)}
        {...props}
      >
        {children ?? (
          <RewindIcon
          />
        )}
      </SeekButton>
    </MediaPlayerTooltip>
  );
}

function MediaPlayerSeekForward({
  seconds = SEEK_STEP_LONG,
  render,
  className,
  children,
  ...props
}: MediaPlayerSeekButtonProps) {
  const { disabled } = useMediaPlayerContext("MediaPlayerSeekForward");

  return (
    <MediaPlayerTooltip shortcut={SEEK_SHORTCUTS[seconds]}>
      <SeekButton
        data-slot="media-player-seek-forward"
        seconds={seconds}
        disabled={disabled}
        render={render ?? <Button type="button" variant="ghost" size="icon" />}
        className={cn("size-8", className)}
        {...props}
      >
        {children ?? (
          <FastForwardIcon
          />
        )}
      </SeekButton>
    </MediaPlayerTooltip>
  );
}

interface MediaPlayerSeekProps extends Omit<
  React.ComponentProps<typeof TimeSlider.Root>,
  "children"
> {
  showTime?: boolean;
  showChapter?: boolean;
  showTooltip?: boolean;
}

function MediaPlayerSeek({
  showTime = false,
  showChapter = true,
  showTooltip = true,
  changeThrottle = 250,
  className,
  ...props
}: MediaPlayerSeekProps) {
  const { disabled } = useMediaPlayerContext("MediaPlayerSeek");

  const seek = (
    <TimeSlider.Root
      data-slot="media-player-seek"
      disabled={disabled}
      changeThrottle={changeThrottle}
      className={cn("relative flex h-4 w-full cursor-pointer touch-none items-center outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 group/seek", className)}
      {...props}
    >
      <TimeSlider.Track className={cn("relative h-1 w-full grow overflow-hidden rounded-full bg-primary/40")}>
        <TimeSlider.Buffer className={cn("absolute inset-y-0 left-0 w-(--media-slider-buffer) bg-primary/70")} />
        <TimeSlider.Fill className={cn("absolute inset-y-0 left-0 w-(--media-slider-fill) bg-primary group-data-dragging/seek:w-(--media-slider-pointer)")} />
        {showChapter && (
          <TimeSlider.Chapters
            className={cn("absolute inset-0")}
            renderChapter={(chapterProps) => (
              <div
                {...chapterProps}
                className={cn("absolute inset-y-0 left-(--media-slider-chapter-start) w-0.5 bg-background first:hidden")}
              />
            )}
          />
        )}
      </TimeSlider.Track>
      <TimeSlider.Thumb className={cn("absolute top-1/2 left-(--media-slider-fill) z-10 size-2.5 -translate-1/2 rounded-full bg-primary ring-ring/50 transition-[box-shadow] outline-none group-data-dragging/seek:left-(--media-slider-pointer) hover:ring-3 focus-visible:ring-3")} />
      {showTooltip && (
        <TimeSlider.Preview className={cn("pointer-events-none absolute bottom-full z-50 mb-3 flex flex-col items-center gap-1.5 overflow-hidden rounded-lg border bg-popover text-popover-foreground opacity-0 shadow-sm transition-opacity duration-150 group-data-dragging/seek:opacity-100 group-data-pointing/seek:opacity-100 group-has-[:focus-visible]/seek:opacity-100")}>
          <Slider.Thumbnail.Root
            className={cn("max-h-[calc(56.25cqw-8.5rem)] max-w-[min(--spacing(72),50cqw)] overflow-hidden -mb-1 data-hidden:hidden @max-sm/media-player-controls:hidden")}
          >
            <Slider.Thumbnail.Image
              className={cn("block")}
            />
          </Slider.Thumbnail.Root>
          {showChapter && (
            <TimeSlider.ChapterTitle
              className={cn("line-clamp-2 max-w-48 px-1.5 -mb-1 pt-1 text-center text-xs text-balance empty:hidden")}
            />
          )}
          <TimeSlider.Value
            type="pointer"
            className={cn("px-1.5 pt-1 pb-1 text-center text-xs whitespace-nowrap tabular-nums")}
          />
        </TimeSlider.Preview>
      )}
    </TimeSlider.Root>
  );

  if (!showTime) return seek;

  return (
    <div
      data-slot="media-player-seek-container"
      className={cn("flex w-full items-center gap-1.5")}
    >
      <Time.Value type="current" className={cn("flex items-center gap-1 text-sm tabular-nums")} />
      {seek}
      <Time.Value type="duration" className={cn("flex items-center gap-1 text-sm tabular-nums")} />
    </div>
  );
}

interface MediaPlayerVolumeProps extends Omit<
  React.ComponentProps<typeof VolumeSlider.Root>,
  "children"
> {
  expandable?: boolean;
}

function MediaPlayerVolume({
  expandable = false,
  className,
  ...props
}: MediaPlayerVolumeProps) {
  const { disabled } = useMediaPlayerContext("MediaPlayerVolume");

  return (
    <div
      data-slot="media-player-volume-container"
      data-expandable={expandable ? "" : undefined}
      className={cn("flex items-center gap-1 group/volume")}
    >
      <MediaPlayerTooltip>
        <MuteButton
          data-slot="media-player-mute"
          disabled={disabled}
          render={<Button type="button" variant="ghost" size="icon" />}
          className={cn("size-8 group/mute")}
        >
          <VolumeXIcon className="hidden group-data-[volume-level=off]/mute:block" />
          <Volume1Icon className="hidden group-data-[volume-level=low]/mute:block group-data-[volume-level=medium]/mute:block" />
          <Volume2Icon className="hidden group-data-[volume-level=high]/mute:block" />
        </MuteButton>
      </MediaPlayerTooltip>
      <VolumeSlider.Root
        data-slot="media-player-volume"
        disabled={disabled}
        className={cn("relative flex h-4 w-16 shrink-0 cursor-pointer touch-none items-center outline-none select-none group-data-expandable/volume:w-0 group-data-expandable/volume:opacity-0 group-data-expandable/volume:transition-[width,opacity] group-data-expandable/volume:duration-200 group-data-expandable/volume:group-hover/volume:w-16 group-data-expandable/volume:group-hover/volume:opacity-100 group-data-expandable/volume:group-focus-within/volume:w-16 group-data-expandable/volume:group-focus-within/volume:opacity-100 data-disabled:pointer-events-none data-disabled:opacity-50", className)}
        {...props}
      >
        <VolumeSlider.Track className={cn("relative h-1 w-full grow overflow-hidden rounded-full bg-video-volume")}>
          <VolumeSlider.Fill className={cn("absolute inset-y-0 left-0 w-(--media-slider-fill) bg-primary")} />
        </VolumeSlider.Track>
        <VolumeSlider.Thumb className={cn("absolute top-1/2 left-(--media-slider-fill) size-2.5 -translate-1/2 rounded-full bg-primary ring-ring/50 transition-[box-shadow] outline-none hover:ring-3 focus-visible:ring-3")} />
      </VolumeSlider.Root>
    </div>
  );
}

interface MediaPlayerTimeProps extends Omit<
  React.ComponentProps<"span">,
  "ref"
> {
  variant?: "progress" | "remaining" | "duration";
}

function MediaPlayerTime({
  variant = "progress",
  className,
  ...props
}: MediaPlayerTimeProps) {
  if (variant !== "progress") {
    return (
      <Time.Value
        data-slot="media-player-time"
        type={variant}
        className={cn("flex items-center gap-1 text-sm tabular-nums", className)}
        {...props}
      />
    );
  }

  return (
    <Time.Group
      data-slot="media-player-time"
      className={cn("flex items-center gap-1 text-sm tabular-nums", className)}
      {...props}
    >
      <Time.Value type="current" />
      <Time.Separator />
      <Time.Value type="duration" />
    </Time.Group>
  );
}

type MenuChangeDetails = Parameters<
  NonNullable<React.ComponentProps<typeof DropdownMenu>["onOpenChange"]>
>[1];

function useMenuProps(
  onOpenChangeProp?: (open: boolean, eventDetails: MenuChangeDetails) => void,
) {
  const store = useMediaPlayer();
  const container = useContainer();
  const isFullscreen = useMediaPlayer((state) => state.isFullscreen);
  const releaseRef = React.useRef<(() => void) | null>(null);

  function onOpenChange(open: boolean, eventDetails: MenuChangeDetails) {
    releaseRef.current?.();
    releaseRef.current = open ? store.requestControlsLock() : null;
    onOpenChangeProp?.(open, eventDetails);
  }

  return {
    onOpenChange,
    container: isFullscreen ? container : undefined,
    onPointerUp: stopContainerFocus,
  };
}

// Video.js's Container takes focus on pointer up, which closes a portaled menu.
function stopContainerFocus(event: React.PointerEvent) {
  event.stopPropagation();
}

interface MediaPlayerMenuProps
  extends
    Pick<
      React.ComponentProps<typeof DropdownMenu>,
      "open" | "defaultOpen" | "onOpenChange" | "modal"
    >,
    Pick<React.ComponentProps<typeof DropdownMenuContent>, "sideOffset">,
    Omit<ButtonProps, "render"> {}

// In fullscreen the menu sits inside the player, whose hotkey listener would take its arrow keys first.
function MediaPlayerMenuHotkeyLock() {
  const { lockHotkeys } = useMediaPlayerContext("MediaPlayerMenuHotkeyLock");
  const isFullscreen = useMediaPlayer((state) => state.isFullscreen);

  React.useEffect(() => {
    if (!isFullscreen) return;
    return lockHotkeys();
  }, [isFullscreen, lockHotkeys]);

  return null;
}

function MediaPlayerPlaybackSpeed({
  open,
  defaultOpen,
  onOpenChange: onOpenChangeProp,
  modal = false,
  sideOffset = FLOATING_MENU_SIDE_OFFSET,
  className,
  disabled,
  ...props
}: MediaPlayerMenuProps) {
  const context = useMediaPlayerContext("MediaPlayerPlaybackSpeed");
  const menu = useMenuProps(onOpenChangeProp);
  const playbackRate = usePlaybackRateOptions();

  if (!playbackRate || playbackRate.hidden) return null;

  return (
    <DropdownMenu
      modal={modal}
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={menu.onOpenChange}
    >
      <MediaPlayerTooltip tooltip={playbackRate.label} shortcut={["<", ">"]}>
        <DropdownMenuTrigger
          onPointerUp={menu.onPointerUp}
          nativeButton
          render={
            <Button
              type="button"
              aria-label={`${playbackRate.label}, ${playbackRate.selectedLabel}`}
              data-slot="media-player-playback-speed"
              disabled={disabled || context.disabled || playbackRate.disabled}
              {...props}
              variant="ghost"
              size="icon"
              className={cn("h-7 w-16 aria-expanded:bg-accent/50", className)}
            >
              {playbackRate.rate}x
            </Button>
          }
        />
      </MediaPlayerTooltip>
      <DropdownMenuContent
        container={menu.container}
        onPointerUp={menu.onPointerUp}
        sideOffset={sideOffset}
        align="center"
        data-mode="dark"
        className="min-w-(--radix-dropdown-menu-trigger-width)"
      >
        <DropdownMenuRadioGroup
          value={playbackRate.value}
          onValueChange={playbackRate.setValue}
        >
          {playbackRate.options.map((option) => (
            <DropdownMenuRadioItem
              key={option.value}
              value={option.value}
              aria-label={option.ariaLabel}
              disabled={option.disabled}
            >
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <MediaPlayerMenuHotkeyLock />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MediaPlayerSettings({
  open,
  defaultOpen,
  onOpenChange: onOpenChangeProp,
  modal = false,
  sideOffset = FLOATING_MENU_SIDE_OFFSET,
  className,
  disabled,
  children,
  ...props
}: MediaPlayerMenuProps) {
  const context = useMediaPlayerContext("MediaPlayerSettings");
  const menu = useMenuProps(onOpenChangeProp);
  const playbackRate = usePlaybackRateOptions();
  const quality = useQualityOptions();
  const audioTrack = useAudioTrackOptions();
  // Tracks that share a label, like two encodings of one language, offer no choice.
  const hasAudioChoice =
    new Set(audioTrack?.options.map((option) => option.label)).size > 1;
  const captions = useCaptionsOptions();
  const settingsLabel = useTranslator()("menu.settings", {
    default: "Settings",
  });

  return (
    <DropdownMenu
      modal={modal}
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={menu.onOpenChange}
    >
      <MediaPlayerTooltip tooltip={settingsLabel}>
        <DropdownMenuTrigger
          onPointerUp={menu.onPointerUp}
          nativeButton
          render={
            <Button
              type="button"
              aria-label={settingsLabel}
              data-slot="media-player-settings"
              disabled={disabled || context.disabled}
              {...props}
              variant="ghost"
              size="icon"
              className={cn("size-8 aria-expanded:bg-accent/50", className)}
            >
              {children ?? (
                <SettingsIcon
                />
              )}
            </Button>
          }
        />
      </MediaPlayerTooltip>
      <DropdownMenuContent
        container={menu.container}
        onPointerUp={menu.onPointerUp}
        sideOffset={sideOffset}
        collisionPadding={MENU_COLLISION_PADDING}
        align="end"
        data-mode="dark"
        className="w-56"
      >
        {[
          playbackRate,
          quality,
          hasAudioChoice ? audioTrack : null,
          captions,
        ].map((group) =>
          group && !group.hidden ? (
            <DropdownMenuSub key={group.label}>
              <DropdownMenuSubTrigger
                aria-label={`${group.label}, ${group.selectedLabel}`}
                disabled={group.disabled}
              >
                <span className={cn("flex-1")}>
                  {group.label}
                </span>
                <span className={cn("text-muted-foreground")}>
                  {group.selectedLabel}
                </span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent
                collisionPadding={MENU_COLLISION_PADDING}
                data-mode="dark"
              >
                <DropdownMenuRadioGroup
                  value={group.value}
                  onValueChange={group.setValue}
                >
                  {group.options.map((option) => (
                    <DropdownMenuRadioItem
                      key={option.value}
                      value={option.value}
                      aria-label={option.ariaLabel}
                      disabled={option.disabled}
                    >
                      {option.label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ) : null,
        )}
        <MediaPlayerMenuHotkeyLock />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function toggleLoop(media: { loop: boolean }) {
  media.loop = !media.loop;
  return media.loop;
}

function MediaPlayerLoop({
  render,
  className,
  children,
  onClick,
  ...props
}: ButtonProps) {
  const context = useMediaPlayerContext("MediaPlayerLoop");
  const media = useMedia();
  const loopLabel = useTranslator()("buttons.loop", { default: "Loop" });
  const [isLooping, setIsLooping] = React.useState(false);

  function onLoopToggle() {
    if (!media || !isMediaSeekCapable(media)) return;
    setIsLooping(toggleLoop(media));
  }

  useHotkey({
    keys: "r",
    action: "toggleLoop",
    disabled: context.disabled || context.isHotkeyLocked || !media,
    onActivate: onLoopToggle,
  });

  return (
    <MediaPlayerTooltip tooltip={loopLabel} shortcut="R">
      <Button
        render={render}
        type="button"
        aria-label={loopLabel}
        aria-pressed={isLooping}
        aria-keyshortcuts="r"
        data-slot="media-player-loop"
        disabled={context.disabled || !media}
        variant="ghost"
        size="icon"
        {...props}
        className={cn("size-8 aria-[pressed=false]:[&_svg]:opacity-50", className)}
        onClick={(event) => {
          onClick?.(event);
          if (!event.defaultPrevented) onLoopToggle();
        }}
      >
        {children ?? (
          <RepeatIcon
          />
        )}
      </Button>
    </MediaPlayerTooltip>
  );
}

function MediaPlayerFullscreen({
  render,
  className,
  children,
  ...props
}: ButtonProps) {
  const { disabled } = useMediaPlayerContext("MediaPlayerFullscreen");

  return (
    <MediaPlayerTooltip>
      <FullscreenButton
        data-slot="media-player-fullscreen"
        disabled={disabled}
        render={render ?? <Button type="button" variant="ghost" size="icon" />}
        className={cn("size-8 group/fullscreen", className)}
        {...props}
      >
        {children ?? (
          <>
            <Maximize2Icon className="group-data-fullscreen/fullscreen:hidden" />
            <Minimize2Icon className="hidden group-data-fullscreen/fullscreen:block" />
          </>
        )}
      </FullscreenButton>
    </MediaPlayerTooltip>
  );
}

function MediaPlayerPiP({
  render,
  className,
  children,
  ...props
}: ButtonProps) {
  const { disabled } = useMediaPlayerContext("MediaPlayerPiP");

  return (
    <MediaPlayerTooltip>
      <PiPButton
        data-slot="media-player-pip"
        disabled={disabled}
        render={render ?? <Button type="button" variant="ghost" size="icon" />}
        className={cn("size-8 group/pip", className)}
        {...props}
      >
        {children ?? (
          <>
            <PictureInPicture2Icon className="group-data-pip/pip:hidden" />
            <PictureInPictureIcon className="hidden group-data-pip/pip:block" />
          </>
        )}
      </PiPButton>
    </MediaPlayerTooltip>
  );
}

function MediaPlayerAirPlay({
  render,
  className,
  children,
  ...props
}: ButtonProps) {
  const { disabled } = useMediaPlayerContext("MediaPlayerAirPlay");

  return (
    <MediaPlayerTooltip>
      <AirPlayButton
        data-slot="media-player-airplay"
        disabled={disabled}
        render={render ?? <Button type="button" variant="ghost" size="icon" />}
        className={cn("size-8", className)}
        {...props}
      >
        {children ?? (
          <AirplayIcon
          />
        )}
      </AirPlayButton>
    </MediaPlayerTooltip>
  );
}

function MediaPlayerCast({
  render,
  className,
  children,
  ...props
}: ButtonProps) {
  const { disabled } = useMediaPlayerContext("MediaPlayerCast");
  const isCastShown = useMediaPlayer(
    (state) =>
      state.remotePlaybackAvailability === "available" ||
      state.remotePlaybackState !== "disconnected",
  );

  if (!isCastShown) return null;

  return (
    <MediaPlayerTooltip>
      <CastButton
        data-slot="media-player-cast"
        disabled={disabled}
        render={render ?? <Button type="button" variant="ghost" size="icon" />}
        className={cn("size-8", className)}
        {...props}
      >
        {children ?? (
          <CastIcon
          />
        )}
      </CastButton>
    </MediaPlayerTooltip>
  );
}

function MediaPlayerCaptions({
  render,
  className,
  children,
  ...props
}: ButtonProps) {
  const { disabled } = useMediaPlayerContext("MediaPlayerCaptions");

  return (
    <MediaPlayerTooltip>
      <CaptionsButton
        data-slot="media-player-captions"
        disabled={disabled}
        render={render ?? <Button type="button" variant="ghost" size="icon" />}
        className={cn("size-8 group/captions", className)}
        {...props}
      >
        {children ?? (
          <>
            <SubtitlesIcon className="hidden group-data-active/captions:block" />
            <CaptionsOffIcon className="group-data-active/captions:hidden" />
          </>
        )}
      </CaptionsButton>
    </MediaPlayerTooltip>
  );
}

function MediaPlayerDownload({
  render,
  className,
  children,
  onClick,
  ...props
}: ButtonProps) {
  const context = useMediaPlayerContext("MediaPlayerDownload");
  const currentSrc = useMediaPlayer((state) => state.currentSrc);
  const isDisabled = context.disabled || !currentSrc;
  const downloadLabel = useTranslator()("buttons.download", {
    default: "Download",
  });

  function onDownload() {
    const link = document.createElement("a");
    link.href = currentSrc;
    link.download = "";
    link.click();
  }

  useHotkey({
    keys: "d",
    action: "download",
    disabled: isDisabled || context.isHotkeyLocked,
    onActivate: onDownload,
  });

  return (
    <MediaPlayerTooltip tooltip={downloadLabel} shortcut="D">
      <Button
        render={render}
        type="button"
        aria-label={downloadLabel}
        aria-keyshortcuts="d"
        data-slot="media-player-download"
        disabled={isDisabled}
        variant="ghost"
        size="icon"
        {...props}
        className={cn("size-8", className)}
        onClick={(event) => {
          onClick?.(event);
          if (!event.defaultPrevented) onDownload();
        }}
      >
        {children ?? (
          <DownloadIcon
          />
        )}
      </Button>
    </MediaPlayerTooltip>
  );
}

interface ShortcutItem {
  action: string;
  value?: number;
  keys: string[];
  labelKey: string;
  label: string;
}

const SHORTCUT_ITEMS: ShortcutItem[] = [
  {
    action: "togglePaused",
    keys: ["Space", "K"],
    labelKey: "shortcuts.playPause",
    label: "Play or pause",
  },
  {
    action: "seekStep",
    value: SEEK_STEP_SHORT,
    keys: ["←", "→"],
    labelKey: "shortcuts.seekShort",
    label: `Seek ${SEEK_STEP_SHORT} seconds`,
  },
  {
    action: "seekStep",
    value: SEEK_STEP_LONG,
    keys: ["J", "L"],
    labelKey: "shortcuts.seekLong",
    label: `Seek ${SEEK_STEP_LONG} seconds`,
  },
  {
    action: "frameStep",
    keys: [",", "."],
    labelKey: "shortcuts.frameStep",
    label: "Step one frame while paused",
  },
  {
    action: "seekChapter",
    keys: ["←", "→"],
    labelKey: "shortcuts.chapter",
    label: "Previous or next chapter",
  },
  {
    action: "seekToPercent",
    keys: ["0–9"],
    labelKey: "shortcuts.seekPercent",
    label: "Seek to 0% to 90%",
  },
  {
    action: "seekToPercent",
    value: 0,
    keys: ["Home", "End"],
    labelKey: "shortcuts.seekEnds",
    label: "Seek to the start or end",
  },
  {
    action: "volumeStep",
    keys: ["↑", "↓"],
    labelKey: "shortcuts.volume",
    label: "Volume up or down",
  },
  {
    action: "toggleMuted",
    keys: ["M"],
    labelKey: "shortcuts.mute",
    label: "Mute",
  },
  {
    action: "speedUp",
    keys: ["<", ">"],
    labelKey: "shortcuts.speed",
    label: "Slower or faster",
  },
  {
    action: "toggleSubtitles",
    keys: ["C"],
    labelKey: "shortcuts.captions",
    label: "Captions",
  },
  {
    action: "toggleFullscreen",
    keys: ["F"],
    labelKey: "shortcuts.fullscreen",
    label: "Fullscreen",
  },
  {
    action: "togglePictureInPicture",
    keys: ["P"],
    labelKey: "shortcuts.pip",
    label: "Picture in picture",
  },
  {
    action: "toggleLoop",
    keys: ["R"],
    labelKey: "shortcuts.loop",
    label: "Loop",
  },
  {
    action: "download",
    keys: ["D"],
    labelKey: "shortcuts.download",
    label: "Download",
  },
  {
    action: "toggleShortcuts",
    keys: ["?"],
    labelKey: "shortcuts.help",
    label: "Keyboard shortcuts",
  },
];

interface MediaPlayerShortcutsProps extends React.ComponentProps<"div"> {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function MediaPlayerShortcuts({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  onKeyDown,
  className,
  ...props
}: MediaPlayerShortcutsProps) {
  const context = useMediaPlayerContext("MediaPlayerShortcuts");
  const t = useTranslator();
  const isMac = useIsMac();
  const title = t("shortcuts.title", { default: "Keyboard shortcuts" });
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
  const open = openProp ?? uncontrolledOpen;

  function setOpen(nextOpen: boolean) {
    if (nextOpen === open) return;
    onOpenChange?.(nextOpen);
    if (openProp === undefined) setUncontrolledOpen(nextOpen);
  }

  useHotkey({
    keys: "?",
    action: "toggleShortcuts",
    disabled: context.disabled || context.isHotkeyLocked,
    onActivate: () => setOpen(!open),
  });

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Popup
        data-slot="media-player-shortcuts"
        className={cn(
          "absolute inset-0 z-60 flex flex-col gap-2 overflow-hidden bg-video-shortcuts p-4 text-video-foreground outline-none backdrop-blur-sm sm:p-4 @container/media-player-shortcuts",
          className,
        )}
        {...props}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (event.defaultPrevented) return;
          if (event.key === "Tab") {
            event.preventDefault();
            focusNext(event.currentTarget, event.shiftKey ? -1 : 1);
          } else if (event.key === "?") {
            // Player hotkeys are locked while the dialog is open.
            event.preventDefault();
            setOpen(false);
          }
        }}
      >
        <div className={cn("flex items-center justify-between gap-4")}>
          <Dialog.Title className={cn("text-base font-medium tracking-tight")}>
            {title}
          </Dialog.Title>
          <Dialog.Close
            aria-label={t("shortcuts.close", { default: "Close" })}
            render={<Button type="button" variant="ghost" size="icon-sm" />}
          >
            <XIcon
            />
          </Dialog.Close>
        </div>
        <dl
          tabIndex={0}
          aria-label={title}
          className={cn("-mx-1 my-0 grid min-h-0 gap-x-8 gap-y-2 overflow-y-auto rounded-md px-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring @lg/media-player-shortcuts:grid-cols-2")}
        >
          {SHORTCUT_ITEMS.map((item) => (
            <MediaPlayerShortcutsItem
              key={`${item.action}${item.value ?? ""}`}
              action={item.action}
              value={item.value}
              label={t(item.labelKey, { default: item.label })}
              keys={
                item.action === "seekChapter"
                  ? item.keys.map((key) => `${isMac ? "⌥" : "Ctrl"} ${key}`)
                  : item.keys
              }
            />
          ))}
        </dl>
      </Dialog.Popup>
    </Dialog.Root>
  );
}

interface MediaPlayerShortcutsItemProps {
  action: string;
  value?: number;
  label: string;
  keys: string[];
}

function focusNext(container: HTMLElement, direction: number) {
  const items = Array.from(
    container.querySelectorAll<HTMLElement>("button, [tabindex='0']"),
  );
  const index = items.indexOf(document.activeElement as HTMLElement);
  items.at((index + direction) % items.length)?.focus();
}

function MediaPlayerShortcutsItem({
  action,
  value,
  label,
  keys,
}: MediaPlayerShortcutsItemProps) {
  const shortcut = useHotkeyShortcut(action, value);

  if (!shortcut.aria) return null;

  return (
    <div className={cn("flex items-center justify-between gap-4")}>
      <dt>{label}</dt>
      <dd className={cn("m-0 flex shrink-0 items-center gap-1")}>
        {keys.map((key) => (
          <kbd key={key} className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded border bg-secondary px-1 font-mono text-[11.2px] leading-none text-foreground shadow-xs select-none")}>
            {key}
          </kbd>
        ))}
      </dd>
    </div>
  );
}

interface MediaPlayerTooltipProps extends Omit<
  React.ComponentProps<typeof Tooltip.Root>,
  "children"
> {
  tooltip?: React.ReactNode;
  shortcut?: string | string[];
  children: React.ReactElement;
}

function MediaPlayerTooltip({
  tooltip,
  shortcut,
  side = "top",
  children,
  ...props
}: MediaPlayerTooltipProps) {
  const context = useMediaPlayerContext("MediaPlayerTooltip");

  if (!context.showTooltip) return children;

  return (
    <Tooltip.Root side={side} {...props}>
      <Tooltip.Trigger render={children} />
      <Tooltip.Popup
        data-slot="media-player-tooltip"
        style={
          {
            "--media-tooltip-side-offset": `${context.tooltipSideOffset}px`,
          } as React.CSSProperties
        }
        className={cn("m-0 flex items-center gap-1.5 rounded-lg border bg-accent px-1.5 py-1 text-xs font-medium text-foreground opacity-0 [--media-tooltip-boundary-offset:--spacing(2)] transition-opacity duration-150 data-open:opacity-100 dark:bg-popover")}
      >
        <Tooltip.Label>{tooltip}</Tooltip.Label>
        <Tooltip.Shortcut className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded border bg-secondary px-1 font-mono text-[11.2px] leading-none text-foreground shadow-xs select-none empty:hidden")}>
          {Array.isArray(shortcut) ? shortcut.join(" ") : shortcut}
        </Tooltip.Shortcut>
      </Tooltip.Popup>
    </Tooltip.Root>
  );
}

export {
  MediaPlayer,
  MediaPlayerAirPlay,
  MediaPlayerAudio,
  MediaPlayerCaptions,
  MediaPlayerCast,
  MediaPlayerControls,
  MediaPlayerControlsOverlay,
  MediaPlayerDownload,
  MediaPlayerError,
  MediaPlayerFullscreen,
  MediaPlayerLoading,
  MediaPlayerLoop,
  MediaPlayerPiP,
  MediaPlayerPlay,
  MediaPlayerPlaybackSpeed,
  type MediaPlayerProps,
  MediaPlayerSeek,
  MediaPlayerSeekBackward,
  MediaPlayerSeekForward,
  MediaPlayerSeekIndicator,
  MediaPlayerSettings,
  MediaPlayerShortcuts,
  MediaPlayerStatusIndicator,
  MediaPlayerTime,
  MediaPlayerTooltip,
  MediaPlayerVideo,
  MediaPlayerVolume,
  MediaPlayerVolumeIndicator,
  useMediaPlayer,
};
