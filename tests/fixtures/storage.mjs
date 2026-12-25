// Stand-ins for the browser's saved storage.

export function fakeStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, String(value)),
    values,
  };
}

export const blockedStorage = () => {
  throw new Error('SecurityError: storage is blocked');
};

export function fullStorage() {
  return {
    getItem: () => null,
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  };
}
