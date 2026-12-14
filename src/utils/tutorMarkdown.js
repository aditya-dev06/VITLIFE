/**
 * Markdown & KaTeX Normalizer for Ask Me PYQ AI Tutor
 *
 * Repairs common LLM formatting glitches before ReactMarkdown + remark-gfm + rehype-katex render:
 *  1. Collapsed / single-line inline pipe tables (e.g. "- **Result Table:** | A | B | | :--- | :--- | | 1 | 2 |")
 *  2. Indented / bullet-nested tables missing blank lines around them
 *  3. Prefix labels on the same line as a multi-line table header
 *  4. Non-standard DBMS / CS LaTeX macros unsupported by KaTeX (\leftouter, \rightouter, \fullouter, etc.)
 *  5. \[...\] / \(...\) math delimiters and tight $$...$$ blocks
 */

export const KATEX_CUSTOM_MACROS = {
  '\\leftouter': '\\mathrel{\\text{⟕}}',
  '\\rightouter': '\\mathrel{\\text{⟖}}',
  '\\fullouter': '\\mathrel{\\text{⟗}}',
  '\\leftouterjoin': '\\mathrel{\\text{⟕}}',
  '\\rightouterjoin': '\\mathrel{\\text{⟖}}',
  '\\fullouterjoin': '\\mathrel{\\text{⟗}}',
  '\\LeftOuterJoin': '\\mathrel{\\text{⟕}}',
  '\\RightOuterJoin': '\\mathrel{\\text{⟖}}',
  '\\FullOuterJoin': '\\mathrel{\\text{⟗}}',
  '\\ljoin': '\\mathrel{\\text{⟕}}',
  '\\rjoin': '\\mathrel{\\text{⟖}}',
  '\\fjoin': '\\mathrel{\\text{⟗}}',
  '\\ojoin': '\\bowtie',
  '\\naturaljoin': '\\bowtie',
  '\\xor': '\\oplus',
};

const SEPARATOR_ROW_INLINE_RE = /\|\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|/;
const STANDALONE_SEPARATOR_RE = /^\s*(?:[-*+]\s+)?\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/;

function isStandaloneSeparatorLine(line) {
  if (!line || !line.includes('|')) return false;
  return STANDALONE_SEPARATOR_RE.test(line);
}

function normalizeSeparatorRow(sepStr) {
  const cells = sepStr
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map(c => c.trim())
    .filter(Boolean)
    .map(c => {
      const leftColon = c.startsWith(':');
      const rightColon = c.endsWith(':');
      return `${leftColon ? ':' : ''}---${rightColon ? ':' : ''}`;
    });
  return {
    colCount: cells.length,
    row: `| ${cells.join(' | ')} |`,
  };
}

function parseCellsFromRowSegment(segment) {
  let trimmed = segment.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map(c => c.trim());
}

/**
 * Splits an inline collapsed pipe body (after the separator row) into clean GFM rows
 * using the known column count N from the separator row.
 */
function splitCollapsedRows(pipeStream, colCount) {
  const cleaned = pipeStream.trim();
  if (!cleaned || colCount < 1) return [];

  // Primary split: explicit row boundary "| |" or "||" between closing pipe of row k and opening pipe of row k+1.
  // We split only when we have accumulated at least colCount cells or on explicit "| |" row breaks.
  const rawChunks = cleaned
    .replace(/^\|\s*/, '')
    .replace(/\s*\|$/, '')
    .split(/\|\s+\|/);

  const rows = [];
  for (const chunk of rawChunks) {
    const cells = chunk.split('|').map(c => c.trim());
    // If cells fit a single row (or fewer, pad gracefully), emit one row
    if (cells.length <= colCount) {
      while (cells.length < colCount) cells.push('');
      rows.push(`| ${cells.join(' | ')} |`);
    } else {
      // Handle adjacent rows glued by "||" (which leaves empty strings between rows) or single "|"
      const compact = [];
      let i = 0;
      while (i < cells.length) {
        // Skip empty boundary token caused by "||" right at row boundary
        if (compact.length === 0 && cells[i] === '' && i > 0) {
          i++;
          continue;
        }
        compact.push(cells[i]);
        i++;
        if (compact.length === colCount) {
          rows.push(`| ${compact.join(' | ')} |`);
          compact.length = 0;
        }
      }
      if (compact.length > 0 && compact.some(c => c !== '')) {
        while (compact.length < colCount) compact.push('');
        rows.push(`| ${compact.join(' | ')} |`);
      }
    }
  }
  return rows;
}

