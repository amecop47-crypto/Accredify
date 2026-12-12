import type { ElectronBridgeApi } from '@shared/types'

declare global {
  interface Window {
    electronApi: ElectronBridgeApi
  }
}
