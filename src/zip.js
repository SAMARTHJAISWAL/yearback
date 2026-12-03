// Read entries out of a .zip without loading the whole file: data exports (Google Takeout,
// Instagram) can be gigabytes, so only the central directory and the files we need are read.
// Uses Blob.slice + DecompressionStream("deflate-raw"); works in browsers and Node 18+.

const u16 = (v, o) => v.getUint16(o, true);
const u32 = (v, o) => v.getUint32(o, true);
const u64 = (v, o) => Number(v.getBigUint64(o, true));

async function bytes(blob, start, end) {
  return new Uint8Array(await blob.slice(start, end).arrayBuffer());
}

/** True when the blob starts like a zip archive. */
export async function isZip(blob) {
  const b = await bytes(blob, 0, 4);
  return b.length === 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5) && (b[3] === 4 || b[3] === 6);
}

// Locate the end-of-central-directory record (and its ZIP64 twin when present).
async function findDirectory(blob) {
  const size = blob.size;
  const tailLen = Math.min(size, 65557 + 20);
  const tail = await bytes(blob, size - tailLen, size);
  const v = new DataView(tail.buffer);
  let at = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (u32(v, i) === 0x06054b50) {
      at = i;
      break;
    }
  }
  if (at < 0) throw new Error("Not a zip file, or the zip is damaged.");
  let count = u16(v, at + 10);
  let dirSize = u32(v, at + 12);
  let dirOffset = u32(v, at + 16);
  // ZIP64: a locator sits just before the EOCD record.
  if (at >= 20 && u32(v, at - 20) === 0x07064b50) {
    const z64Offset = u64(v, at - 20 + 8);
    const z = await bytes(blob, z64Offset, z64Offset + 56);
    const zv = new DataView(z.buffer);
    if (u32(zv, 0) === 0x06064b50) {
      count = u64(zv, 32);
      dirSize = u64(zv, 40);
      dirOffset = u64(zv, 48);
    }
  }
  return { count, dirSize, dirOffset };
}

/**
 * List a zip's files.
 * @returns {Promise<{name: string, size: number, compressedSize: number, method: number, offset: number}[]>}
 */
export async function listZip(blob) {
  const { count, dirSize, dirOffset } = await findDirectory(blob);
  const dir = await bytes(blob, dirOffset, dirOffset + dirSize);
  const v = new DataView(dir.buffer);
  const utf8 = new TextDecoder();
  const latin = new TextDecoder("latin1");
  const out = [];
  let p = 0;
  for (let n = 0; n < count && p + 46 <= dir.length; n++) {
    if (u32(v, p) !== 0x02014b50) break;
    const flags = u16(v, p + 8);
    const method = u16(v, p + 10);
    let compressedSize = u32(v, p + 20);
    let size = u32(v, p + 24);
    const nameLen = u16(v, p + 28);
    const extraLen = u16(v, p + 30);
    const commentLen = u16(v, p + 32);
    let offset = u32(v, p + 42);
    const nameBytes = dir.subarray(p + 46, p + 46 + nameLen);
    const name = (flags & 0x800 ? utf8 : latin).decode(nameBytes);
    // ZIP64 extended information extra field.
    let e = p + 46 + nameLen;
    const extraEnd = e + extraLen;
    while (e + 4 <= extraEnd) {
      const id = u16(v, e);
      const len = u16(v, e + 2);
      if (id === 0x0001) {
        let q = e + 4;
        if (size === 0xffffffff) { size = u64(v, q); q += 8; }
        if (compressedSize === 0xffffffff) { compressedSize = u64(v, q); q += 8; }
        if (offset === 0xffffffff) { offset = u64(v, q); }
      }
      e += 4 + len;
    }
    if (!name.endsWith("/")) out.push({ name, size, compressedSize, method, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/** Read one entry (from listZip) as bytes. Supports stored and deflated entries. */
export async function readEntry(blob, entry) {
  const head = await bytes(blob, entry.offset, entry.offset + 30);
  const hv = new DataView(head.buffer);
  if (u32(hv, 0) !== 0x04034b50) throw new Error(`Damaged zip entry: ${entry.name}`);
  const start = entry.offset + 30 + u16(hv, 26) + u16(hv, 28);
  const data = blob.slice(start, start + entry.compressedSize);
  if (entry.method === 0) return new Uint8Array(await data.arrayBuffer());
  if (entry.method !== 8) throw new Error(`Unsupported compression in ${entry.name}`);
  const stream = data.stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Read one entry as UTF-8 text. */
export async function readText(blob, entry) {
  return new TextDecoder().decode(await readEntry(blob, entry));
}
