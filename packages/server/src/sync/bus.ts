/** Passes each published value to everyone who is listening at that moment. */
export class Bus<T> {
  readonly #listeners = new Set<(value: T) => void>();

  /** Starts listening. Call the returned function to stop. */
  subscribe(listener: (value: T) => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  publish(value: T): void {
    for (const listener of [...this.#listeners]) {
      try {
        listener(value);
      } catch {
        // One listener that fails must not keep the value from the others.
      }
    }
  }

  get size(): number {
    return this.#listeners.size;
  }
}
