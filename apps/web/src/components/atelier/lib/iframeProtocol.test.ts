import { describe, expect, it } from "vitest";

import { FrameId } from "./atelierIds";
import { parseAtelierFrameMessage, parseAtelierWebviewMessage } from "./iframeProtocol";

describe("atelier iframe protocol", () => {
  it("parses element clicks with outerHTML excerpts", () => {
    expect(
      parseAtelierFrameMessage({
        type: "atelier:element-click",
        frameId: "frame-1",
        selector: "button:nth-of-type(1)",
        rect: { x: 10, y: 20, w: 100, h: 32 },
        point: { x: 42, y: 30 },
        tagName: "button",
        text: "Save",
        outerHTML: '<button class="font-bold">Save</button>',
      }),
    ).toEqual({
      type: "atelier:element-click",
      frameId: FrameId.make("frame-1"),
      selector: "button:nth-of-type(1)",
      rect: { x: 10, y: 20, w: 100, h: 32 },
      point: { x: 42, y: 30 },
      tagName: "button",
      text: "Save",
      outerHTML: '<button class="font-bold">Save</button>',
    });
  });

  it("parses webview host element clicks without trusting a frameId", () => {
    expect(
      parseAtelierWebviewMessage("atelier:element-click", [
        {
          type: "atelier:element-click",
          frameId: "untrusted",
          selector: "#hero",
          rect: { x: 1, y: 2, w: 3, h: 4 },
          tagName: "section",
          outerHTML: "<section id='hero'></section>",
        },
      ]),
    ).toEqual({
      type: "atelier:element-click",
      selector: "#hero",
      rect: { x: 1, y: 2, w: 3, h: 4 },
      tagName: "section",
      outerHTML: "<section id='hero'></section>",
    });
  });
});
