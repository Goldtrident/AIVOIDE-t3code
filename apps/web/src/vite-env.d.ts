/// <reference types="vite-plus/client" />

import type { DesktopBridge, LocalApi } from "@t3tools/contracts";
import type * as React from "react";

interface ImportMetaEnv {
  readonly VITE_HTTP_URL: string;
  readonly VITE_WS_URL: string;
  readonly VITE_HOSTED_APP_URL: string;
  readonly VITE_HOSTED_APP_CHANNEL: string;
  readonly VITE_CLERK_PUBLISHABLE_KEY: string;
  readonly VITE_CLERK_JWT_TEMPLATE: string;
  readonly VITE_RELAY_OTLP_TRACES_URL: string;
  readonly VITE_RELAY_OTLP_TRACES_DATASET: string;
  readonly VITE_RELAY_OTLP_TRACES_TOKEN: string;
  readonly APP_VERSION: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare global {
  interface ElectronWebviewElement extends HTMLElement {
    reload(): void;
    send(channel: string, ...args: unknown[]): void;
  }

  interface ElectronWebviewIpcMessageEvent extends Event {
    readonly channel: string;
    readonly args: unknown[];
  }

  interface Window {
    nativeApi?: LocalApi;
    desktopBridge?: DesktopBridge;
  }

  namespace JSX {
    interface IntrinsicElements {
      webview: React.DetailedHTMLProps<
        React.HTMLAttributes<ElectronWebviewElement>,
        ElectronWebviewElement
      > & {
        allowpopups?: boolean | string;
        partition?: string;
        preload?: string;
        src?: string;
        webpreferences?: string;
      };
    }
  }
}
