// Strongly connected components (Tarjan, without recursion): node -> the
// number of its component. A node outside any cycle is a component alone.
export function components(
  nodes: string[],
  next: Map<string, string[]>,
): Map<string, number> {
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const result = new Map<string, number>();
  let counter = 0;
  let count = 0;
  for (const root of nodes) {
    if (index.has(root)) continue;
    const work: { node: string; i: number }[] = [{ node: root, i: 0 }];
    index.set(root, counter);
    low.set(root, counter++);
    stack.push(root);
    onStack.add(root);
    while (work.length > 0) {
      const frame = work[work.length - 1] as { node: string; i: number };
      const after = next.get(frame.node) ?? [];
      if (frame.i < after.length) {
        const n = after[frame.i++] as string;
        if (!index.has(n)) {
          index.set(n, counter);
          low.set(n, counter++);
          stack.push(n);
          onStack.add(n);
          work.push({ node: n, i: 0 });
        } else if (onStack.has(n)) {
          low.set(
            frame.node,
            Math.min(low.get(frame.node) ?? 0, index.get(n) ?? 0),
          );
        }
        continue;
      }
      work.pop();
      const parent = work[work.length - 1];
      if (parent !== undefined) {
        low.set(
          parent.node,
          Math.min(low.get(parent.node) ?? 0, low.get(frame.node) ?? 0),
        );
      }
      if (low.get(frame.node) === index.get(frame.node)) {
        for (let n = stack.pop(); n !== undefined; n = stack.pop()) {
          onStack.delete(n);
          result.set(n, count);
          if (n === frame.node) break;
        }
        count++;
      }
    }
  }
  return result;
}
