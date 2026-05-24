import { assert, describe, it } from "@effect/vitest";

import {
  buildAtelierElementSelector,
  truncateAtelierOuterHtml,
  type SelectorElementLike,
} from "./AtelierElementSelection.ts";

function element(input: {
  tagName: string;
  id?: string;
  testId?: string;
  children?: SelectorElementLike[];
}): SelectorElementLike {
  const children = input.children ?? [];
  const node: SelectorElementLike = {
    tagName: input.tagName,
    ...(input.id ? { id: input.id } : {}),
    parentElement: null,
    children,
    getAttribute: (name) => (name === "data-testid" ? (input.testId ?? null) : null),
  };
  for (const child of children) {
    (child as { parentElement: SelectorElementLike | null }).parentElement = node;
  }
  return node;
}

describe("AtelierElementSelection", () => {
  it("prefers a stable id", () => {
    const button = element({ tagName: "BUTTON", id: "save-button" });

    assert.equal(buildAtelierElementSelector(button), "#save-button");
  });

  it("uses data-testid before nth-of-type chains", () => {
    const button = element({ tagName: "BUTTON", testId: "cta" });
    const main = element({ tagName: "MAIN", children: [button] });
    element({ tagName: "BODY", children: [main] });

    assert.equal(
      buildAtelierElementSelector(button),
      'body:nth-of-type(1) > main:nth-of-type(1) > button[data-testid="cta"]',
    );
  });

  it("builds nth-of-type selectors for repeated siblings", () => {
    const firstButton = element({ tagName: "BUTTON" });
    const secondButton = element({ tagName: "BUTTON" });
    const main = element({ tagName: "MAIN", children: [firstButton, secondButton] });
    element({ tagName: "BODY", children: [main] });

    assert.equal(
      buildAtelierElementSelector(secondButton),
      "body:nth-of-type(1) > main:nth-of-type(1) > button:nth-of-type(2)",
    );
  });

  it("truncates outerHTML excerpts", () => {
    const excerpt = truncateAtelierOuterHtml(`<div>${"x".repeat(2_500)}</div>`);

    assert.equal(excerpt.length, 2_003);
    assert.equal(excerpt.endsWith("..."), true);
  });
});
