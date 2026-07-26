"use client";

import type { ComponentProps, ReactNode } from "react";
import type { VelaChatMessage } from "../headless";

// 这些组件由 registryDependencies 安装到目标项目，Vela 不复制它们的源码。
// @ts-ignore 目标项目通过 shadcn registryDependencies 提供此模块。
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
// @ts-ignore 目标项目通过 shadcn registryDependencies 提供此模块。
import { MessageScroller, MessageScrollerButton, MessageScrollerContent, MessageScrollerItem, MessageScrollerProvider, MessageScrollerViewport } from "@/components/ui/message-scroller";

export interface VelaMessagesProps {
  messages: VelaChatMessage[];
  streamingMessage?: VelaChatMessage | null;
  className?: string;
  empty?: ReactNode;
  messageClassName?: string;
  renderMessage?: (message: VelaChatMessage, index: number) => ReactNode;
  scrollerProps?: ComponentProps<typeof MessageScroller>;
}

function messageFromRole(role: VelaChatMessage["role"]): "user" | "assistant" {
  return role === "user" ? "user" : "assistant";
}

export function VelaMessages({
  messages,
  streamingMessage,
  className,
  empty = <div className="flex min-h-32 items-center justify-center text-sm text-muted-foreground">开始一段新的对话</div>,
  messageClassName,
  renderMessage,
  scrollerProps,
}: VelaMessagesProps) {
  const visibleMessages = streamingMessage ? [...messages, streamingMessage] : messages;

  return (
    <MessageScrollerProvider autoScroll defaultScrollPosition="last-anchor">
      <MessageScroller {...scrollerProps} className={`h-full min-h-0 ${className ?? ""}`}>
        <MessageScrollerViewport>
          <MessageScrollerContent>
            {visibleMessages.length === 0 ? empty : visibleMessages.map((message, index) => (
              <MessageScrollerItem
                key={message.id}
                messageId={message.id}
                scrollAnchor={message.role === "user"}
              >
                {renderMessage?.(message, index) ?? (
                  <Message from={messageFromRole(message.role)} className={messageClassName}>
                    <MessageContent>
                      <MessageResponse>{message.content}</MessageResponse>
                    </MessageContent>
                  </Message>
                )}
              </MessageScrollerItem>
            ))}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton />
      </MessageScroller>
    </MessageScrollerProvider>
  );
}
