const rgb = (hex: string) => `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`;

/**
 * 블록·막대 배경의 기대값: 왼쪽 5px 띠(카테고리 색) + 몸통 색 (D-019).
 * jsdom 31은 브라우저처럼 색을 rgb()로, `색 0 5px`를 두 지점으로 풀어서 돌려준다 (#470)
 */
export const stripedBackground = (stripe: string, body: string) =>
  `linear-gradient(to right, ${rgb(stripe)} 0px, ${rgb(stripe)} 5px, ${rgb(body)} 5px)`;
