// Decode a bounded number of CC0 image pairs at a time. Only the final two arrays
// cross the worker boundary. Close ImageBitmaps as soon as the pixels are consumed.
self.onmessage = async ({ data }: MessageEvent<{size: number; urls: string[]}>) => {
  try {
    const { size, urls } = data;
    const pixels = size * size;
    const alb = new Uint8Array(pixels * 4 * urls.length);
    const nor = new Uint8Array(pixels * 2 * urls.length);
    const ctx = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true })!;
    async function read(url: string) {
      const response = await fetch(url);
      if (!response.ok) throw new Error(url);
      const image = await createImageBitmap(await response.blob());
      ctx.drawImage(image, 0, 0, size, size);
      image.close();
      return ctx.getImageData(0, 0, size, size).data;
    }
    let next = 0;
    async function consume() {
      while (next < urls.length) {
        const i = next++;
        const [color, normal] = await Promise.all([read(urls[i] + '_a.jpg'), read(urls[i] + '_n.jpg')]);
        alb.set(color, i * pixels * 4);
        for (let j = 0, p = i * pixels * 2; j < normal.length; j += 4) {
          nor[p++] = normal[j];
          nor[p++] = normal[j + 1];
        }
      }
    }
    await Promise.all([consume(), consume(), consume()]);
    self.postMessage({ alb, nor }, { transfer: [alb.buffer, nor.buffer] });
  } catch { self.postMessage(null); }
};
export {};
