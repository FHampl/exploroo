/** A part that others name before it is built. Asking for it too early is a mistake in the wiring. */
export interface Late<T> {
  get(): T;
  set(value: T): void;
}

export function late<T>(name: string): Late<T> {
  let held: { value: T } | undefined;
  return {
    get() {
      if (!held) throw new Error(`${name} is used before it is built.`);
      return held.value;
    },
    set(value) {
      held = { value };
    },
  };
}
