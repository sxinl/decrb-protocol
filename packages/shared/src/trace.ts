import {
  canonicalJson,
  concatBytes,
  domainHash,
  hashObject,
  hexToBytes,
  researchSign,
  sha256Hex,
  utf8,
} from "./crypto.ts";
import { buildMerkleTree, getMerkleProof, type MerkleTree } from "./merkle.ts";
import type {
  ExecutionEvent,
  Hex,
  ResourceDeliveryToken,
  TaskGraph,
  TaskGraphNode,
  GroupOpening,
  TraceCommitment,
  TraceOpening,
} from "./types.ts";

export function hashExecutionEvent(event: ExecutionEvent): Hex {
  return hashObject(event);
}

function asInt8Vector(input: Uint8Array): Int8Array {
  return new Int8Array(input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength));
}

function executeNode(node: TaskGraphNode, inputs: Uint8Array[]): Uint8Array {
  switch (node.op) {
    case "Identity":
      return new Uint8Array(inputs[0] ?? []);
    case "Hash":
      return hexToBytes(sha256Hex(inputs[0] ?? new Uint8Array()));
    case "Concat":
      return concatBytes(...inputs);
    case "Xor": {
      const length = Math.max(...inputs.map((input) => input.length), 0);
      const output = new Uint8Array(length);
      for (const input of inputs) {
        input.forEach((byte, index) => {
          output[index] = (output[index] ?? 0) ^ byte;
        });
      }
      return output;
    }
    case "ReLUInt8": {
      const source = asInt8Vector(inputs[0] ?? new Uint8Array());
      return new Uint8Array(Int8Array.from(source, (value) => Math.max(0, value)).buffer);
    }
    case "LinearInt8": {
      const source = asInt8Vector(inputs[0] ?? new Uint8Array());
      const weights = node.parameters?.weights;
      const bias = Number(node.parameters?.bias ?? 0);
      if (!Array.isArray(weights) || !weights.every(Number.isFinite)) {
        throw new Error(`LinearInt8 node ${node.id} has invalid weights`);
      }
      if (weights.length !== source.length) {
        throw new Error(`LinearInt8 node ${node.id} expected ${weights.length} inputs`);
      }
      let accumulator = bias;
      for (let index = 0; index < source.length; index += 1) {
        accumulator += source[index]! * Number(weights[index]);
      }
      return new Uint8Array(Int8Array.of(Math.max(-128, Math.min(127, accumulator))).buffer);
    }
  }
}

export interface ExecutionContext {
  taskId: Hex;
  teeId: Hex;
  vseId: Hex;
  leaseId: Hex;
  graphRoot: Hex;
  refsRoot: Hex;
  inputCommit: Hex;
  resourceToken: ResourceDeliveryToken;
  epoch: bigint;
  signingKey: string;
}

export interface ExecutionResult {
  outputs: Map<string, Uint8Array>;
  events: ExecutionEvent[];
  eventHashes: Hex[];
  groupRoots: Hex[];
  tl1Tree: MerkleTree;
  tl2Tree: MerkleTree;
  commitment: TraceCommitment;
}

export class DeterministicVse {
  execute(
    graph: TaskGraph,
    initialInputs: ReadonlyMap<string, Uint8Array>,
    context: ExecutionContext,
  ): ExecutionResult {
    const computedGraphRoot = hashObject(graph);
    if (computedGraphRoot.toLowerCase() !== context.graphRoot.toLowerCase()) {
      throw new Error("Task graph does not match graphRoot");
    }
    const values = new Map<string, Uint8Array>(initialInputs);
    const events: ExecutionEvent[] = [];
    let state = domainHash(
      "state-zero",
      context.taskId,
      context.graphRoot,
      context.refsRoot,
      context.vseId,
      context.inputCommit,
      context.leaseId,
    );

    for (const [index, node] of graph.nodes.entries()) {
      const inputs = node.inputs.map((id) => {
        const value = values.get(id);
        if (value === undefined) throw new Error(`Node ${node.id} is missing input ${id}`);
        return value;
      });
      const output = executeNode(node, inputs);
      const inputRoot = sha256Hex(concatBytes(...inputs));
      const outputRoot = sha256Hex(output);
      const depHash = hashObject(node.inputs);
      const nextState = domainHash(
        "execution-state",
        state,
        node.id,
        node.op,
        inputRoot,
        outputRoot,
      );
      events.push({
        index,
        nodeId: node.id,
        op: node.op,
        depHash,
        inputRoot,
        outputRoot,
        previousState: state,
        nextState,
        resourceToken: context.resourceToken.hBundle,
        criticality: node.critical ? 1 : 0,
      });
      values.set(node.id, output);
      state = nextState;
    }

    if (events.length === 0) throw new Error("Task graph must contain at least one node");
    const eventHashes = events.map(hashExecutionEvent);
    const tl1Tree = buildMerkleTree(eventHashes);
    const groups = new Map<string, Hex[]>();
    events.forEach((event, index) => {
      const existing = groups.get(event.op) ?? [];
      existing.push(eventHashes[index]!);
      groups.set(event.op, existing);
    });
    const groupRoots = [...groups.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([, hashes]) => buildMerkleTree(hashes).root);
    const tl2Tree = buildMerkleTree(groupRoots);
    const outputBytes = graph.outputs.map((id) => {
      const output = values.get(id);
      if (output === undefined) throw new Error(`Missing declared output ${id}`);
      return output;
    });
    const outCommit = domainHash(
      "output",
      sha256Hex(concatBytes(...outputBytes)),
      context.taskId,
      canonicalJson(graph.outputs),
    );
    const hReceipt = domainHash(
      "potc-receipt",
      context.taskId,
      context.teeId,
      context.vseId,
      context.leaseId,
      hashObject(context.resourceToken),
      tl1Tree.root,
      tl2Tree.root,
      outCommit,
      String(events.length),
    );
    const potcDigest = domainHash(
      "potc-message",
      hReceipt,
      hashObject(context.resourceToken),
      context.taskId,
      String(context.epoch),
    );
    const commitment: TraceCommitment = {
      taskId: context.taskId,
      teeId: context.teeId,
      vseId: context.vseId,
      leaseId: context.leaseId,
      tl1Root: tl1Tree.root,
      tl2Root: tl2Tree.root,
      outCommit,
      hReceipt,
      potc: researchSign("potc", context.signingKey, potcDigest),
      negativeMessagePoint: "0x",
      traceLength: events.length,
      groupCount: groupRoots.length,
    };
    return { outputs: values, events, eventHashes, groupRoots, tl1Tree, tl2Tree, commitment };
  }

  opening(result: ExecutionResult, eventIndex: number): TraceOpening {
    const event = result.events[eventIndex];
    const eventHash = result.eventHashes[eventIndex];
    if (event === undefined || eventHash === undefined) {
      throw new RangeError(`Trace event ${eventIndex} does not exist`);
    }
    return {
      event,
      eventHash,
      merkleProof: getMerkleProof(result.tl1Tree, eventIndex),
      resourceOpen: event.resourceToken,
      stateOpen: domainHash("state-opening", event.previousState, event.nextState),
      dependencyOpen: domainHash("dependency-opening", event.depHash, utf8(event.nodeId)),
    };
  }

  groupOpening(result: ExecutionResult, groupIndex: number): GroupOpening {
    const groupRoot = result.groupRoots[groupIndex];
    if (groupRoot === undefined) {
      throw new RangeError(`Trace group ${groupIndex} does not exist`);
    }
    return {
      groupIndex,
      groupRoot,
      merkleProof: getMerkleProof(result.tl2Tree, groupIndex),
    };
  }
}
