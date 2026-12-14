import { describe, expect, it } from 'vitest';
import {
  fileToDataUrl,
  ImageTooLargeError,
  MAX_IMAGE_BYTES,
  UnsupportedImageError
} from '../src/image';

describe('fileToDataUrl', () => {
  it('图片超过 2MB 抛出 ImageTooLargeError', async () => {
    const file = new File(
      [new Uint8Array(MAX_IMAGE_BYTES + 1)],
      'big.png',
      { type: 'image/png' }
    );
    await expect(fileToDataUrl(file)).rejects.toBeInstanceOf(
      ImageTooLargeError
    );
  });

  it('非 png/jpeg/gif/webp 抛出 UnsupportedImageError', async () => {
    const file = new File(['x'], 'a.pdf', { type: 'application/pdf' });
    await expect(fileToDataUrl(file)).rejects.toBeInstanceOf(
      UnsupportedImageError
    );
  });

  it('png 返回 data:image/png;base64 前缀', async () => {
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'a.png', {
      type: 'image/png'
    });
    const url = await fileToDataUrl(file);
    expect(url.startsWith('data:image/png;base64,')).toBe(true);
  });
});
