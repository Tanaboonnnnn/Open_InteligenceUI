import React from 'react';
import { createReactRenderer, createOpenUIReactBindings } from './index.js';

export { createReactRenderer, createOpenUIReactBindings };
const bindings = createOpenUIReactBindings(React);
export const OpenUIProvider = bindings.OpenUIProvider;
export const OpenUI = bindings.OpenUI;
export const OpenUIStream = bindings.OpenUIStream;
export const useOpenUIRuntime = bindings.useOpenUIRuntime;
