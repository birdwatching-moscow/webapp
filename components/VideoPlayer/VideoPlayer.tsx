'use client'

import { useRef } from 'react'
import Image from 'next/image'
import styles from './VideoPlayer.module.css'

type Props = {
  /** When absent, renders the poster as a static placeholder image */
  src?: string
  /** Shown before play and while the video loads; also used as the static image when src is absent */
  posterSrc: string
  sizes?: string
  priority?: boolean
  /** Forwarded to the placeholder <img>; for the video, object-fit is handled by the module */
  className?: string
}

export const VideoPlayer = ({ src, posterSrc, sizes, priority, className }: Props) => {
  const videoRef = useRef<HTMLVideoElement>(null)

  const toggle = () => {
    const video = videoRef.current
    if (!video) return
    video.paused ? video.play() : video.pause()
  }

  if (!src) {
    return (
      <Image src={posterSrc} alt="" fill sizes={sizes} priority={priority} className={className} />
    )
  }

  return (
    <video
      ref={videoRef}
      src={src}
      poster={posterSrc}
      onClick={toggle}
      loop
      playsInline
      className={styles.video}
    />
  )
}
