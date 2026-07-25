import { Check, Copy } from "lucide-react"

import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard"
import { cn } from "@/lib/utils"

interface CopyButtonProps extends React.ComponentProps<"button"> {
  value: string
}

export function CopyButton({ value, className, ...props }: CopyButtonProps) {
  const { isCopied, copyToClipboard } = useCopyToClipboard()

  return (
    <button
      type="button"
      aria-label={isCopied ? "已复制" : "复制"}
      onClick={() => copyToClipboard(value)}
      className={cn(
        "inline-flex size-8 items-center justify-center rounded-md border border-input bg-background text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className
      )}
      {...props}
    >
      {isCopied ? <Check className="size-4" /> : <Copy className="size-4" />}
    </button>
  )
}
