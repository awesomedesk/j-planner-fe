import { useState } from 'react';

/**
 * 이 조회의 결과를 알고 있는지 → 알 때만 '비어 있다'고 말한다 (#543, D-168)
 * 한 번 다 받으면 같은 조회를 다시 받는 동안에도 그대로(안내가 깜빡이지 않게), 실패하면 모르는 것으로
 */
export function useKnownQuery(key: string, { isLoaded, isFailed }: { isLoaded: boolean; isFailed: boolean }) {
  /** 마지막으로 다 받은 조회 */
  const [knownKey, setKnownKey] = useState<string | null>(null);
  const nextKnown = isFailed ? null : isLoaded ? key : knownKey;
  if (nextKnown !== knownKey) setKnownKey(nextKnown);
  return nextKnown === key;
}
