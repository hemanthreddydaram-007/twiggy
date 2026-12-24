"use client";

import { Fragment, type ReactNode } from "react";

const INLINE_TOKEN_RE =
  /(\*\*[^*\s](?:[^*]*[^*\s])?\*\*|`[^`]+`|\*[^*\s](?:[^*]*[^*\s])?\*)/g;

function renderInline(text: string, variant: "user" | "assistant"): ReactNode[] {
  const parts = text.split(INLINE_TOKEN_RE);
  return parts.map((segment, index) => {
    if (segment.startsWith("**") && segment.endsWith("**") && segment.length > 4) {
      return (
        <strong key={index} className="font-semibold">
          {segment.slice(2, -2)}
        </strong>
      );
    }
    if (segment.startsWith("`") && segment.endsWith("`") && segment.length > 2) {
      return (
        <code
          key={index}
          className={
            variant === "user"
              ? "rounded-md bg-white/15 px-1.5 py-0.5 font-mono text-[12px] text-[#FAF7F2]"
              : "rounded-md border border-[#EAE3D9] bg-[#F4EFE7] px-1.5 py-0.5 font-mono text-[12px] text-[#1C1917]"
          }
        >
          {segment.slice(1, -1)}
        </code>
      );
    }
    if (segment.startsWith("*") && segment.endsWith("*") && segment.length > 2) {
      return (
        <em key={index} className="italic">
          {segment.slice(1, -1)}
        </em>
      );
    }
    return <Fragment key={index}>{segment}</Fragment>;
  });
}

type Block =
  | { type: "h"; level: 1 | 2 | 3; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; start: number; items: Array<{ num: number; text: string }> }
  | { type: "p"; lines: string[] };

function parseBlocks(text: string): Block[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      blocks.push({ type: "p", lines: [] });
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: "h",
        level: headingMatch[1].length as 1 | 2 | 3,
        text: headingMatch[2],
      });
      continue;
    }

    const bulletMatch = trimmed.match(/^[-*]\s+(.+)$/);
    if (bulletMatch) {
      const last = blocks[blocks.length - 1];
      if (last && last.type === "ul") {
        last.items.push(bulletMatch[1]);
      } else {
        blocks.push({ type: "ul", items: [bulletMatch[1]] });
      }
      continue;
    }

    const numMatch = trimmed.match(/^(\d+)\.\s+(.+)$/);
    if (numMatch) {
      const num = Number(numMatch[1]);
      const content = numMatch[2];
      const last = blocks[blocks.length - 1];
      if (last && last.type === "ol") {
        last.items.push({ num, text: content });
      } else {
        blocks.push({ type: "ol", start: num, items: [{ num, text: content }] });
      }
      continue;
    }

    const last = blocks[blocks.length - 1];
    if (last && last.type === "p" && last.lines.length > 0) {
      last.lines.push(trimmed);
    } else {
      blocks.push({ type: "p", lines: [trimmed] });
    }
  }

  return blocks.filter((b) => (b.type === "p" ? b.lines.length > 0 : true));
}

export function MessageText({
  text,
  variant,
}: {
  text: string;
  variant: "user" | "assistant";
}) {
  const blocks = parseBlocks(text);

  return (
    <div className="space-y-2 leading-relaxed">
      {blocks.map((block, idx) => {
        if (block.type === "h") {
          const tone = variant === "user" ? "text-[#FAF7F2]" : "text-[#1C1917]";
          if (block.level === 1) {
            return (
              <h3 key={idx} className={`pt-1 text-base font-bold leading-snug ${tone}`}>
                {renderInline(block.text, variant)}
              </h3>
            );
          }
          if (block.level === 2) {
            return (
              <h4 key={idx} className={`pt-0.5 text-[15px] font-semibold leading-snug ${tone}`}>
                {renderInline(block.text, variant)}
              </h4>
            );
          }
          return (
            <h5 key={idx} className={`pt-0.5 text-sm font-semibold leading-snug ${tone}`}>
              {renderInline(block.text, variant)}
            </h5>
          );
        }
        if (block.type === "ul") {
          return (
            <ul key={idx} className="list-disc space-y-1 pl-5">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>{renderInline(item, variant)}</li>
              ))}
            </ul>
          );
        }
        if (block.type === "ol") {
          return (
            <ol
              key={idx}
              start={block.start}
              className="list-decimal space-y-1 pl-5"
            >
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} value={item.num}>
                  {renderInline(item.text, variant)}
                </li>
              ))}
            </ol>
          );
        }
        return (
          <p key={idx}>
            {block.lines.map((line, lineIdx) => (
              <Fragment key={lineIdx}>
                {lineIdx > 0 ? <br /> : null}
                {renderInline(line, variant)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
