import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { VideoPlayer } from '@/components/VideoPlayer/VideoPlayer'

vi.mock('next/image', () => ({
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  default: ({ fill: _fill, priority: _priority, ...props }: Record<string, unknown>) => (
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
    <img {...(props as React.ImgHTMLAttributes<HTMLImageElement>)} />
  ),
}))

const SRC = '/videos/walk.mp4'
const POSTER = '/placeholders/poster.png'
const LABEL = 'Зимородок на Яузе'

const getVideo = (container: HTMLElement) => {
  const video = container.querySelector('video')
  if (!video) throw new Error('video element not rendered')
  return video
}

describe('VideoPlayer', () => {
  let play: ReturnType<typeof vi.spyOn>
  let pause: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('without src', () => {
    it('renders the poster as a decorative image and no video', () => {
      const { container } = render(<VideoPlayer posterSrc={POSTER} />)
      expect(container.querySelector('img')).toHaveAttribute('alt', '')
      expect(container.querySelector('video')).toBeNull()
      expect(screen.queryByRole('button')).toBeNull()
    })
  })

  describe('with src', () => {
    it('gives the video an accessible name from label', () => {
      const { container } = render(<VideoPlayer src={SRC} posterSrc={POSTER} label={LABEL} />)
      expect(getVideo(container)).toHaveAttribute('aria-label', LABEL)
    })

    it('does not download the video before the user asks for it', () => {
      const { container } = render(<VideoPlayer src={SRC} posterSrc={POSTER} label={LABEL} />)
      expect(getVideo(container)).toHaveAttribute('preload', 'none')
    })

    it('keeps the poster and inline playback', () => {
      const { container } = render(<VideoPlayer src={SRC} posterSrc={POSTER} label={LABEL} />)
      const video = getVideo(container)
      expect(video).toHaveAttribute('poster', POSTER)
      expect(video).toHaveAttribute('playsinline')
    })

    it('renders a keyboard-reachable play button', () => {
      render(<VideoPlayer src={SRC} posterSrc={POSTER} label={LABEL} />)
      const button = screen.getByRole('button', { name: 'Воспроизвести видео' })
      expect(button).toHaveAttribute('type', 'button')
    })

    it('starts playback when the play button is pressed', () => {
      render(<VideoPlayer src={SRC} posterSrc={POSTER} label={LABEL} />)
      fireEvent.click(screen.getByRole('button', { name: 'Воспроизвести видео' }))
      expect(play).toHaveBeenCalledTimes(1)
    })

    it('switches the button to pause once the video plays', () => {
      const { container } = render(<VideoPlayer src={SRC} posterSrc={POSTER} label={LABEL} />)
      fireEvent.play(getVideo(container))
      expect(screen.getByRole('button', { name: 'Поставить видео на паузу' })).toBeInTheDocument()
    })

    it('pauses when the pause button is pressed', () => {
      const { container } = render(<VideoPlayer src={SRC} posterSrc={POSTER} label={LABEL} />)
      fireEvent.play(getVideo(container))
      fireEvent.click(screen.getByRole('button', { name: 'Поставить видео на паузу' }))
      expect(pause).toHaveBeenCalledTimes(1)
    })

    it('switches the button back to play when the video pauses', () => {
      const { container } = render(<VideoPlayer src={SRC} posterSrc={POSTER} label={LABEL} />)
      const video = getVideo(container)
      fireEvent.play(video)
      fireEvent.pause(video)
      expect(screen.getByRole('button', { name: 'Воспроизвести видео' })).toBeInTheDocument()
    })

    it('still toggles playback when the video itself is clicked', () => {
      const { container } = render(<VideoPlayer src={SRC} posterSrc={POSTER} label={LABEL} />)
      fireEvent.click(getVideo(container))
      expect(play).toHaveBeenCalledTimes(1)
    })

    it('does not throw when the browser rejects play()', async () => {
      play.mockRejectedValue(new DOMException('blocked', 'NotAllowedError'))
      render(<VideoPlayer src={SRC} posterSrc={POSTER} label={LABEL} />)
      fireEvent.click(screen.getByRole('button', { name: 'Воспроизвести видео' }))
      await Promise.resolve()
      expect(screen.getByRole('button', { name: 'Воспроизвести видео' })).toBeInTheDocument()
    })

    it('adds a Russian captions track when captionsSrc is given', () => {
      const { container } = render(
        <VideoPlayer src={SRC} posterSrc={POSTER} label={LABEL} captionsSrc="/videos/walk.ru.vtt" />,
      )
      const track = container.querySelector('track')
      expect(track).toHaveAttribute('kind', 'captions')
      expect(track).toHaveAttribute('src', '/videos/walk.ru.vtt')
      expect(track).toHaveAttribute('srclang', 'ru')
      expect(track).toHaveAttribute('label', 'Русские субтитры')
    })

    it('renders no track when captionsSrc is absent', () => {
      const { container } = render(<VideoPlayer src={SRC} posterSrc={POSTER} label={LABEL} />)
      expect(container.querySelector('track')).toBeNull()
    })
  })
})
