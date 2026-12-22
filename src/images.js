/**
 * Image validation for uploaded profile pictures and channel backgrounds.
 *
 * The browser editor crops and resizes pictures with a canvas before sending
 * them. The Worker never trusts that step: it checks the encoded bytes, the
 * real image type (from file signatures, not the declared MIME type) and the
 * pixel dimensions again before anything is stored in D1.
 */

export const MAX_ORIGINAL_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_AVATAR_BYTES = 180 * 1024;
export const MAX_BACKGROUND_BYTES = 1400 * 1024;
export const AVATAR_SIZE = 200;
export const MAX_BACKGROUND_DIMENSION = 1200;
export const MIN_BACKGROUND_DIMENSION = 48;

export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

function readUint16BE(bytes, offset) {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function readUint24LE(bytes, offset) {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
}

function readUint32BE(bytes, offset) {
  return (
    bytes[offset] * 0x1000000 +
    ((bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3])
  );
}

function readAscii(bytes, offset, length) {
  let value = "";

  for (let index = 0; index < length; index += 1) {
    value += String.fromCharCode(bytes[offset + index]);
  }

  return value;
}

function dimensionsAreUsable(width, height) {
  return (
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    width > 0 &&
    height > 0 &&
    width <= 20000 &&
    height <= 20000
  );
}

function inspectJpeg(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }

  let offset = 2;

  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      return null;
    }

    while (bytes[offset] === 0xff) {
      offset += 1;
    }

    const marker = bytes[offset];
    offset += 1;

    if (marker === 0xd9 || marker === 0xda) {
      break;
    }

    if (
      (marker >= 0xd0 && marker <= 0xd7) ||
      marker === 0x01
    ) {
      continue;
    }

    if (offset + 1 >= bytes.length) {
      return null;
    }

    const segmentLength = readUint16BE(bytes, offset);

    if (segmentLength < 2 || offset + segmentLength > bytes.length) {
      return null;
    }

    const isStartOfFrame =
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc;

    if (isStartOfFrame) {
      if (segmentLength < 7) {
        return null;
      }

      const height = readUint16BE(bytes, offset + 3);
      const width = readUint16BE(bytes, offset + 5);

      if (!dimensionsAreUsable(width, height)) {
        return null;
      }

      return { mimeType: "image/jpeg", width, height };
    }

    offset += segmentLength;
  }

  return null;
}

function inspectPng(bytes) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

  if (bytes.length < 33) {
    return null;
  }

  for (let index = 0; index < signature.length; index += 1) {
    if (bytes[index] !== signature[index]) {
      return null;
    }
  }

  if (readUint32BE(bytes, 8) !== 13 || readAscii(bytes, 12, 4) !== "IHDR") {
    return null;
  }

  const width = readUint32BE(bytes, 16);
  const height = readUint32BE(bytes, 20);

  if (!dimensionsAreUsable(width, height)) {
    return null;
  }

  // The file must contain an IEND chunk as well as the PNG signature.
  const ending = String.fromCharCode(
    bytes[bytes.length - 8],
    bytes[bytes.length - 7],
    bytes[bytes.length - 6],
    bytes[bytes.length - 5]
  );

  if (ending !== "IEND") {
    return null;
  }

  return { mimeType: "image/png", width, height };
}

