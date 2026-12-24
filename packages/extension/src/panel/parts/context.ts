/** Hands the store to every view without passing it through each one. */
import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { Store } from "../store.js";

export const StoreContext = createContext<Store | undefined>(undefined);

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("A panel view was drawn outside the panel.");
  return store;
}
