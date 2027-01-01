type Listener = () => void;

// There's one server process, so devices listening for changes can be kept in memory.
const listeners = new Set<Listener>();

/** Tells open devices that there's something new to fetch. */
export function announceChange() {
  for (const listener of listeners) listener();
}

export function onChange(listener: Listener) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
