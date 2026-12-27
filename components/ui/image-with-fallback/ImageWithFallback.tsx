'use client'

import { useState } from 'react'
import Image, { type ImageProps } from 'next/image'

type Props = Omit<ImageProps, 'src'> & { src: string; fallbackSrc: string }

/** Once the photo fails, the placeholder shown instead is decorative and gets an empty alt. */
export const ImageWithFallback = ({ src, fallbackSrc, onError, alt, ...props }: Props) => {
  const [errored, setErrored] = useState(false)
  return (
    <Image
      {...props}
      src={errored ? fallbackSrc : src}
      alt={errored ? '' : alt}
      onError={(e) => {
        setErrored(true)
        onError?.(e)
      }}
    />
  )
}
