import { compileDocument } from '@open-inteligenceui/compiler';
import { consumeStream } from '@open-inteligenceui/streaming';
import { ProtocolError, validateRegionEvent } from './protocol.js';

// Only this SDK entry point holds these leases. The host remains responsible
// for not mutating a leased region directly outside this stream.
const activeRegions = new WeakMap();
const encoder = new TextEncoder();

function positiveLimit(name, value) {
  if (!Number.isSafeInteger(value) || value < 1) throw new RangeError(`${name} must be a positive safe integer`);
}

function enforcePayloadLimit(event, limit, message) {
  let remaining = limit;
  for (const part of [event.key, event.source]) {
    if (part === undefined) continue;
    if (part.length > remaining) throw new ProtocolError('PAYLOAD_LIMIT', message);
    remaining -= encoder.encode(part).length;
    if (remaining < 0) throw new ProtocolError('PAYLOAD_LIMIT', message);
  }
  return limit - remaining;
}

function checkAbort(signal) {
  if (!signal?.aborted) return;
  if (signal.reason?.name === 'AbortError') throw signal.reason;
  throw new DOMException('Aborted', 'AbortError');
}

/**
 * Consume host-decoded versioned events. No model-provided owner, compiled
 * instructions, network transport, credentials, or implicit retry.
 */
export async function runRegionStream({ source, runtime, owner, components = {}, actions = [], resources = [], limits, signal, onUpdate,
  maxFrames = 10000, maxPayloadBytes = 1024 * 1024, maxTotalPayloadBytes = 1024 * 1024 }) {
  if (!runtime || !['applyRegion', 'patchRegion', 'removeRegion'].every(name => typeof runtime[name] === 'function')) {
    throw new TypeError('A region-capable runtime is required');
  }
  if (typeof owner !== 'symbol' && (owner === null || typeof owner !== 'object')) {
    throw new TypeError('A host-owned region symbol or object is required');
  }
  positiveLimit('maxFrames', maxFrames);
  positiveLimit('maxPayloadBytes', maxPayloadBytes);
  positiveLimit('maxTotalPayloadBytes', maxTotalPayloadBytes);
  checkAbort(signal);
  if (!Array.isArray(resources)) throw new TypeError('resources must be an array of opaque ids');
  const grantedResources = [...resources];

  let owners = activeRegions.get(runtime);
  if (!owners) { owners = new Set(); activeRegions.set(runtime, owners); }
  if (owners.has(owner)) throw new ProtocolError('REGION_BUSY', 'A stream is already active for this region');
  owners.add(owner);

  let frames = 0, totalPayloadBytes = 0;
  try {
    await consumeStream(source, {
      signal, maxChunks: maxFrames,
      onChunk: async input => {
        checkAbort(signal);
        const event = validateRegionEvent(input);
        if (event.seq !== frames + 1) throw new ProtocolError('INVALID_SEQUENCE', 'Region event sequence is not the expected next value');
        if (frames === 0 && event.op !== 'replace') throw new ProtocolError('INVALID_OPERATION', 'A region stream must begin with replace');
        const remaining = maxTotalPayloadBytes - totalPayloadBytes;
        const payloadBytes = enforcePayloadLimit(event, Math.min(maxPayloadBytes, remaining), remaining < maxPayloadBytes
          ? 'Region stream total payload exceeds its byte limit' : 'Region event payload exceeds its byte limit');
        if (event.op === 'remove') {
          checkAbort(signal);
          runtime.removeRegion(owner, event.key);
        } else {
          const compiled = compileDocument(event.source, { components, actions, resources: grantedResources, limits });
          if (compiled.status !== 'complete') throw new ProtocolError('INVALID_OPERATION', 'Region event source must be complete');
          checkAbort(signal);
          if (event.op === 'replace') runtime.applyRegion(owner, compiled.instructions);
          else {
            const [node] = compiled.instructions;
            if (compiled.instructions.length !== 1 || node.op !== 'component' || node.key !== event.key) {
              throw new ProtocolError('INVALID_OPERATION', 'Patch must contain exactly one component with the matching stable key');
            }
            runtime.patchRegion(owner, event.key, node);
          }
        }
        frames++;
        totalPayloadBytes += payloadBytes;
        checkAbort(signal);
        await onUpdate?.({ seq: event.seq, op: event.op, tree: runtime.tree });
      },
    });
    checkAbort(signal);
    if (frames === 0) throw new ProtocolError('INVALID_OPERATION', 'A region stream must begin with replace');
    return { frames, tree: runtime.tree };
  } finally {
    owners.delete(owner);
    if (owners.size === 0) activeRegions.delete(runtime);
  }
}
