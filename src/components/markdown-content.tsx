import type { ReactNode } from "react";

function renderInline(source: string): ReactNode[] {
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|\*[^*\n]+\*|_[^_\n]+_|~~[^~]+~~|!?\[[^\]]+\]\([^)]+\))/g;
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(source)) !== null) {
    if (match.index > cursor) nodes.push(source.slice(cursor, match.index));
    const token = match[0];
    const key = `inline-${match.index}`;

    if (token.startsWith("`")) {
      nodes.push(<code className="md-inline-code" key={key}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith("**") || token.startsWith("__")) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("~~")) {
      nodes.push(<del key={key}>{token.slice(2, -2)}</del>);
    } else if (token.startsWith("*") || token.startsWith("_")) {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else {
      const image = token.startsWith("!");
      const content = token.slice(image ? 2 : 1, token.lastIndexOf("]"));
      const rawUrl = token.slice(token.lastIndexOf("(") + 1, -1);
      let safeUrl = "";
      try {
        const parsed = new URL(rawUrl);
        if (["http:", "https:", "mailto:"].includes(parsed.protocol)) safeUrl = parsed.toString();
      } catch {
        safeUrl = "";
      }
      nodes.push(safeUrl && !image
        ? <a href={safeUrl} key={key} target="_blank" rel="noreferrer">{content}</a>
        : image && safeUrl
          ? <a href={safeUrl} key={key} target="_blank" rel="noreferrer">{content}</a>
          : content);
    }
    cursor = match.index + token.length;
  }

  if (cursor < source.length) nodes.push(source.slice(cursor));
  return nodes;
}

function splitTableRow(line: string): string[] {
  const source = line.trim().replace(/^\\|/, "").replace(/\\|$/, "");
  const cells: string[] = [];
  let current = "";
  let inCode = false;

  for (let index = 0; index < source.length; index++) {
    const character = source[index];
    if (character === "`") inCode = !inCode;
    if (character === "|" && !inCode) {
      cells.push(current.trim());
      current = "";
    } else {
      current += character;
    }
  }

  cells.push(current.trim());
  return cells;
}

function isTableDivider(line: string): boolean {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}

export function MarkdownContent({ content }: { content: string }) {
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) { index++; continue; }

    if (line.startsWith("```") || line.startsWith("~~~")) {
      const marker = line.slice(0, 3);
      const language = line.slice(3).trim();
      const codeLines: string[] = [];
      index++;
      while (index < lines.length && !lines[index].startsWith(marker)) {
        codeLines.push(lines[index]);
        index++;
      }
      if (index < lines.length) index++;
      blocks.push(
        <pre className="md-code-block" key={`block-${blocks.length}`}>
          {language && <span className="md-code-language">{language}</span>}
          <code>{codeLines.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
      blocks.push(<hr key={`block-${blocks.length}`} />);
      index++;
      continue;
    }

    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const text = renderInline(heading[2]);
      const key = `block-${blocks.length}`;
      const sizes = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;
      const Tag = sizes[level - 1];
      blocks.push(<Tag className="md-heading" key={key}>{text}</Tag>);
      index++;
      continue;
    }

    if (index + 1 < lines.length && line.includes("|") && isTableDivider(lines[index + 1])) {
      const headers = splitTableRow(line);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) {
        rows.push(splitTableRow(lines[index]));
        index++;
      }
      blocks.push(
        <div className="md-table-wrap" key={`block-${blocks.length}`}>
          <table className="md-table">
            <thead><tr>{headers.map((cell, cellIndex) => <th key={cellIndex}>{renderInline(cell)}</th>)}</tr></thead>
            <tbody>{rows.map((row, rowIndex) => <tr key={rowIndex}>{headers.map((_, cellIndex) => <td key={cellIndex}>{renderInline(row[cellIndex] ?? "")}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (/^\s*>/.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) {
        quote.push(lines[index].replace(/^\s*>\s?/, ""));
        index++;
      }
      blocks.push(<blockquote className="md-blockquote" key={`block-${blocks.length}`}>{quote.map((item, itemIndex) => <p key={itemIndex}>{renderInline(item)}</p>)}</blockquote>);
      continue;
    }

    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^\s*[-*+]\s+/.test(lines[index])) {
        items.push(lines[index].replace(/^\s*[-*+]\s+/, ""));
        index++;
      }
      blocks.push(<ul className="md-list" key={`block-${blocks.length}`}>{items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item)}</li>)}</ul>);
      continue;
    }

    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^\s*\d+[.)]\s+/.test(lines[index])) {
        items.push(lines[index].replace(/^\s*\d+[.)]\s+/, ""));
        index++;
      }
      blocks.push(<ol className="md-list" key={`block-${blocks.length}`}>{items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item)}</li>)}</ol>);
      continue;
    }

    const paragraph: string[] = [];
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^(#{1,6}\s+|```|~~~|\s*>|\s*[-*+]\s+|\s*\d+[.)]\s+)/.test(lines[index]) &&
      !(index + 1 < lines.length && lines[index].includes("|") && isTableDivider(lines[index + 1]))
    ) {
      paragraph.push(lines[index]);
      index++;
    }
    blocks.push(<p className="md-paragraph" key={`block-${blocks.length}`}>{renderInline(paragraph.join("\n"))}</p>);
  }

  return <div className="markdown-content">{blocks}</div>;
}
