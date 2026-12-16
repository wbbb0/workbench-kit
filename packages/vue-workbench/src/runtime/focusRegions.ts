const portalAnchors = new WeakMap<Element, () => HTMLElement>();

export function registerFocusPortal(portal: HTMLElement, anchor: () => HTMLElement) {
  portalAnchors.set(portal, anchor);
  return () => portalAnchors.delete(portal);
}

export function containsFocusRegion(region: HTMLElement, target: Element | null) {
  const seen = new Set<Element>();
  let current = target;
  while (current && !seen.has(current)) {
    if (current === region) return true;
    seen.add(current);
    current = portalAnchors.get(current)?.() ?? current.parentElement;
  }
  return false;
}