/**
 * Repairs inline single-line collapsed tables, bullet-nested tables, and missing blank lines.
 */
export function repairMarkdownTables(prose) {
  if (!prose || !prose.includes('|')) return prose;

  const lines = prose.split('\n');
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Case 1: Inline collapsed table where header + separator (+ body) appear on the SAME line
    const sepMatch = line.match(SEPARATOR_ROW_INLINE_RE);
    if (sepMatch && !isStandaloneSeparatorLine(line)) {
      const sepStart = sepMatch.index;
      const sepText = sepMatch[0];
      const beforeSep = line.slice(0, sepStart);
      let afterSep = line.slice(sepStart + sepText.length);

      // Merge immediate hard-wrapped pipe continuation lines (if a collapsed table wrapped onto next line)
      while (i + 1 < lines.length) {
        const nextLine = lines[i + 1];
        const nextTrim = nextLine.trim();
        if (
          nextTrim &&
          nextTrim.includes('|') &&
          !/^(?:#|>|[-*+]\s|\d+\.\s|```|\$\$)/.test(nextTrim) &&
          !SEPARATOR_ROW_INLINE_RE.test(nextTrim)
        ) {
          afterSep += ' ' + nextTrim;
          i++;
        } else {
          break;
        }
      }

      const firstPipeIdx = beforeSep.indexOf('|');
      if (firstPipeIdx !== -1) {
        const prefix = beforeSep.slice(0, firstPipeIdx).trimEnd();
        const headerPart = beforeSep.slice(firstPipeIdx).trim();
        const { colCount, row: normSepRow } = normalizeSeparatorRow(sepText);

        if (colCount >= 2) {
          const headerCells = parseCellsFromRowSegment(headerPart);
          while (headerCells.length < colCount) headerCells.push('');
          const headerRow = `| ${headerCells.slice(0, colCount).join(' | ')} |`;
          const bodyRows = splitCollapsedRows(afterSep, colCount);

          if (prefix.trim()) {
            out.push(prefix);
            out.push('');
          } else if (out.length > 0 && out[out.length - 1].trim() !== '') {
            out.push('');
          }
          out.push(headerRow);
          out.push(normSepRow);
          for (const br of bodyRows) out.push(br);
          out.push('');
          i++;
          continue;
        }
      }
    }

    // Case 2: Standard multi-line table (possibly indented inside a bullet, or prefixed on line 1, or lacking blank lines)
    if (i + 1 < lines.length && line.includes('|') && isStandaloneSeparatorLine(lines[i + 1])) {
      const sepLine = lines[i + 1];
      const { colCount, row: normSepRow } = normalizeSeparatorRow(
        sepLine.trim().replace(/^[-*+]\s+/, '')
      );

      // Check if header line has a non-table prefix before the first "|" (e.g. "- **Result Table:** | Col1 | Col2 |")
      const strippedLine = line.replace(/^\s*(?:[-*+]\s+)?/, '');
      const firstPipe = strippedLine.indexOf('|');
      let prefix = '';
      let headerRaw = strippedLine;

      // Only treat text before first "|" as a label prefix if it looks like prose/label (contains colon or markdown bold before "|")
      if (firstPipe > 0) {
        const beforeFirstPipe = strippedLine.slice(0, firstPipe).trim();
        if (/[:*]$/.test(beforeFirstPipe) || /\*\*[^*]+\*\*/.test(beforeFirstPipe)) {
          prefix = line.slice(0, line.indexOf('|')).trimEnd();
          headerRaw = strippedLine.slice(firstPipe).trim();
        }
      }

      const headerCells = parseCellsFromRowSegment(headerRaw);
      while (headerCells.length < colCount) headerCells.push('');
      const headerRow = `| ${headerCells.slice(0, colCount).join(' | ')} |`;

      if (prefix.trim()) {
        out.push(prefix);
        out.push('');
      } else if (out.length > 0 && out[out.length - 1].trim() !== '') {
        out.push('');
      }

      out.push(headerRow);
      out.push(normSepRow);
      i += 2;

      // Collect all contiguous body rows, dedenting them to column 0
      while (i < lines.length) {
        const rowLine = lines[i];
        const rowTrim = rowLine.trim();
        if (!rowTrim || !rowTrim.includes('|')) break;
        if (/^(?:#|>|```|\$\$)/.test(rowTrim)) break;
        const cleanRow = rowTrim.replace(/^[-*+]\s+/, '');
        const cells = parseCellsFromRowSegment(cleanRow);
        if (cells.length === 0) break;
        while (cells.length < colCount) cells.push('');
        out.push(`| ${cells.slice(0, colCount).join(' | ')} |`);
        i++;
      }

      out.push('');
      continue;
    }

    out.push(line);
    i++;
  }

  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

/**
 * Replaces non-standard LaTeX macros (especially DBMS relational algebra outer joins)
 * with KaTeX-safe expressions so zero red error spans appear.
 */
export function normalizeLatexMacros(text) {
  if (!text) return '';
  return text
    .replace(/\\leftouter\s*\\bowtie\s*\\rightouter/gi, '\\mathrel{\\text{⟗}}')
    .replace(/\\leftouter\s*\\bowtie/gi, '\\mathrel{\\text{⟕}}')
    .replace(/\\bowtie\s*\\leftouter/gi, '\\mathrel{\\text{⟕}}')
    .replace(/\\bowtie\s*\\rightouter/gi, '\\mathrel{\\text{⟖}}')
    .replace(/\\rightouter\s*\\bowtie/gi, '\\mathrel{\\text{⟖}}')
    .replace(/\\(?:fullouterjoin|fullouter|fjoin)\b/gi, '\\mathrel{\\text{⟗}}')
    .replace(/\\(?:leftouterjoin|leftouter|ljoin)\b/gi, '\\mathrel{\\text{⟕}}')
    .replace(/\\(?:rightouterjoin|rightouter|rjoin)\b/gi, '\\mathrel{\\text{⟖}}')
    .replace(/\\(?:naturaljoin|ojoin)\b/gi, '\\bowtie');
}

/**
 * Full Ask Me PYQ Markdown + KaTeX normalizer.
 * Preserves fenced code blocks and inline code spans untouched while repairing
 * tables even when cells contain inline code (e.g. `NULL`, `Dept_ID`).
 */
export function normalizeTutorMarkdown(rawText) {
  if (!rawText || typeof rawText !== 'string') return '';
  const fencedSegments = rawText.split(/(```[\s\S]*?```)/g);
  return fencedSegments
    .map((fencedSeg, idx) => {
      if (idx % 2 === 1) return fencedSeg;

      // 1. Repair inline / bullet-nested / collapsed tables across the whole prose block
      //    so inline code spans inside cells (`NULL`, `D10`) remain intact within their cells.
      let repaired = repairMarkdownTables(fencedSeg.replace(/<br\s*\/?>/gi, ' '));

      // 2. Normalize math delimiters and KaTeX macros outside inline backtick spans
      const inlineParts = repaired.split(/(`[^`\n]+`)/g);
      repaired = inlineParts
        .map((part, pIdx) => {
          if (pIdx % 2 === 1) return part;
          let s = normalizeLatexMacros(part);
          s = s.replace(/\\\[([\s\S]*?)\\\]/g, (_, inner) => `\n\n$$\n${inner.trim()}\n$$\n\n`);
          s = s.replace(/\\\((.*?)\\\)/g, (_, inner) => `$${inner.trim()}$`);
          s = s.replace(/\$\$([\s\S]*?)\$\$/g, (_, inner) => `\n\n$$\n${inner.trim()}\n$$\n\n`);
          return s;
        })
        .join('');

      return repaired.replace(/\n{3,}/g, '\n\n');
    })
    .join('');
}
