import type { PolicyBlock, PolicyText } from '@utils/content/publicDocs';

/** 문장 — 굵은 글씨·코드만 있고 HTML 문자열은 받지 않는다 (#417) */
export function PolicyTextView({ text }: { text: PolicyText }) {
  if (typeof text === 'string') return text;
  return text.map((part, index) => {
    if (typeof part === 'string') return part;
    if ('strong' in part) {
      return (
        <strong key={index} className="font-bold">
          {part.strong}
        </strong>
      );
    }
    return (
      <code key={index} className="rounded bg-tp-panel px-1 py-px text-[13px] text-tp-text">
        {part.code}
      </code>
    );
  });
}

/** 본문 한 덩어리 (문단·목록·표). labelledBy = 표의 이름이 되는 항목 제목 id */
export function PolicyBlockView({ block, labelledBy }: { block: PolicyBlock; labelledBy: string }) {
  switch (block.type) {
    case 'paragraph':
      return (
        <p>
          <PolicyTextView text={block.text} />
        </p>
      );
    case 'list':
      return (
        <ul className="flex list-disc flex-col gap-1 pl-5">
          {block.items.map((item, index) => (
            <li key={index}>
              <PolicyTextView text={item} />
            </li>
          ))}
        </ul>
      );
    case 'table':
      return <PolicyTable columns={block.columns} rows={block.rows} labelledBy={labelledBy} />;
  }
}

interface PolicyTableProps {
  columns: readonly string[];
  rows: readonly (readonly PolicyText[])[];
  labelledBy: string;
}

/**
 * 표 — 문서 안쪽 폭이 680px 미만이면(doc-narrow) 3열 이상 표의 행을 카드로 쌓는다. 2열 표는 그대로.
 * display를 바꾸면 브라우저가 표 역할을 지울 수 있어 role을 모두 적는다.
 * 카드의 열 이름은 눈에 보이는 용도라 aria-hidden (열 머리가 이미 읽어 준다).
 */
function PolicyTable({ columns, rows, labelledBy }: PolicyTableProps) {
  const stack = columns.length >= 3;
  const cell = `border border-tp-line p-2 text-left align-top ${
    stack ? 'doc-narrow:block doc-narrow:border-0 doc-narrow:px-3' : ''
  }`;
  const label = (index: number) =>
    stack && (
      <span aria-hidden="true" className="hidden text-xs font-bold opacity-70 doc-narrow:block">
        {columns[index]}
      </span>
    );

  return (
    <table
      role="table"
      aria-labelledby={labelledBy}
      className={`relative w-full table-fixed border-collapse text-[13px] leading-[1.6] ${stack ? 'doc-narrow:block' : ''}`}
    >
      <thead role="rowgroup" className={stack ? 'doc-narrow:sr-only' : undefined}>
        <tr role="row">
          {columns.map((column) => (
            <th key={column} role="columnheader" scope="col" className="border border-tp-line bg-tp-panel p-2 text-left align-top font-bold text-tp-text">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className={stack ? 'doc-narrow:flex doc-narrow:flex-col doc-narrow:gap-2.5' : undefined}>
        {rows.map(([head, ...cells], rowIndex) => (
          <tr
            key={rowIndex}
            role="row"
            className={stack ? 'doc-narrow:block doc-narrow:overflow-hidden doc-narrow:rounded-xl doc-narrow:border doc-narrow:border-tp-line' : undefined}
          >
            <th
              role="rowheader"
              scope="row"
              className={`font-bold ${cell} ${stack ? 'doc-narrow:bg-tp-panel doc-narrow:text-[15px] doc-narrow:text-tp-text' : ''}`}
            >
              {label(0)}
              <PolicyTextView text={head} />
            </th>
            {cells.map((text, index) => (
              <td key={index} role="cell" className={`${cell} ${stack ? 'doc-narrow:border-t' : ''}`}>
                {label(index + 1)}
                <PolicyTextView text={text} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
