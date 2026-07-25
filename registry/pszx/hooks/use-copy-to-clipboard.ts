import * as React from "react"

export function useCopyToClipboard({ timeout = 2000 }: { timeout?: number } = {}) {
  const [isCopied, setIsCopied] = React.useState(false)

  const copyToClipboard = React.useCallback(
    async (value: string) => {
      if (!value || typeof navigator === "undefined" || !navigator.clipboard) {
        return false
      }

      try {
        await navigator.clipboard.writeText(value)
        setIsCopied(true)
        return true
      } catch {
        return false
      }
    },
    []
  )

  React.useEffect(() => {
    if (!isCopied) {
      return
    }

    const id = window.setTimeout(() => setIsCopied(false), timeout)
    return () => window.clearTimeout(id)
  }, [isCopied, timeout])

  return { isCopied, copyToClipboard }
}
