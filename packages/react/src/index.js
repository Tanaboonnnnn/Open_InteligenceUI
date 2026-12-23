import { evaluateExpression } from '@open-inteligenceui/compiler/expression';
import { runUIStream } from '@open-inteligenceui/streaming';
import { assertRendererAdapter } from '@open-inteligenceui/runtime/renderer';
import { compileDocument } from '@open-inteligenceui/compiler';

// Stable defaults prevent React effects from restarting on every render.
const EMPTY_SCHEMAS = Object.freeze({});
const EMPTY_ACTIONS = Object.freeze([]);

/**
 * Create a React renderer for validated OpenUI instructions.
 * React is injected so the core and adapter contract remain independently testable.
 */
export function createReactRenderer({ React, components, runtime, data = {} }) {
  if (!React?.createElement) throw new TypeError('A React implementation is required');
  if (!components || typeof components !== 'object') throw new TypeError('A host component map is required');

  function renderNode(node) {
    if (node.op === 'text') return node.value;
    if (node.op === 'expression') return toRenderable(evaluateExpression(node.expression, data));
    if (node.op !== 'component') throw new TypeError(`Unknown runtime instruction: ${node.op}`);

    if (!Object.hasOwn(components, node.name)) throw new Error(`React component "${node.name}" is not registered by the host`);
    const entry = components[node.name];
    const Component = typeof entry === 'function' || typeof entry === 'string' ? entry : entry?.component;
    if (!Component) throw new Error(`React component "${node.name}" is not registered by the host`);

    const props = {};
    for (const [name, value] of Object.entries(node.props ?? {})) {
      if (name === 'key' || name === 'action') continue;
      props[name] = value && typeof value === 'object' && value.kind === 'expression'
        ? toRenderable(evaluateExpression(value.ast, data))
        : value;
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
    const children = (node.children ?? []).map(renderNode);
    return React.createElement(Component, props, ...children);
  }

  return assertRendererAdapter({
    render(instructions) {
      if (!Array.isArray(instructions)) throw new TypeError('instructions must be an array');
      return instructions.map(renderNode);
    },
  });
}

/** Build optional React context and streaming components without coupling core packages to React. */
export function createOpenUIReactBindings(React) {
  if (!React?.createElement || !React?.createContext || !React?.useEffect || !React?.useState || !React?.useMemo || !React?.useContext) {
    throw new TypeError('A React implementation with hooks is required');
  }
  const Context = React.createContext(null);

  function OpenUIProvider({ runtime, components, data = {}, children }) {
    const value = React.useMemo(() => ({ runtime, components, data }), [runtime, components, data]);
    return React.createElement(Context.Provider, { value }, children);
  }

  function OpenUI({ source, componentSchemas = EMPTY_SCHEMAS, actions = EMPTY_ACTIONS, fallback = null }) {
    const context = React.useContext(Context);
    if (!context?.runtime || !context?.components) throw new Error('OpenUI must be rendered inside OpenUIProvider');
    const owner = React.useMemo(() => Symbol('OpenUI document'), []);
    const [commitFailure, setCommitFailure] = React.useState(null);
    const result = React.useMemo(() => {
      try {
        const compiled = compileDocument(source, { components: componentSchemas, actions });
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
    }, [source, componentSchemas, actions, context.runtime, owner]);
    const renderer = React.useMemo(() => createReactRenderer({ React, components: context.components, runtime: context.runtime, data: context.data }), [context.components, context.runtime, context.data]);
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

  function OpenUIStream({ source, provider, messages, componentSchemas = EMPTY_SCHEMAS, actions = EMPTY_ACTIONS, signal, onUpdate, onError, fallback = null }) {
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
          source: streamSource, provider, messages, components: componentSchemas, actions,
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
    }, [source, provider, messages, componentSchemas, actions, context.runtime, owner, signal, onUpdate, onError]);

    const renderer = React.useMemo(() => createReactRenderer({ React, components: context.components, runtime: context.runtime, data: context.data }), [context.components, context.runtime, context.data]);
    if (failure) return fallback ?? React.createElement('div', { role: 'alert' }, 'Unable to render streamed UI.');
    try {
      return React.createElement(React.Fragment, null, ...renderer.render(instructions));
    } catch (error) {
      return fallback ?? React.createElement('div', { role: 'alert' }, 'Unable to render streamed UI.');
    }
  }

  function useOpenUIRuntime() {
    const context = React.useContext(Context);
    if (!context?.runtime) throw new Error('useOpenUIRuntime must be used inside OpenUIProvider');
    return context.runtime;
  }

  return { OpenUIProvider, OpenUI, OpenUIStream, useOpenUIRuntime };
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

function toRenderable(value) {
  if (value === null || value === undefined || typeof value === 'string' || typeof value === 'number') return value;
  if (typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(toRenderable);
  if (typeof value === 'object') return JSON.stringify(sanitizeData(value));
  return '';
}

function sanitizeData(value, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) throw new TypeError('Cyclic expression data cannot be rendered');
  const proto = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && proto !== Object.prototype && proto !== null) throw new TypeError('Only plain expression data can be rendered');
  seen.add(value);
  const output = Array.isArray(value) ? [] : Object.create(null);
  for (const key of Object.keys(value)) {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new TypeError(`Forbidden expression data property: ${key}`);
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !Object.hasOwn(descriptor, 'value')) throw new TypeError('Accessor expression data cannot be rendered');
    output[key] = sanitizeData(descriptor.value, seen);
  }
  seen.delete(value);
  return output;
}
