import type { DetailedHTMLProps, HTMLAttributes } from 'react'
import type { SabilApi } from '../../preload/index'

declare global {
  interface Window {
    sabil: SabilApi
  }

  namespace React.JSX {
    interface IntrinsicElements {
      webview: DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & {
        src?: string
        allowpopups?: string
        partition?: string
      }
    }
  }
}

export {}
