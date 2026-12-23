/** The shot index's worker (world/shotRaycast.ts): one mesh's numbers in, its tree of boxes out (world/shotTree.ts). */
import { wholeShotTree, type ShotMesh } from './shotTree';

const post = (message: unknown, transfer: Transferable[]) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(message, transfer);

self.onmessage = (e: MessageEvent<ShotMesh>) => {
  const tree = wholeShotTree(e.data);
  post(tree, [tree.order.buffer, tree.triangles.buffer, tree.boxes.buffer, tree.links.buffer]);
};
