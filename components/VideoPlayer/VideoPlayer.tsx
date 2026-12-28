'use client'

import { useRef, useState } from 'react'
import Image from 'next/image'
import styles from './VideoPlayer.module.css'

const PLAY_LABEL = 'Воспроизвести видео'
const PAUSE_LABEL = 'Поставить видео на паузу'
const CAPTIONS_LANG = 'ru'
const CAPTIONS_LABEL = 'Русские субтитры'

type CommonProps = {
  /** Shown before play and while the video loads; also used as the static image when src is absent */
  posterSrc: string
  sizes?: string
  priority?: boolean
  /** Forwarded to the placeholder <img>; for the video, object-fit is handled by the module */
  className?: string
}

type PlaceholderProps = CommonProps & {
  src?: undefined
  label?: undefined
  captionsSrc?: undefined
}

type VideoProps = CommonProps & {
  src: string
  /** Accessible name of the video: what it shows, e.g. «Зимородок на Яузе» */
  label: string
  /** WebVTT file with Russian captions */
  captionsSrc?: string
}

type Props = PlaceholderProps | VideoProps

const PlayIcon = () => (
  <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
    <path d="M8 5v14l11-7z" />
  </svg>
)

const PauseIcon = () => (
  <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
    <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />
  </svg>
)

export const VideoPlayer = (props: Props) => {
  const { posterSrc, sizes, priority, className } = props
  const videoRef = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)

  if (props.src === undefined) {
    return (
      <Image src={posterSrc} alt="" fill sizes={sizes} priority={priority} className={className} />
    )
  }

  const { src, label, captionsSrc } = props

  const toggle = () => {
    const video = videoRef.current
    if (!video) return
    if (playing) {
      video.pause()
      return
    }
    // The browser may refuse to play (e.g. data saver); the button simply stays on «play»
    video.play()?.catch(() => setPlaying(false))
  }

  return (
    <>
      <video
        ref={videoRef}
        src={src}
        poster={posterSrc}
        aria-label={label}
        preload="none"
        onClick={toggle}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        loop
        playsInline
        className={styles.video}
      >
        {captionsSrc && (
          <track
            kind="captions"
            src={captionsSrc}
            srcLang={CAPTIONS_LANG}
            label={CAPTIONS_LABEL}
            default
          />
        )}
      </video>
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? PAUSE_LABEL : PLAY_LABEL}
        className={playing ? `${styles.control} ${styles.controlPlaying}` : styles.control}
      >
        {playing ? <PauseIcon /> : <PlayIcon />}
      </button>
    </>
  )
}
