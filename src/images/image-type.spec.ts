import { detectImageMime } from './image-type';

const pad = (b: number[]) => Buffer.concat([Buffer.from(b), Buffer.alloc(16)]);
describe('detectImageMime', () => {
  it('detects raster formats from bytes', () => {
    expect(detectImageMime(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(detectImageMime(pad([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(detectImageMime(Buffer.from('GIF89a' + '\0'.repeat(10)))).toBe('image/gif');
    expect(detectImageMime(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
  });
  it('refuses svg, html and tiny files', () => {
    expect(detectImageMime(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'))).toBeNull();
    expect(detectImageMime(Buffer.from('<html><body>hi</body></html>'))).toBeNull();
    expect(detectImageMime(Buffer.from('abc'))).toBeNull();
  });
});
