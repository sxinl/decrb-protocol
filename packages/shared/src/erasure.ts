const GF_SIZE = 256;
const GF_POLYNOMIAL = 0x11d;
const EXP = new Uint8Array(GF_SIZE * 2);
const LOG = new Uint8Array(GF_SIZE);

let value = 1;
for (let index = 0; index < GF_SIZE - 1; index += 1) {
  EXP[index] = value;
  LOG[value] = index;
  value <<= 1;
  if ((value & GF_SIZE) !== 0) value ^= GF_POLYNOMIAL;
}
for (let index = GF_SIZE - 1; index < EXP.length; index += 1) {
  EXP[index] = EXP[index - (GF_SIZE - 1)]!;
}

function gfMul(left: number, right: number): number {
  if (left === 0 || right === 0) return 0;
  return EXP[LOG[left]! + LOG[right]!]!;
}

function gfInv(input: number): number {
  if (input === 0) throw new Error("Cannot invert zero in GF(256)");
  return EXP[255 - LOG[input]!]!;
}

function gfPow(base: number, exponent: number): number {
  if (exponent === 0) return 1;
  if (base === 0) return 0;
  return EXP[(LOG[base]! * exponent) % 255]!;
}

function rowForShard(index: number, k: number): Uint8Array {
  const row = new Uint8Array(k);
  if (index < k) {
    row[index] = 1;
    return row;
  }
  const base = index - k + 1;
  for (let column = 0; column < k; column += 1) {
    row[column] = gfPow(base, column);
  }
  return row;
}

function invertMatrix(input: Uint8Array[]): Uint8Array[] {
  const size = input.length;
  const augmented = input.map((row, rowIndex) => {
    if (row.length !== size) throw new Error("Matrix must be square");
    const result = new Uint8Array(size * 2);
    result.set(row);
    result[size + rowIndex] = 1;
    return result;
  });

  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    while (pivot < size && augmented[pivot]![column] === 0) pivot += 1;
    if (pivot === size) throw new Error("Shard matrix is singular");
    [augmented[column], augmented[pivot]] = [augmented[pivot]!, augmented[column]!];

    const pivotRow = augmented[column]!;
    const inverse = gfInv(pivotRow[column]!);
    for (let cursor = 0; cursor < pivotRow.length; cursor += 1) {
      pivotRow[cursor] = gfMul(pivotRow[cursor]!, inverse);
    }

    for (let rowIndex = 0; rowIndex < size; rowIndex += 1) {
      if (rowIndex === column) continue;
      const row = augmented[rowIndex]!;
      const factor = row[column]!;
      if (factor === 0) continue;
      for (let cursor = 0; cursor < row.length; cursor += 1) {
        row[cursor] ^= gfMul(factor, pivotRow[cursor]!);
      }
    }
  }
  return augmented.map((row) => row.slice(size));
}

function multiplyMatrix(matrix: Uint8Array[], shards: Uint8Array[]): Uint8Array[] {
  const shardLength = shards[0]?.length ?? 0;
  return matrix.map((row) => {
    const output = new Uint8Array(shardLength);
    for (let column = 0; column < row.length; column += 1) {
      const coefficient = row[column]!;
      const shard = shards[column];
      if (shard === undefined) throw new Error("Missing source shard");
      for (let offset = 0; offset < shardLength; offset += 1) {
        output[offset] ^= gfMul(coefficient, shard[offset]!);
      }
    }
    return output;
  });
}

export interface EncodedShards {
  shards: Uint8Array[];
  originalLength: number;
  n: number;
  k: number;
}

export function encodeReedSolomon(data: Uint8Array, n: number, k: number): EncodedShards {
  if (!Number.isInteger(n) || !Number.isInteger(k) || k < 1 || n <= k || n > 255) {
    throw new RangeError("Reed-Solomon parameters must satisfy 1 <= k < n <= 255");
  }
  const shardLength = Math.max(1, Math.ceil(data.length / k));
  const dataShards = Array.from({ length: k }, (_, index) => {
    const shard = new Uint8Array(shardLength);
    shard.set(data.slice(index * shardLength, (index + 1) * shardLength));
    return shard;
  });
  const parityMatrix = Array.from({ length: n - k }, (_, index) =>
    rowForShard(k + index, k),
  );
  return {
    shards: [...dataShards, ...multiplyMatrix(parityMatrix, dataShards)],
    originalLength: data.length,
    n,
    k,
  };
}

export function decodeReedSolomon(
  available: Array<{ index: number; shard: Uint8Array }>,
  n: number,
  k: number,
  originalLength: number,
): Uint8Array {
  if (available.length < k) throw new Error(`Need at least ${k} shards`);
  const selected = available.slice(0, k);
  const shardLength = selected[0]?.shard.length ?? 0;
  if (selected.some(({ index, shard }) => index < 0 || index >= n || shard.length !== shardLength)) {
    throw new Error("Shard metadata is inconsistent");
  }
  const inverse = invertMatrix(selected.map(({ index }) => rowForShard(index, k)));
  const dataShards = multiplyMatrix(
    inverse,
    selected.map(({ shard }) => shard),
  );
  const joined = new Uint8Array(dataShards.length * shardLength);
  dataShards.forEach((shard, index) => joined.set(shard, index * shardLength));
  return joined.slice(0, originalLength);
}
