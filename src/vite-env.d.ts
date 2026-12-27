/// <reference types="vite/client" />
import type { Poe2ApiBridge } from './types/ipc';

declare global {
  interface Window {
    poe2Api?: Poe2ApiBridge;
  }
}
