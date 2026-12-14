import type { SearchTree } from "./types.js";

export function serializeConditions(tree: SearchTree): string {
  const raws: string[] = [];
  for (const node of tree.children) {
    if (node.kind === "condition") raws.push(node.raw);
    else if (node.kind === "not" && node.child.kind === "condition") {
      raws.push(node.child.raw);
    }
  }
  return raws.join(" ");
}

export function textOf(tree: SearchTree): string {
  return tree.children
    .flatMap((node) => (node.kind === "text" ? [node.value] : []))
    .join(" ");
}

export function quoteText(text: string): string {
  return `"${text.replace(/"/g, '\\"')}"`;
}

export function hasPositiveFlag(
  tree: SearchTree,
  field: "is" | "has",
  flag: string,
): boolean {
  return tree.children.some(
    (node) =>
      node.kind === "condition" &&
      node.field === field &&
      node.value.type === "flag" &&
      node.value.flag === flag,
  );
}
