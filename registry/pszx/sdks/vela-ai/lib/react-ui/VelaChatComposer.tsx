"use client";

import type { FormEvent, ReactNode } from "react";
import type { VelaChatSendOptions } from "../headless";

// 这些组件由 registryDependencies 安装到目标项目，Vela 不复制它们的源码。
// @ts-ignore 目标项目通过 shadcn registryDependencies 提供此模块。
import { PromptInput, PromptInputFooter, PromptInputSubmit, PromptInputTextarea, PromptInputTools } from "@/components/ai-elements/prompt-input";
// @ts-ignore 目标项目通过 shadcn registryDependencies 提供此模块。
import type { PromptInputMessage } from "@/components/ai-elements/prompt-input";

export type VelaChatAttachment = PromptInputMessage["files"][number];

export interface VelaChatComposerProps {
  onSubmit: (content: string, options?: VelaChatSendOptions) => void | Promise<unknown>;
  onUploadFiles?: (files: VelaChatAttachment[]) => string[] | Promise<string[]>;
  onStop?: () => void;
  isStreaming?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  children?: ReactNode;
}

export function VelaChatComposer({
  onSubmit,
  onUploadFiles,
  onStop,
  isStreaming = false,
  disabled = false,
  placeholder = "输入消息…",
  className,
  children,
}: VelaChatComposerProps) {
  async function handleSubmit(message: PromptInputMessage, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isStreaming) {
      onStop?.();
      return;
    }

    const content = message.text.trim();
    if (!content && !message.files?.length) return;

    const fileIds = message.files?.length && onUploadFiles
      ? await onUploadFiles(message.files)
      : undefined;
    await onSubmit(content, fileIds?.length ? { file_ids: fileIds } : undefined);
  }

  return (
    <PromptInput
      className={className}
      onSubmit={handleSubmit}
      globalDrop
      multiple
    >
      <PromptInputTextarea disabled={disabled || isStreaming} placeholder={placeholder} />
      {children}
      <PromptInputFooter>
        <PromptInputTools />
        <PromptInputSubmit
          status={isStreaming ? "streaming" : "ready"}
          disabled={disabled}
        />
      </PromptInputFooter>
    </PromptInput>
  );
}
