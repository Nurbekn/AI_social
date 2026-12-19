import { navigationItems, type NavigationItem } from "../layouts/navigation";

function normalize(value: string): string {
  return value.toLowerCase().replace(/['’‘ʻʼ`]/g, "").trim();
}

export function searchNavigation(query: string): NavigationItem[] {
  const normalizedQuery = normalize(query);
  if (!normalizedQuery) return navigationItems;

  const words = normalizedQuery.split(/\s+/);
  return navigationItems.filter((item) => {
    const searchableText = normalize([item.label, item.description, ...item.keywords].join(" "));
    return words.every((word) => searchableText.includes(word));
  });
}
