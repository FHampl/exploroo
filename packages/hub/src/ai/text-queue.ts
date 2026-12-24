/** Hands text from a callback to a loop, in order. */
export interface TextQueue {
  push(text: string): void;
  end(): void;
  read(): AsyncIterable<string>;
}

export function textQueue(): TextQueue {
  const waiting: string[] = [];
  let ended = false;
  let wake: (() => void) | undefined;
  return {
    push(text) {
      if (text) waiting.push(text);
      wake?.();
    },
    end() {
      ended = true;
      wake?.();
    },
    async *read() {
      while (true) {
        const text = waiting.shift();
        if (text !== undefined) yield text;
        else if (ended) return;
        else
          await new Promise<void>((resolve) => {
            wake = resolve;
          });
      }
    },
  };
}
