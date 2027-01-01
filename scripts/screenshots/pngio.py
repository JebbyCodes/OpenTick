"""The little the screenshot tools and the browser tests need from an image library, with the standard library only: read the pixels of a PNG (8-bit grey, RGB or RGBA,
not interlaced: what Chromium writes), make a plain one, and pack one more tightly. Anything else stops with an error instead of being guessed at.

It replaces Pillow, which was here for these few things (its advisory arrived as a dependency alert for code this project never ran)."""
import struct, zlib
from itertools import accumulate

SIGNATURE = b'\x89PNG\r\n\x1a\n'
CHANNELS = {0: 1, 2: 3, 6: 4}   # PNG colour type -> bytes per pixel


def _chunks(data):
    if data[:8] != SIGNATURE: raise ValueError('not a PNG')
    i = 8
    while i + 8 <= len(data):
        n = struct.unpack('>I', data[i:i + 4])[0]; kind = data[i + 4:i + 8]
        if i + 12 + n > len(data): raise ValueError('a PNG that stops half way')
        yield kind, data[i + 8:i + 8 + n]
        if kind == b'IEND': return
        i += 12 + n
    raise ValueError('a PNG that stops half way')


def _chunk(kind, body):
    return struct.pack('>I', len(body)) + kind + body + struct.pack('>I', zlib.crc32(kind + body))


def _header(body):
    w, h, depth, colour, compression, filtering, interlace = struct.unpack('>IIBBBBB', body)
    if depth != 8 or colour not in CHANNELS or compression or filtering or interlace: raise ValueError(f'a kind of PNG this does not read (depth {depth}, colour type {colour}, interlace {interlace})')
    return w, h, CHANNELS[colour]


def size(data):
    """(width, height) of the PNG, from its header alone."""
    kind, body = next(_chunks(data))
    if kind != b'IHDR': raise ValueError('not a PNG')
    return struct.unpack('>II', body[:8])


def read(data):
    """(width, height, channels, pixels): the pixels row after row, `channels` bytes each."""
    head, packed = None, bytearray()
    for kind, body in _chunks(data):
        if kind == b'IHDR': head = _header(body)
        elif kind == b'IDAT': packed += body
    if head is None: raise ValueError('not a PNG')
    w, h, bpp = head; stride = w * bpp; raw = zlib.decompress(bytes(packed))
    if len(raw) != h * (stride + 1): raise ValueError('a PNG whose size does not match its pixels')
    out = bytearray(h * stride); prev = bytes(stride)
    for y in range(h):
        at = y * (stride + 1); how = raw[at]; row = bytearray(raw[at + 1:at + 1 + stride])
        if how == 1:      # Sub: each byte is a difference from the one to its left
            for c in range(bpp): row[c::bpp] = bytes(v & 255 for v in accumulate(row[c::bpp]))
        elif how == 2:    # Up
            row = bytearray((a + b) & 255 for a, b in zip(row, prev))
        elif how == 3:    # Average
            for i in range(stride): row[i] = (row[i] + (((row[i - bpp] if i >= bpp else 0) + prev[i]) >> 1)) & 255
        elif how == 4:    # Paeth
            for c in range(bpp):
                a = d = 0
                for i in range(c, stride, bpp):
                    b = prev[i]; pa, pb, pc = abs(b - d), abs(a - d), abs(a + b - 2 * d)
                    a = (row[i] + (a if pa <= pb and pa <= pc else b if pb <= pc else d)) & 255
                    row[i] = a; d = b
        elif how:
            raise ValueError(f'a PNG row with an unknown filter ({how})')
        out[y * stride:(y + 1) * stride] = row; prev = row
    return w, h, bpp, bytes(out)


def rgb(data):
    """(width, height, [(r, g, b), ...]) row after row; transparency is left out, grey is repeated."""
    w, h, bpp, px = read(data)
    if bpp == 1: return w, h, [(v, v, v) for v in px]
    return w, h, list(zip(px[0::bpp], px[1::bpp], px[2::bpp]))


def shrink(data, width, height):
    """The picture as width × height boxes, row after row: the average (r, g, b) of the pixels in each box."""
    w, h, bpp, px = read(data)
    xs = [w * i // width for i in range(width + 1)]; ys = [h * j // height for j in range(height + 1)]
    offsets = (0, 1, 2) if bpp >= 3 else (0, 0, 0)
    out = []
    for j in range(height):
        rows = range(ys[j], max(ys[j + 1], ys[j] + 1))
        for i in range(width):
            x0, x1 = xs[i], max(xs[i + 1], xs[i] + 1); n = len(rows) * (x1 - x0)
            out.append(tuple(round(sum(sum(px[(y * w + x0) * bpp + c:(y * w + x1) * bpp:bpp]) for y in rows) / n) for c in offsets))
    return out


def plain(width, height, colour, marks=()):
    """A PNG of one (r, g, b) colour; `marks` are single pixels of another one, as (x, y, (r, g, b))."""
    rows = bytearray((b'\0' + bytes(colour) * width) * height)
    for x, y, mark in marks:
        if not (0 <= x < width and 0 <= y < height): raise ValueError('a mark outside the picture')
        at = y * (width * 3 + 1) + 1 + x * 3; rows[at:at + 3] = bytes(mark)
    return SIGNATURE + _chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)) + _chunk(b'IDAT', zlib.compress(rows, 9)) + _chunk(b'IEND', b'')


def repack(data):
    """The same picture, compressed harder (the pixels are not touched). Returns the smaller of the two."""
    head, packed = None, bytearray()
    for kind, body in _chunks(data):
        if kind == b'IHDR': head = body
        elif kind == b'IDAT': packed += body
    if head is None: raise ValueError('not a PNG')
    out = SIGNATURE + _chunk(b'IHDR', head) + _chunk(b'IDAT', zlib.compress(zlib.decompress(bytes(packed)), 9)) + _chunk(b'IEND', b'')
    return out if len(out) < len(data) else data
