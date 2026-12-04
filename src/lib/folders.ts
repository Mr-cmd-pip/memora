/** Folder tree helpers (client-safe). Folders are loaded flat and assembled here. */

export const MAX_FOLDER_DEPTH = 5;
export const MAX_FOLDERS = 200;

export type FlatFolder = { id: string; name: string; parentId: string | null };
export type FolderNode = FlatFolder & { depth: number; children: FolderNode[]; path: string[] };

/** Build the tree, sorted by name. Orphans (parent missing) become top-level. */
export function buildTree(folders: FlatFolder[]): FolderNode[] {
  const nodes = new Map(folders.map((f) => [f.id, { ...f, depth: 0, children: [] as FolderNode[], path: [] as string[] }]));
  const roots: FolderNode[] = [];
  for (const n of nodes.values()) {
    const parent = n.parentId ? nodes.get(n.parentId) : undefined;
    if (parent && !isAncestor(folders, n.id, parent.id)) parent.children.push(n);
    else roots.push(n);
  }
  const walk = (list: FolderNode[], depth: number, path: string[]) => {
    list.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));
    for (const n of list) {
      n.depth = depth;
      n.path = [...path, n.name];
      walk(n.children, depth + 1, n.path);
    }
  };
  walk(roots, 0, []);
  return roots;
}

/** Depth-first list of the tree, for selects. */
export function flatten(tree: FolderNode[]): FolderNode[] {
  return tree.flatMap((n) => [n, ...flatten(n.children)]);
}

/** True if `ancestorId` is `id` itself or any folder above `id`. */
export function isAncestor(folders: FlatFolder[], ancestorId: string, id: string) {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const seen = new Set<string>();
  for (let cur: string | null = id; cur && !seen.has(cur); cur = byId.get(cur)?.parentId ?? null) {
    if (cur === ancestorId) return true;
    seen.add(cur);
  }
  return false;
}

/** How deep a folder sits (top level = 1). */
export function depthOf(folders: FlatFolder[], id: string | null) {
  const byId = new Map(folders.map((f) => [f.id, f]));
  let depth = 0;
  const seen = new Set<string>();
  for (let cur = id; cur && !seen.has(cur); cur = byId.get(cur)?.parentId ?? null) {
    seen.add(cur);
    depth++;
  }
  return depth;
}

/** Height of the subtree under (and including) a folder. */
export function subtreeHeight(folders: FlatFolder[], id: string): number {
  const kids = folders.filter((f) => f.parentId === id);
  return 1 + (kids.length ? Math.max(...kids.map((k) => subtreeHeight(folders, k.id))) : 0);
}

/** All folder ids in a subtree, including the root. */
export function subtreeIds(folders: FlatFolder[], id: string): string[] {
  return [id, ...folders.filter((f) => f.parentId === id).flatMap((k) => subtreeIds(folders, k.id))];
}
