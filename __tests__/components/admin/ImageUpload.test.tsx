import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, fireEvent, waitFor } from '@testing-library/react'
import { ImageUpload } from '@/components/admin/ImageUpload'

// Photos are cropped and resized in the browser before upload. Covers and expedition photos
// are shown up to ~1500 px wide on high-density screens, so the default target is 1600×1200,
// saved as JPEG at quality 0.82; next/image still serves each device a smaller copy.

type Canvas = { width: number; height: number }

let sourceSize = { width: 4000, height: 3000 }
let drawImage: ReturnType<typeof vi.fn>
let toBlob: ReturnType<typeof vi.fn>
let canvas: Canvas | null
let fetchMock: ReturnType<typeof vi.fn>

class FakeImage {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  width = sourceSize.width
  height = sourceSize.height
  set src(_value: string) {
    queueMicrotask(() => this.onload?.())
  }
}

beforeEach(() => {
  sourceSize = { width: 4000, height: 3000 }
  canvas = null
  drawImage = vi.fn()
  toBlob = vi.fn(function (this: Canvas, cb: (b: Blob) => void) {
    canvas = { width: this.width, height: this.height }
    cb(new Blob(['jpeg'], { type: 'image/jpeg' }))
  })
  vi.stubGlobal('Image', FakeImage)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D)
  HTMLCanvasElement.prototype.toBlob = toBlob as unknown as HTMLCanvasElement['toBlob']
  URL.createObjectURL = vi.fn(() => 'blob:photo')
  URL.revokeObjectURL = vi.fn()
  fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ url: 'https://storage.example/walks/a.jpg' }) })
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const uploadFile = (ui: React.ReactElement) => {
  const onChange = vi.fn()
  const { container } = render(<ui.type {...ui.props} onChange={onChange} />)
  const input = container.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files: [new File(['raw'], 'kingfisher.png', { type: 'image/png' })] } })
  return onChange
}

describe('ImageUpload — resize before upload', () => {
  it('resizes a large photo to 1600×1200 by default', async () => {
    const onChange = uploadFile(<ImageUpload folder="walks" value="" onChange={() => {}} />)
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('https://storage.example/walks/a.jpg'))
    expect(canvas).toEqual({ width: 1600, height: 1200 })
  })

  it('saves the photo as JPEG at quality 0.82', async () => {
    const onChange = uploadFile(<ImageUpload folder="walks" value="" onChange={() => {}} />)
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.82)
  })

  it('does not upscale a photo smaller than the target', async () => {
    sourceSize = { width: 800, height: 600 }
    const onChange = uploadFile(<ImageUpload folder="expeditions" value="" onChange={() => {}} />)
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    expect(canvas).toEqual({ width: 800, height: 600 })
  })

  it('draws the centre crop of a wide photo', async () => {
    sourceSize = { width: 6000, height: 3000 }
    const onChange = uploadFile(<ImageUpload folder="walks" value="" onChange={() => {}} />)
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 1000, 0, 4000, 3000, 0, 0, 1600, 1200)
  })

  it('still honours an explicit target size', async () => {
    const onChange = uploadFile(<ImageUpload folder="team" value="" onChange={() => {}} targetWidth={200} targetHeight={200} />)
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    expect(canvas).toEqual({ width: 200, height: 200 })
  })

  it('uploads a .jpg file to the folder', async () => {
    const onChange = uploadFile(<ImageUpload folder="expeditions" value="" onChange={() => {}} />)
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/upload?folder=expeditions', expect.objectContaining({ method: 'POST' }))
    const sent = (fetchMock.mock.calls[0][1] as { body: FormData }).body.get('file') as File
    expect(sent.name).toBe('kingfisher.jpg')
    expect(sent.type).toBe('image/jpeg')
  })
})
