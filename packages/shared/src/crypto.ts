import { createHash, timingSafeEqual } from "node:crypto";

import type { Hex } from "./types.ts";

const textEncoder = new TextEncoder();

export function bytesToHex(bytes: Uint8Array): Hex {
  return `0x${Buffer.from(bytes).toString("hex")}`;
}

export function hexToBytes(value: Hex): Uint8Array {
  const body = value.slice(2);
  if (body.length % 2 !== 0 || !/^[0-9a-f]*$/i.test(body)) {
    throw new Error(`Invalid hexadecimal value: ${value}`);
  }
  return new Uint8Array(Buffer.from(body, "hex"));
}

export function utf8(value: string): Uint8Array {
  return textEncoder.encode(value);
}

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((total, part) => total + part.length, 0);
  const output = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

export function sha256Bytes(value: Uint8Array): Uint8Array {
  return new Uint8Array(createHash("sha256").update(value).digest());
}

export function sha256Hex(value: Uint8Array | string): Hex {
  return bytesToHex(
    sha256Bytes(typeof value === "string" ? utf8(value) : value),
  );
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
    .join(",")}}`;
}

export function hashObject(value: unknown): Hex {
  return sha256Hex(canonicalJson(value));
}

export function domainHash(domain: string, ...parts: (Hex | string | Uint8Array)[]): Hex {
  const encoded = parts.map((part) => {
    if (part instanceof Uint8Array) return part;
    if (/^0x(?:[0-9a-fA-F]{2})*$/.test(part)) return hexToBytes(part as Hex);
    return utf8(part);
  });
  return bytesToHex(
    sha256Bytes(concatBytes(utf8(`DEC-RB:${domain}:v2`), ...encoded)),
  );
}

/**
 * Deterministic research signature used by CI and software-only experiments.
 * It is deliberately not presented as BLS. SGX deployments must replace this
 * adapter with the mcl BLS12-381 implementation in shared/.
 */
export function researchSign(domain: string, key: string, digest: Hex): Hex {
  return domainHash(`research-signature:${domain}`, key, digest);
}

export function researchVerify(
  domain: string,
  key: string,
  digest: Hex,
  signature: Hex,
): boolean {
  const expected = hexToBytes(researchSign(domain, key, digest));
  const actual = hexToBytes(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function bitmapFromIndices(indices: number[], size: number): Hex {
  const bytes = new Uint8Array(Math.ceil(size / 8));
  for (const index of indices) {
    if (!Number.isInteger(index) || index < 0 || index >= size) {
      throw new RangeError(`Bitmap index ${index} is outside [0, ${size})`);
    }
    const byteIndex = Math.floor(index / 8);
    bytes[byteIndex] = (bytes[byteIndex] ?? 0) | (1 << (index % 8));
  }
  return bytesToHex(bytes);
}

export function countBitmapBits(bitmap: Hex): number {
  let count = 0;
  for (const byte of hexToBytes(bitmap)) {
    let current = byte;
    while (current > 0) {
      count += current & 1;
      current >>>= 1;
    }
  }
  return count;
}
