import { createContext, useContext } from "react";

export const ServerConnectionContext = createContext<{
  url: string;
  changeServer: () => void;
} | null>(null);

export function useServerConnection() {
  return useContext(ServerConnectionContext);
}
