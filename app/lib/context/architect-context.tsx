"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useArchitectLogic } from "./use-architect-logic";

const ArchitectContext = createContext<ReturnType<typeof useArchitectLogic> | null>(null);

export function ArchitectProvider({ children }: { children: ReactNode }) {
  const value = useArchitectLogic();
  return <ArchitectContext.Provider value={value}>{children}</ArchitectContext.Provider>;
}

export function useArchitect() {
  const context = useContext(ArchitectContext);
  if (!context) throw new Error("useArchitect must be used within an ArchitectProvider");
  return context;
}
