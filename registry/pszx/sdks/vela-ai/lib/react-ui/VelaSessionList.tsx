"use client";

import { Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";

// 由 registryDependencies 安装到目标项目。
// @ts-ignore 目标项目通过 shadcn registryDependencies 提供此模块。
import { Button } from "@/components/ui/button";

export interface VelaSessionListProps {
  sessions: Array<{ id: string; title: string }>;
  activeSessionId?: string | null;
  onSelect: (sessionId: string) => void;
  onCreate?: () => void | Promise<unknown>;
  onDelete?: (sessionId: string) => void | Promise<unknown>;
  isLoading?: boolean;
  className?: string;
  empty?: ReactNode;
}

export function VelaSessionList({
  sessions,
  activeSessionId,
  onSelect,
  onCreate,
  onDelete,
  isLoading = false,
  className,
  empty = <div className="px-3 py-6 text-center text-sm text-muted-foreground">暂无会话</div>,
}: VelaSessionListProps) {
  return (
    <aside className={`flex min-h-0 flex-col gap-3 ${className ?? ""}`}>
      <div className="flex items-center justify-between gap-2 px-3">
        <h2 className="text-sm font-medium">会话</h2>
        {onCreate && (
          <Button type="button" variant="outline" size="icon" onClick={() => void onCreate()} aria-label="新建会话">
            <Plus className="size-4" />
          </Button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="px-3 py-6 text-center text-sm text-muted-foreground">加载中…</div>
        ) : sessions.length === 0 ? empty : (
          <div className="grid gap-1 px-2">
            {sessions.map((session) => {
              const active = session.id === activeSessionId;
              return (
                <div key={session.id} className="group flex items-center gap-1">
                  <Button
                    type="button"
                    variant={active ? "secondary" : "ghost"}
                    className="min-w-0 flex-1 justify-start truncate text-left"
                    onClick={() => onSelect(session.id)}
                  >
                    <span className="truncate">{session.title || "未命名会话"}</span>
                  </Button>
                  {onDelete && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
                      onClick={() => void onDelete(session.id)}
                      aria-label={`删除${session.title || "会话"}`}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
