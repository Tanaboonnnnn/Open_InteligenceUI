import { evaluateExpression } from '@open-inteligenceui/compiler/expression';
import { runUIStream, runProgressiveUIStream } from '@open-inteligenceui/streaming';
import { runRegionStream, validateResourceReference } from '@open-inteligenceui/core';
import { assertRendererAdapter } from '@open-inteligenceui/runtime/renderer';
import { normalizeJSONData } from '@open-inteligenceui/runtime';
import { compileDocument } from '@open-inteligenceui/compiler';

// Stable defaults prevent React effects from restarting on every render.
const EMPTY_SCHEMAS = Object.freeze({});
const EMPTY_DATA = Object.freeze({});
const EMPTY_ACTIONS = Object.freeze([]);
const EMPTY_RESOURCES = Object.freeze([]);

/**
 * Create a React renderer for validated OpenUI instructions.
 * React is injected so the core and adapter contract remain independently testable.
 */
export function createReactRenderer({ React, components, runtime, data = {}, maxRenderBytes = 1024 * 1024, maxRenderDepth = 64 }) {
  if (!React?.createElement) throw new TypeError('A React implementation is required');
  if (!components || typeof components !== 'object') throw new TypeError('A host component map is required');
  for (const [name, value] of Object.entries({ maxRenderBytes, maxRenderDepth })) {
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`${name} must be a nonnegative safe integer`);
  }

  function renderNode(node, budget) {
    if (node.op === 'text') { chargeRenderString(node.value, budget); return node.value; }
    if (node.op === 'expression') return toRenderable(evaluateExpression(node.expression, data), budget, maxRenderDepth);
    if (node.op !== 'component') throw new TypeError(`Unknown runtime instruction: ${node.op}`);

    if (!Object.hasOwn(components, node.name)) throw new Error(`React component "${node.name}" is not registered by the host`);
    const entry = components[node.name];
    const Component = typeof entry === 'function' || typeof entry === 'string' ? entry : entry?.component;
    if (!Component) throw new Error(`React component "${node.name}" is not registered by the host`);

    chargeRenderString(node.name, budget);
    const props = Object.create(null);
    for (const [name, value] of Object.entries(node.props ?? {})) {
      chargeRenderString(name, budget);
      if (name === 'key' || name === 'action') continue;
      if (['__proto__', 'prototype', 'constructor', 'dangerouslySetInnerHTML', 'ref'].includes(name) || /^on[A-Z]/.test(name)) throw new TypeError(`Reserved property "${name}" is not allowed`);
      if (value && typeof value === 'object' && value.kind === 'resource') {
        if (typeof Component === 'string') throw new Error('Resource references require a trusted host component, not an intrinsic DOM tag');
        const reference = validateResourceReference(value);
        chargeRenderString(reference.id, budget);
        props[name] = reference;
      } else {
        props[name] = value && typeof value === 'object' && value.kind === 'expression'
          ? toRenderable(evaluateExpression(value.ast, data), budget, maxRenderDepth)
          : value;
        if (!(value && typeof value === 'object' && value.kind === 'expression') && typeof value === 'string') chargeRenderString(value, budget);
      }
    }
    if (node.key !== undefined) props.key = node.key;
    if (node.props?.action !== undefined) {
      if (!runtime) throw new Error('An OpenUI runtime is required for action-enabled components');
      const action = node.props.action;
      props.onClick = event => {
        const payload = {};
        if (typeof node.key === 'string') payload.key = node.key;
        const value = event?.currentTarget?.value;
        if (typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) payload.value = value;
        return runtime.dispatch(action, payload);
      };
    }
    const children = (node.children ?? []).map(child => renderNode(child, budget));
    return React.createElement(Component, props, ...children);
  }

  return assertRendererAdapter({
    render(instructions) {
      if (!Array.isArray(instructions)) throw new TypeError('instructions must be an array');
      const budget = { remaining: maxRenderBytes };
      return instructions.map(node => renderNode(node, budget));
    },
  });
}

