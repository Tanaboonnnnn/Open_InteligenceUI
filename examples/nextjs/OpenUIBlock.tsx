'use client';

import * as React from 'react';
import { OpenUIRuntime } from '@open-inteligenceui/core';
import { OpenUIProvider, OpenUI } from '@open-inteligenceui/react';
import { createDefaultComponentRegistry, getDefaultComponentSchemas } from '@open-inteligenceui/components';

const components = createDefaultComponentRegistry(React);
const componentSchemas = getDefaultComponentSchemas();

/** Drop this component into a Next.js App Router page or a regular React app. */
export function OpenUIBlock({ source }: { source: string }) {
  // Allocate host state per mounted app instance, not as a server-side singleton.
  const runtime = React.useMemo(() => new OpenUIRuntime(), []);

  return (
    <OpenUIProvider runtime={runtime} components={components}>
      <OpenUI
        source={source}
        componentSchemas={componentSchemas}
        fallback={<p aria-live="polite">Waiting for complete UI markup…</p>}
      />
    </OpenUIProvider>
  );
}
