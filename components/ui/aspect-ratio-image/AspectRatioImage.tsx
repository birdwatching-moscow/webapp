import Image from 'next/image';
import { ImageWithFallback } from '@/components/ui/image-with-fallback/ImageWithFallback';
import { IMAGE_PLACEHOLDER } from '@/utils/placeholders';
import { IMAGE_SIZES } from '@/utils/imageSizes';
import styles from './AspectRatioImage.module.css';

export type AspectRatio = '16-9' | '4-3' | '1-1' | '9-16';

export type AspectRatioImageProps = {
  ratio:      AspectRatio;
  src?:       string;
  alt:        string;
  className?: string;
  sizes?:     string;
};

const DEFAULT_SIZES = IMAGE_SIZES.cardThird;

const RATIO_MAP: Record<AspectRatio, string> = {
  '16-9': '16 / 9',
  '4-3':  '4 / 3',
  '1-1':  '1 / 1',
  '9-16': '9 / 16',
};

export const AspectRatioImage = ({ ratio, src, alt, className, sizes = DEFAULT_SIZES }: AspectRatioImageProps) => {
  const cls = [styles.wrapper, className].filter(Boolean).join(' ');
  const placeholder = IMAGE_PLACEHOLDER[ratio];

  return (
    <div className={cls} style={{ aspectRatio: RATIO_MAP[ratio] }}>
      {src ? (
        <ImageWithFallback src={src} fallbackSrc={placeholder} alt={alt} fill sizes={sizes} />
      ) : (
        // The grey placeholder shows nothing, so it is decorative: describing it as the photo would mislead
        <Image src={placeholder} alt="" fill sizes={sizes} />
      )}
    </div>
  );
};
