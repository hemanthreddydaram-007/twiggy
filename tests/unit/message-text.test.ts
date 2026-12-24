import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MessageText } from "@/components/MessageText";

// Vitest's Node transform emits classic React.createElement calls for TSX under jsx: "preserve".
(globalThis as typeof globalThis & { React?: typeof React }).React = React;

describe("MessageText inline formatting", () => {
  it("renders bold, italic, and inline code without leaking delimiters", () => {
    const html = renderToStaticMarkup(
      MessageText({
        text: "**Kadai Paneer** *(Within your default budget of ₹500)* `ORD-123`",
        variant: "assistant",
      }),
    );

    expect(html).toContain("<strong");
    expect(html).toContain(">Kadai Paneer</strong>");
    expect(html).toContain("<em");
    expect(html).toContain(">(Within your default budget of ₹500)</em>");
    expect(html).toContain("<code");
    expect(html).toContain(">ORD-123</code>");
  });

  it("keeps unpaired or math asterisks as plain text", () => {
    const html = renderToStaticMarkup(
      MessageText({
        text: "Total is 2 * 3 * 4 and *stray stays plain",
        variant: "assistant",
      }),
    );

    expect(html).not.toContain("<em");
    expect(html).not.toContain("<strong");
    expect(html).toContain("2 * 3 * 4 and *stray stays plain");
  });

  it("renders markdown headings cleanly without literal hashes", () => {
    const html = renderToStaticMarkup(
      MessageText({
        text: "# Summary\n## Items\n### Order Preview\n#hashtag stays plain",
        variant: "assistant",
      }),
    );

    expect(html).toContain("<h3");
    expect(html).toContain(">Summary</h3>");
    expect(html).toContain("<h4");
    expect(html).toContain(">Items</h4>");
    expect(html).toContain("<h5");
    expect(html).toContain(">Order Preview</h5>");
    expect(html).toContain("#hashtag stays plain");
  });
});
