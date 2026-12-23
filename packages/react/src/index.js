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
        if (typeof event?.currentTarget?.value === 'string') payload.value = event.currentTarget.value;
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
    const result = React.useMemo(() => {
      try {
        const compiled = compileDocument(source, { components: componentSchemas, actions });
        if (compiled.status === 'pending') return { pending: true };
        return { instructions: compiled.instructions };
      } catch (error) {
        return { error };
      }
    }, [source, componentSchemas, actions]);
    React.useEffect(() => {
      if (result.instructions) context.runtime.apply(result.instructions);
    }, [result, context.runtime]);
    const renderer = React.useMemo(() => createReactRenderer({ React, components: context.components, runtime: context.runtime, data: context.data }), [context.components, context.runtime, context.data]);
    if (result.error) return fallback ?? React.createElement('div', { role: 'alert' }, 'Unable to compile Open_InteligenceUI source.');
    if (result.pending) return fallback;
    return React.createElement(React.Fragment, null, ...renderer.render(result.instructions));
  }

  function OpenUIStream({ provider, messages, componentSchemas = EMPTY_SCHEMAS, actions = EMPTY_ACTIONS, signal, onUpdate, onError, fallback = null }) {
    const context = React.useContext(Context);
    if (!context?.runtime || !context?.components) throw new Error('OpenUIStream must be rendered inside OpenUIProvider');
    const [instructions, setInstructions] = React.useState([]);
    const [failure, setFailure] = React.useState(null);

    React.useEffect(() => {
      const controller = new AbortController();
      let active = true;
      const relayAbort = () => controller.abort(signal?.reason);
      if (signal?.aborted) relayAbort();
      else signal?.addEventListener('abort', relayAbort, { once: true });
      setFailure(null);
      runUIStream({
        provider, messages, components: componentSchemas, actions,
        runtime: context.runtime, signal: controller.signal,
        onUpdate: async update => {
          if (!active) return;
          setInstructions(update.instructions);
          await onUpdate?.(update);
        },
      }).catch(error => {
        if (!active || error?.name === 'AbortError') return;
        setFailure(error);
        onError?.(error);
      });
      return () => {
        active = false;
        controller.abort();
        signal?.removeEventListener('abort', relayAbort);
      };
    }, [provider, messages, componentSchemas, actions, context.runtime, signal, onUpdate, onError]);

    const renderer = React.useMemo(() => createReactRenderer({ React, components: context.components, runtime: context.runtime, data: context.data }), [context.components, context.runtime, context.data]);
    if (failure) return fallback ?? React.createElement('div', { role: 'alert' }, 'Unable to render streamed UI.');
    return React.createElement(React.Fragment, null, ...renderer.render(instructions));
  }

  function useOpenUIRuntime() {
    const context = React.useContext(Context);
    if (!context?.runtime) throw new Error('useOpenUIRuntime must be used inside OpenUIProvider');
    return context.runtime;
  }

  return { OpenUIProvider, OpenUI, OpenUIStream, useOpenUIRuntime };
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
