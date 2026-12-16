import { useEffect } from 'react'

const SCRIPT = 'https://fairscale.xyz/trust-widget.js?v=write-x-10'

declare global {
  interface Window {
    fairscaleTrustWidgetBoot?: () => void
  }
}

/**
 * FairScale trust widget: Spark's FairScore and reviews, in an iframe served by fairscale.xyz.
 * Their loader mounts every [data-fairscale-trust] node on load; when it is already on the page
 * (the user came back to Home), it is booted again for the new node.
 */
export function FairScaleWidget({ slug = 'spark', layout = 'trustbox' }: { slug?: string; layout?: 'micro' | 'trustbox' }) {
  useEffect(() => {
    if (window.fairscaleTrustWidgetBoot) {
      window.fairscaleTrustWidgetBoot()
      return
    }
    if (document.querySelector(`script[src="${SCRIPT}"]`)) return
    const script = document.createElement('script')
    script.src = SCRIPT
    script.async = true
    document.body.appendChild(script)
  }, [])

  // The loader sets inline width/margin on the node itself, so the size lives on a wrapper.
  return (
    <div className={layout === 'micro' ? 'mx-auto min-h-16 w-full max-w-[440px]' : 'mx-auto min-h-[280px] w-[380px] max-w-full'}>
      <div data-fairscale-trust={slug} data-layout={layout} />
    </div>
  )
}
