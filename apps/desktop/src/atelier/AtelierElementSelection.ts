export interface SelectorElementLike {
  readonly id?: string;
  readonly tagName: string;
  readonly parentElement: SelectorElementLike | null;
  readonly children: ArrayLike<SelectorElementLike>;
  getAttribute(name: string): string | null;
}

const MAX_SELECTOR_DEPTH = 5;
const MAX_OUTER_HTML_LENGTH = 2_000;

function cssEscape(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(value);
  }
  return value.replace(/[^a-zA-Z0-9_-]/g, (char) => `\\${char}`);
}

function tagNameFor(element: SelectorElementLike): string {
  return element.tagName.toLocaleLowerCase();
}

function nthOfType(element: SelectorElementLike): number {
  const parent = element.parentElement;
  if (!parent) return 1;
  const tagName = tagNameFor(element);
  let index = 0;
  for (let i = 0; i < parent.children.length; i += 1) {
    const child = parent.children[i];
    if (!child || tagNameFor(child) !== tagName) continue;
    index += 1;
    if (child === element) return index;
  }
  return Math.max(index, 1);
}

function selectorSegment(element: SelectorElementLike): string {
  const tagName = tagNameFor(element);
  const testId = element.getAttribute("data-testid");
  if (testId) {
    return `${tagName}[data-testid="${cssEscape(testId)}"]`;
  }
  return `${tagName}:nth-of-type(${nthOfType(element)})`;
}

export function buildAtelierElementSelector(element: SelectorElementLike): string {
  if (element.id) {
    return `#${cssEscape(element.id)}`;
  }

  const segments: string[] = [];
  let current: SelectorElementLike | null = element;
  for (let depth = 0; current && depth < MAX_SELECTOR_DEPTH; depth += 1) {
    if (current.id) {
      segments.unshift(`#${cssEscape(current.id)}`);
      break;
    }
    segments.unshift(selectorSegment(current));
    current = current.parentElement;
  }
  return segments.join(" > ");
}

export function truncateAtelierOuterHtml(outerHTML: string | undefined): string {
  if (!outerHTML) return "";
  const normalized = outerHTML.replace(/\s+/g, " ").trim();
  if (normalized.length <= MAX_OUTER_HTML_LENGTH) return normalized;
  return `${normalized.slice(0, MAX_OUTER_HTML_LENGTH)}...`;
}