/** Build optional React context and streaming components without coupling core packages to React. */
export function createOpenUIReactBindings(React) {
  if (!React?.createElement || !React?.createContext || !React?.useEffect || !React?.useState || !React?.useMemo || !React?.useContext) {
    throw new TypeError('A React implementation with hooks is required');
  }
  const Context = React.createContext(null);

  function OpenUIProvider({ runtime, components, data = EMPTY_DATA, renderLimits, children }) {
    const value = React.useMemo(() => ({ runtime, components, data, renderLimits }), [runtime, components, data, renderLimits]);
    return React.createElement(Context.Provider, { value }, children);
  }

  function OpenUI({ source, componentSchemas = EMPTY_SCHEMAS, actions = EMPTY_ACTIONS, resources = EMPTY_RESOURCES, fallback = null }) {
    const context = React.useContext(Context);
    if (!context?.runtime || !context?.components) throw new Error('OpenUI must be rendered inside OpenUIProvider');
    const owner = React.useMemo(() => Symbol('OpenUI document'), []);
    const [commitFailure, setCommitFailure] = React.useState(null);
    const result = React.useMemo(() => {
      try {
        const compiled = compileDocument(source, { components: componentSchemas, actions, resources });
        if (compiled.status === 'pending') return { pending: true };
        const instructions = deepFreezeInstructions(compiled.instructions);
        if (typeof context.runtime.validateRegion !== 'function' || typeof context.runtime.applyRegion !== 'function') {
          throw new TypeError('OpenUI requires a runtime with validated document regions');
        }
        context.runtime.validateRegion(owner, instructions);
        return { instructions };
      } catch (error) {
        return { error };
      }
    }, [source, componentSchemas, actions, resources, context.runtime, owner]);
    const renderer = React.useMemo(() => createReactRenderer({ React, components: context.components, runtime: context.runtime, data: context.data, maxRenderBytes: context.renderLimits?.maxRenderBytes, maxRenderDepth: context.renderLimits?.maxRenderDepth }), [context.components, context.runtime, context.data, context.renderLimits]);
    let rendered = null;
    let renderFailure = null;
    if (result.instructions && !commitFailure) {
      try { rendered = renderer.render(result.instructions); }
      catch (error) { renderFailure = error; }
    }
    React.useEffect(() => {
      try {
        if (result.instructions && !renderFailure) context.runtime.applyRegion(owner, result.instructions);
        else context.runtime.clearRegion(owner);
        setCommitFailure(null);
      } catch (error) {
        context.runtime.clearRegion(owner);
        setCommitFailure(error);
      }
    }, [result, renderFailure, context.runtime, owner]);
    React.useEffect(() => () => context.runtime.clearRegion(owner), [context.runtime, owner]);
    if (result.error || commitFailure || renderFailure) return fallback ?? React.createElement('div', { role: 'alert' }, 'Unable to render Open_InteligenceUI source.');
    if (result.pending) return fallback;
    return React.createElement(React.Fragment, null, ...rendered);
  }

  function OpenUIStream({ source, provider, messages, componentSchemas = EMPTY_SCHEMAS, actions = EMPTY_ACTIONS, resources = EMPTY_RESOURCES, maxChunks, maxBufferBytes, maxChunkBytes, maxDocumentBytes, signal, onUpdate, onError, fallback = null }) {
    const context = React.useContext(Context);
    if (!context?.runtime || !context?.components) throw new Error('OpenUIStream must be rendered inside OpenUIProvider');
    const owner = React.useMemo(() => Symbol('OpenUI stream'), []);
    const [instructions, setInstructions] = React.useState([]);
    const [failure, setFailure] = React.useState(null);

    React.useEffect(() => {
      const controller = new AbortController();
      let active = true;
      const relayAbort = () => controller.abort(signal?.reason);
      if (signal?.aborted) relayAbort();
      else signal?.addEventListener('abort', relayAbort, { once: true });
      setInstructions([]);
      setFailure(null);
      const start = async () => {
        // A pre-aborted subscription must not invoke a host factory or iterator.
        if (controller.signal.aborted) return;
        // A React effect can restart (including in development StrictMode).
        // A one-shot iterator cannot safely be reused; require a factory that
        // creates a fresh iterable for each subscription instead.
        const streamSource = prepareSubscriptionSource(source, controller.signal);
        return runUIStream({
          source: streamSource, provider, messages, components: componentSchemas, actions, resources, maxChunks, maxBufferBytes, maxChunkBytes, maxDocumentBytes,
          runtime: {
            apply: next => {
              if (!active || controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
              return context.runtime.applyRegion(owner, next);
            },
            get tree() { return context.runtime.tree; },
          },
          signal: controller.signal,
          onUpdate: async update => {
            if (!active) return;
            setInstructions(update.instructions);
            await onUpdate?.(update);
          },
        });
      };
      start().catch(error => {
        if (!active || error?.name === 'AbortError') return;
        context.runtime.clearRegion(owner);
        setInstructions([]);
        setFailure(error);
        onError?.(error);
      });
      return () => {
        active = false;
        controller.abort();
        context.runtime.clearRegion(owner);
        signal?.removeEventListener('abort', relayAbort);
      };
    }, [source, provider, messages, componentSchemas, actions, resources, maxChunks, maxBufferBytes, maxChunkBytes, maxDocumentBytes, context.runtime, owner, signal, onUpdate, onError]);

    const renderer = React.useMemo(() => createReactRenderer({ React, components: context.components, runtime: context.runtime, data: context.data, maxRenderBytes: context.renderLimits?.maxRenderBytes, maxRenderDepth: context.renderLimits?.maxRenderDepth }), [context.components, context.runtime, context.data, context.renderLimits]);
    if (failure) return fallback ?? React.createElement('div', { role: 'alert' }, 'Unable to render streamed UI.');
    try {
      return React.createElement(React.Fragment, null, ...renderer.render(instructions));
    } catch (error) {
      if (Boundary) throw error;
      return fallback ?? React.createElement('div', { role: 'alert' }, 'Unable to render streamed UI.');
    }
  }

  function OpenUIRegionStream({ source, componentSchemas = EMPTY_SCHEMAS, actions = EMPTY_ACTIONS, resources = EMPTY_RESOURCES, limits, maxFrames, maxPayloadBytes, maxTotalPayloadBytes, signal, onUpdate, onError, fallback = null }) {
    const context = React.useContext(Context);
    if (!context?.runtime || !context?.components) throw new Error('OpenUIRegionStream must be rendered inside OpenUIProvider');
    const [instructions, setInstructions] = React.useState([]);
    const [failure, setFailure] = React.useState(null);

    React.useEffect(() => {
      // One owner per subscription, not per mounted component. StrictMode can
      // restart the effect before the aborted previous lease has settled.
      const owner = Symbol('OpenUI region stream');
      const controller = new AbortController();
      let active = true;
      const relayAbort = () => controller.abort(signal?.reason);
      if (signal?.aborted) relayAbort();
      else signal?.addEventListener('abort', relayAbort, { once: true });
      setInstructions([]);
      setFailure(null);
      const start = async () => {
        if (controller.signal.aborted) return;
        if (typeof context.runtime.getRegionTree !== 'function' || typeof context.runtime.clearRegion !== 'function') {
          throw new TypeError('OpenUIRegionStream requires a runtime with scoped region reads and cleanup');
        }
        return runRegionStream({
          source: prepareSubscriptionSource(source, controller.signal), runtime: context.runtime, owner,
          components: componentSchemas, actions, resources, limits, maxFrames, maxPayloadBytes, maxTotalPayloadBytes, signal: controller.signal,
          onUpdate: async update => {
            if (!active || controller.signal.aborted) return;
            const tree = context.runtime.getRegionTree(owner);
            setInstructions(tree);
            // The React subscription receives only its own region, not sibling
            // documents or the aggregate host tree.
            await onUpdate?.({ ...update, tree });
          },
        });
      };
      start().catch(error => {
        if (!active || error?.name === 'AbortError') return;
        context.runtime.clearRegion?.(owner);
        setInstructions([]);
        setFailure(error);
        onError?.(error);
      });
      return () => {
        active = false;
        controller.abort();
        context.runtime.clearRegion?.(owner);
        signal?.removeEventListener('abort', relayAbort);
      };
    }, [source, componentSchemas, actions, resources, limits, maxFrames, maxPayloadBytes, maxTotalPayloadBytes, signal, context.runtime, onUpdate, onError]);

    const renderer = React.useMemo(() => createReactRenderer({ React, components: context.components, runtime: context.runtime, data: context.data, maxRenderBytes: context.renderLimits?.maxRenderBytes, maxRenderDepth: context.renderLimits?.maxRenderDepth }), [context.components, context.runtime, context.data, context.renderLimits]);
    if (failure) return fallback ?? React.createElement('div', { role: 'alert' }, 'Unable to render Open_InteligenceUI region stream.');
    try {
      return React.createElement(React.Fragment, null, ...renderer.render(instructions));
    } catch (error) {
      if (Boundary) throw error;
      return fallback ?? React.createElement('div', { role: 'alert' }, 'Unable to render Open_InteligenceUI region stream.');
    }
  }

  function OpenUIProgressiveStream({ source, provider, messages, componentSchemas = EMPTY_SCHEMAS,
    actions = EMPTY_ACTIONS, resources = EMPTY_RESOURCES, limits, maxChunks, maxDocumentBytes, maxNodes, maxDepth,
    maxBufferBytes, maxChunkBytes, signal, onPreview, renderPreview, onError, fallback = null }) {
    const context = React.useContext(Context);
    if (!context?.runtime || !context?.components) throw new Error('OpenUIProgressiveStream must be rendered inside OpenUIProvider');
    const [preview, setPreview] = React.useState([]);
    const [instructions, setInstructions] = React.useState(null);
    const [failure, setFailure] = React.useState(null);
    const [cancelled, setCancelled] = React.useState(false);
    React.useEffect(() => {
      const owner = Symbol('OpenUI progressive stream');
      const controller = new AbortController();
      let active = true;
      const relayAbort = () => controller.abort(signal?.reason);
      if (signal?.aborted) relayAbort();
      else signal?.addEventListener('abort', relayAbort, { once: true });
      setPreview([]);
      setInstructions(null);
      setFailure(null);
      setCancelled(false);
      const start = async () => {
        if (controller.signal.aborted) { setCancelled(true); return; }
        return runProgressiveUIStream({
          source: prepareSubscriptionSource(source, controller.signal), provider, messages,
          components: componentSchemas, actions, resources, limits, maxChunks, maxDocumentBytes, maxNodes, maxDepth,
          maxBufferBytes, maxChunkBytes, signal: controller.signal,
          runtime: {
            apply: next => {
              if (!active || controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
              return context.runtime.applyRegion(owner, next);
            },
            get tree() { return context.runtime.tree; },
          },
          onPreview: async update => {
            if (!active || controller.signal.aborted) return;
            setPreview(update.preview);
            await onPreview?.(update);
          },
        });
      };
      start().then(result => {
        if (!active || controller.signal.aborted || !result) return;
        setInstructions(result.instructions);
        setPreview([]);
      }).catch(error => {
        if (!active) return;
        context.runtime.clearRegion(owner);
        setPreview([]);
        setInstructions(null);
        if (error?.name === 'AbortError') { setCancelled(true); return; }
        setFailure(error);
        onError?.(error);
      });
      return () => {
        active = false;
        controller.abort();
        context.runtime.clearRegion(owner);
        signal?.removeEventListener('abort', relayAbort);
      };
    }, [source, provider, messages, componentSchemas, actions, resources, limits, maxChunks, maxDocumentBytes,
      maxNodes, maxDepth, maxBufferBytes, maxChunkBytes, signal, context.runtime, onPreview, onError]);
    const renderer = React.useMemo(() => createReactRenderer({ React, components: context.components, runtime: context.runtime, data: context.data, maxRenderBytes: context.renderLimits?.maxRenderBytes, maxRenderDepth: context.renderLimits?.maxRenderDepth }), [context.components, context.runtime, context.data, context.renderLimits]);
    if (cancelled) return null;
    if (failure) return fallback ?? React.createElement('div', { role: 'alert' }, 'Unable to render progressive UI.');
    try {
      if (instructions) return React.createElement(React.Fragment, null, ...renderer.render(instructions));
      if (renderPreview) return renderPreview(preview);
      // No host components, expressions, model props, actions or resources
      // are used by the default preview. Only escaped text and inert layout.
      const inert = (node, index) => node.kind === 'text' ? node.value : node.kind === 'component'
        ? React.createElement('div', { key: index }, ...node.children.map(inert)) : null;
      return React.createElement('div', { 'data-openui-preview': '', 'aria-busy': true }, ...preview.map(inert));
    } catch (error) {
      if (Boundary) throw error;
      return fallback ?? React.createElement('div', { role: 'alert' }, 'Unable to render progressive UI.');
    }
  }

  function useOpenUIRuntime() {
    const context = React.useContext(Context);
    if (!context?.runtime) throw new Error('useOpenUIRuntime must be used inside OpenUIProvider');
    return context.runtime;
  }

  const idleResource = Object.freeze({ status: 'idle' });
  const pendingResource = Object.freeze({ status: 'pending' });

  function useOpenUIResource(resolver, reference) {
    const id = reference == null ? null : validateResourceReference(reference).id;
    if (id !== null && typeof resolver?.resolve !== 'function') throw new TypeError('A host resource resolver is required');
    const [state, setState] = React.useState(null);
    React.useEffect(() => {
      if (id === null) { setState(null); return; }
      const controller = new AbortController();
      let active = true;
      setState({ resolver, id, result: pendingResource });
      // StrictMode may clean up a just-started effect before this deferred
      // provider dispatch. Never start work for an inactive subscription.
      Promise.resolve().then(() => {
        if (!active || controller.signal.aborted) return;
        return resolver.resolve(Object.freeze({ kind: 'resource', id }), { signal: controller.signal });
      }).then(value => {
        if (active && !controller.signal.aborted) setState({ resolver, id, result: { status: 'ready', value } });
      }).catch(error => {
        if (active && !controller.signal.aborted) setState({ resolver, id, result: { status: 'error', error } });
      });
      return () => { active = false; controller.abort(); };
    }, [resolver, id]);
    if (id === null) return idleResource;
    // A changed id/resolver must not display another resource's previous
    // result while React has not yet processed the new effect.
    return state?.resolver === resolver && state.id === id ? state.result : pendingResource;
  }

  // Catch trusted child component render/lifecycle failures outside the
  // subscription component. React unmounts the failed subtree, so the usual
  // region cleanup and abort effects run instead of leaving an orphan.
  let Boundary = null;
  if (typeof React.Component === 'function') {
    Boundary = class OpenUIRenderBoundary extends React.Component {
      constructor(props) {
        super(props);
        this.state = { failed: false, reset: props.reset };
      }
      static getDerivedStateFromError() { return { failed: true }; }
      static getDerivedStateFromProps(props, state) {
        return props.reset === state.reset ? null : { failed: false, reset: props.reset };
      }
      componentDidCatch(error) { this.props.onError?.(error); }
      render() {
        return this.state.failed
          ? this.props.fallback ?? React.createElement('div', { role: 'alert' }, 'Unable to render Open_InteligenceUI component.')
          : this.props.children;
      }
    };
  }
  function protect(Inner) {
    // Preserve the injectable lightweight hook harness, which does not offer
    // React class components. Real React (18+) provides the boundary.
    if (!Boundary) return Inner;
    return function ProtectedOpenUI(props) {
      const context = React.useContext(Context);
      const reset = React.useMemo(() => Symbol('render attempt'), [
        props.resetKey, props.source, props.provider, props.messages, props.componentSchemas, props.actions, props.resources,
        props.limits, props.maxFrames, props.maxPayloadBytes, props.maxTotalPayloadBytes, props.maxChunks,
        props.maxDocumentBytes, props.maxBufferBytes, props.maxChunkBytes, props.maxNodes, props.maxDepth,
        props.signal, props.renderPreview, context?.runtime, context?.components, context?.data, context?.renderLimits,
      ]);
      return React.createElement(Boundary, { reset, fallback: props.fallback, onError: props.onError },
        React.createElement(Inner, props));
    };
  }

  return {
    OpenUIProvider, OpenUI: protect(OpenUI), OpenUIStream: protect(OpenUIStream),
    OpenUIRegionStream: protect(OpenUIRegionStream), OpenUIProgressiveStream: protect(OpenUIProgressiveStream),
    useOpenUIRuntime, useOpenUIResource,
  };
}

function prepareSubscriptionSource(source, signal) {
  if (typeof source === 'function') return source({ signal });
  if (source == null || typeof source[Symbol.asyncIterator] !== 'function') return source;
  const iterator = source[Symbol.asyncIterator]();
  if (iterator === source) throw new TypeError('A one-shot stream cannot restart in React; supply a source factory that returns a fresh AsyncIterable for each subscription');
  return { [Symbol.asyncIterator]: () => iterator };
}

function deepFreezeInstructions(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreezeInstructions(child);
    Object.freeze(value);
  }
  return value;
}

const renderEncoder = new TextEncoder();
function chargeRenderString(value, budget) {
  if (typeof value !== 'string') throw new TypeError('Render text must be a string');
  if (value.length > budget.remaining) throw new TypeError('Render data exceeds the configured size limit');
  budget.remaining -= renderEncoder.encode(value).length;
  if (budget.remaining < 0) throw new TypeError('Render data exceeds the configured size limit');
}

function renderNormalized(value) {
  if (typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(renderNormalized);
  if (value !== null && typeof value === 'object') return JSON.stringify(value);
  return value;
}

function toRenderable(value, budget, maxDepth) {
  if (value === undefined) return undefined;
  try {
    const normalized = normalizeJSONData(value, { maxBytes: budget.remaining, maxDepth });
    budget.remaining -= normalized.bytes;
    // Only normalized plain JSON reaches stringify or Array.prototype.map.
    return renderNormalized(normalized.value);
  } catch (error) {
    const message = error?.message ?? '';
    if (message.includes('accessors are forbidden')) throw new TypeError('Accessor expression data cannot be rendered');
    throw new TypeError(message.replace(/^Action input/, 'Expression data') || 'Invalid expression data');
  }
}
