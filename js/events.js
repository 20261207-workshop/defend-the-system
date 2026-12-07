export function on(game, type, fn) {
  (game.listeners[type] ||= []).push(fn);
}

export function emit(game, type, data = {}) {
  for (const fn of game.listeners[type] || []) fn(data, game);
  for (const fn of game.listeners['*'] || []) fn({ type, ...data }, game);
}
