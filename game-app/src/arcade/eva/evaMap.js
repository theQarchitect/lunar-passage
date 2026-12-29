// Presentation-side copy of the authoritative EVA grid (protocol/game-v3-contract.md).
// Blood remains the only authority: this data drives drawing, minimap and BFS hints only.
export const GRID_W = 9;
export const GRID_H = 7;
export const LANDER = Object.freeze({ x: 1, y: 5 });
export const BLOCKED = Object.freeze([[2, 1], [3, 1], [4, 2], [4, 3], [5, 4], [6, 4], [7, 2]]);
export const OBJECTIVES = Object.freeze([
  Object.freeze({ id: "sample", bit: 1, x: 3, y: 3, action: "surface.eva.collect_sample", name: "SAMPLE RIDGE", verb: "COLLECT SAMPLE", angle: 1.15 }),
  Object.freeze({ id: "relay", bit: 2, x: 6, y: 2, action: "surface.eva.deploy_relay", name: "RELAY SHELF", verb: "DEPLOY RELAY", angle: 3.9 }),
  Object.freeze({ id: "volatiles", bit: 4, x: 7, y: 5, action: "surface.eva.collect_volatiles", name: "VOLATILE OUTCROP", verb: "COLLECT VOLATILES", angle: 5.25 }),
]);
export const LANDMARKS = Object.freeze({
  "1,5": { name: "LANDER", text: "The lander ticks as it cools. Your tether pays out behind you, thin and red." },
  "3,3": { name: "SAMPLE RIDGE", text: "Sample Ridge. Regolith crusts over older rock. The ridge throws a shadow three times your height." },
  "6,2": { name: "RELAY SHELF", text: "Relay Shelf. A flat bench above the dust. Earth hangs low enough to aim at by eye." },
  "7,5": { name: "VOLATILE OUTCROP", text: "Volatile Outcrop. Frost glints in the shadowed seams. Work quickly before the sun reaches it." },
  "4,5": { name: "RETURN CACHE", text: "Return Cache. Someone before you stacked these stones. The path home is marked." },
});
export const MOVES = Object.freeze({
  north: { dx: 0, dy: -1, action: "surface.eva.move_north" },
  east: { dx: 1, dy: 0, action: "surface.eva.move_east" },
  south: { dx: 0, dy: 1, action: "surface.eva.move_south" },
  west: { dx: -1, dy: 0, action: "surface.eva.move_west" },
});
export const MOVE_BY_DELTA = Object.freeze({ "0,-1": MOVES.north, "1,0": MOVES.east, "0,1": MOVES.south, "-1,0": MOVES.west });

const blockedSet = new Set(BLOCKED.map(([x, y]) => `${x},${y}`));
export const isBlocked = (x, y) => blockedSet.has(`${x},${y}`);
export const inMap = (x, y) => x >= 0 && y >= 0 && x < GRID_W && y < GRID_H;
export const isWalkable = (x, y) => inMap(x, y) && !isBlocked(x, y);

/** Shortest 4-neighbour path (array of cells, excluding start) or [] when unreachable. */
export function bfs(from, to) {
  if (from.x === to.x && from.y === to.y) return [];
  const key = (c) => c.y * GRID_W + c.x;
  const prev = new Map([[key(from), null]]);
  const queue = [from];
  const order = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (let head = 0; head < queue.length; head += 1) {
    const cell = queue[head];
    for (const [dx, dy] of order) {
      const next = { x: cell.x + dx, y: cell.y + dy };
      if (!isWalkable(next.x, next.y) || prev.has(key(next))) continue;
      prev.set(key(next), cell);
      if (next.x === to.x && next.y === to.y) {
        const path = [];
        let at = next;
        while (at && !(at.x === from.x && at.y === from.y)) { path.unshift(at); at = prev.get(key(at)); }
        return path;
      }
      queue.push(next);
    }
  }
  return [];
}

/** Cheapest visiting order for the given objectives, starting and ending at the lander. */
export function bestTour(start, targets) {
  if (!targets.length) return { order: [], length: 0 };
  const permute = (items) => (items.length <= 1 ? [items] : items.flatMap((item, i) => permute([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest])));
  let best = null;
  for (const order of permute(targets)) {
    let at = start;
    let length = 0;
    for (const target of [...order, LANDER]) { length += bfs(at, target).length; at = target; }
    if (!best || length < best.length) best = { order, length };
  }
  return best;
}
