"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import type { ReactNode } from "react";

export interface VelaQueryProviderProps {
  children: ReactNode;
  queryClient?: QueryClient;
}

/**
 * 可选的 QueryClientProvider。已有 TanStack Query Provider 的项目无需重复包裹。
 */
export function VelaQueryProvider({ children, queryClient }: VelaQueryProviderProps) {
  const [internalClient] = useState(() => new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  }));
  return (
    <QueryClientProvider client={queryClient ?? internalClient}>
      {children}
    </QueryClientProvider>
  );
}
