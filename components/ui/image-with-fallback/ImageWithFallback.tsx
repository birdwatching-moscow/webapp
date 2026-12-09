'use client'

import { useState } from 'react'
import Image, { type ImageProps } from 'next/image'

type Props = Omit<ImageProps, 'src'> & { src: string; fallbackSrc: string }

export const ImageWithFallback = ({ src, fallbackSrc, onError, ...props }: Props) => {
  const [errored, setErrored] = useState(false)
  return (
    <Image
      {...props}
      src={errored ? fallbackSrc : src}
      onError={(e) => {
        setErrored(true)
        onError?.(e)
      }}
    />
  )
}