function inspectWebp(bytes) {
  if (
    bytes.length < 30 ||
    readAscii(bytes, 0, 4) !== "RIFF" ||
    readAscii(bytes, 8, 4) !== "WEBP"
  ) {
    return null;
  }

  const chunk = readAscii(bytes, 12, 4);

  if (chunk === "VP8 ") {
    if (
      bytes[23] !== 0x9d ||
      bytes[24] !== 0x01 ||
      bytes[25] !== 0x2a
    ) {
      return null;
    }

    const width = (bytes[26] | (bytes[27] << 8)) & 0x3fff;
    const height = (bytes[28] | (bytes[29] << 8)) & 0x3fff;
    return dimensionsAreUsable(width, height)
      ? { mimeType: "image/webp", width, height }
      : null;
  }

  if (chunk === "VP8L") {
    if (bytes[20] !== 0x2f) {
      return null;
    }

    const bits =
      bytes[21] |
      (bytes[22] << 8) |
      (bytes[23] << 16) |
      (bytes[24] << 24);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return dimensionsAreUsable(width, height)
      ? { mimeType: "image/webp", width, height }
      : null;
  }

  if (chunk === "VP8X") {
    const width = readUint24LE(bytes, 24) + 1;
    const height = readUint24LE(bytes, 27) + 1;
    return dimensionsAreUsable(width, height)
      ? { mimeType: "image/webp", width, height }
      : null;
  }

  return null;
}

/**
 * Detect the actual image type and dimensions from the encoded bytes.
 * Returns null for executables, SVG, HTML, malformed files and unknown data.
 */
export function inspectImageBytes(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 12) {
    return null;
  }

  return inspectJpeg(bytes) || inspectPng(bytes) || inspectWebp(bytes);
}

export function base64ToBytes(value, maxChars) {
  if (typeof value !== "string" || value.length === 0 || value.length > maxChars) {
    return null;
  }

  const normalized = value.replace(/\s+/g, "");

  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(normalized) || normalized.length % 4 === 1) {
    return null;
  }

  try {
    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);

    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }

    return bytes;
  } catch (_error) {
    return null;
  }
}

/**
 * Validate picture bytes for a purpose. `kind` is "avatar" or "background".
 * Avatar bytes must already be cropped to AVATAR_SIZE x AVATAR_SIZE; background
 * bytes must be no larger than MAX_BACKGROUND_DIMENSION on either side.
 */
export function validateImageData(bytes, kind) {
  const maxBytes = kind === "avatar" ? MAX_AVATAR_BYTES : MAX_BACKGROUND_BYTES;

  if (!(bytes instanceof Uint8Array) || bytes.length === 0) {
    return { valid: false, error: "The picture file is empty." };
  }

  if (bytes.length > maxBytes) {
    return {
      valid: false,
      error:
        kind === "avatar"
          ? "The cropped profile picture is too large. Please choose a simpler picture."
          : "The background picture is too large after resizing. Please try a smaller picture."
    };
  }

  const info = inspectImageBytes(bytes);

  if (!info || !ALLOWED_IMAGE_TYPES.includes(info.mimeType)) {
    return {
      valid: false,
      error: "Please choose a JPG, PNG, or WebP picture. Other file types are not accepted."
    };
  }

  if (kind === "avatar") {
    if (info.width !== AVATAR_SIZE || info.height !== AVATAR_SIZE) {
      return {
        valid: false,
        error: "Your profile picture must be cropped to 200 x 200 pixels. Use the crop tool in the editor."
      };
    }
  } else if (
    info.width < MIN_BACKGROUND_DIMENSION ||
    info.height < MIN_BACKGROUND_DIMENSION ||
    info.width > MAX_BACKGROUND_DIMENSION ||
    info.height > MAX_BACKGROUND_DIMENSION
  ) {
    return {
      valid: false,
      error: "Channel background pictures must be between 48 x 48 and 1200 x 1200 pixels. Use the editor to resize the picture."
    };
  }

  return {
    valid: true,
    mimeType: info.mimeType,
    width: info.width,
    height: info.height,
    byteSize: bytes.length,
    extension: info.mimeType === "image/jpeg" ? "jpg" : info.mimeType === "image/png" ? "png" : "webp"
  };
}

export async function fileToBytes(file) {
  if (!file || typeof file.size !== "number" || file.size <= 0) {
    return null;
  }

  if (file.size > MAX_ORIGINAL_IMAGE_BYTES) {
    return null;
  }

  return new Uint8Array(await file.arrayBuffer());
}
