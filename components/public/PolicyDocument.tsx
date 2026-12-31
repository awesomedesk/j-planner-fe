import {
  formatEffectiveDate,
  latestPolicy,
  pickPolicy,
  POLICY_PATH,
  POLICY_TITLE,
  type PolicyKind,
  type PolicyVersion,
} from '@utils/content/publicDocs';

import { PolicyBlockView, PolicyTextView } from './PolicyBlocks';

interface PolicyDocumentProps {
  kind: PolicyKind;
  versions: readonly PolicyVersion[];
  /** 주소의 ?version= */
  version?: string | null;
}

/** '본문 바로가기'가 가는 문서 제목 */
export const POLICY_TITLE_ID = 'policy-title';
const TOC_ID = 'policy-toc';
const VERSIONS_ID = 'policy-versions';
const CONTACT_ID = 'policy-contact';

const FRAME = 'rounded-2xl border border-tp-line white-area bg-white p-5 text-ink fold:p-8 print:border-0 print:p-0';
/** 링크로 옮겨 온 제목에 초점 테두리 */
const JUMP_TARGET = 'scroll-mt-4 focus:outline focus:outline-[3px] focus:outline-offset-[3px] focus:outline-tp-primary';
const TITLE_CLASS = `text-[21px] font-bold leading-snug tablet:text-2xl ${JUMP_TARGET}`;
const HEADING_CLASS = `text-[17px] font-bold leading-normal ${JUMP_TARGET}`;
const LINK_CLASS = 'inline-flex min-h-[44px] items-center underline underline-offset-[3px]';

/**
 * 이용약관·개인정보처리방침 본문 (US-39, 06 SITE-06·07) — 제목·시행일·도입문·목차·본문(문단·목록·표)·다른 판·문의.
 * 모양은 승인 시안 design/screens/policy-privacy.html·policy-terms.html (e5efa2b, 공통 규칙 v1.9, #494).
 * 승인된 판이 없으면 제목과 '아직 공개 전이에요'만 (골격·TODO·가짜 조항을 게시하지 않음, #340 ①).
 * 회원 API를 부르지 않는다.
 */
export default function PolicyDocument({ kind, versions, version }: PolicyDocumentProps) {
  const title = POLICY_TITLE[kind];
  const current = pickPolicy(versions, version);

  if (!current) {
    return (
      <article className={`flex flex-col gap-3 ${FRAME}`}>
        <h1 id={POLICY_TITLE_ID} tabIndex={-1} className={`text-xl font-bold ${JUMP_TARGET}`}>
          {title}
        </h1>
        <p className="text-sm text-tp-muted">아직 공개 전이에요. 확정되면 이곳에 올려요.</p>
      </article>
    );
  }

  const others = versions.filter((v) => v.version !== current.version).reverse();
  const isOld = latestPolicy(versions)?.version !== current.version;
  const contactSection = current.sections.find((s) => s.id === current.contactSectionId);

  return (
    <article className={`break-keep text-[15px] leading-[1.7] [container-type:inline-size] [overflow-wrap:anywhere] ${FRAME}`}>
      {isOld && (
        <p className="mb-4 rounded-lg border border-tp-line bg-tp-panel px-3 py-1 text-tp-text">
          <strong className="font-bold">이전 판을 보고 있어요.</strong>{' '}
          <a href={POLICY_PATH[kind]} className={LINK_CLASS}>
            최신 판 보기
          </a>
        </p>
      )}
      <header>
        <h1 id={POLICY_TITLE_ID} tabIndex={-1} className={TITLE_CLASS}>
          {title}
        </h1>
        <p className="text-[13px] text-ink/70">
          시행일 {formatEffectiveDate(current.effectiveDate)} · {current.version}판
        </p>
      </header>

      {current.intro?.map((text, index) => (
        <p key={index} className="mt-4">
          <PolicyTextView text={text} />
        </p>
      ))}

      <nav aria-labelledby={TOC_ID} className="mt-5 rounded-xl bg-tp-panel p-4 text-tp-text print:hidden">
        <h2 id={TOC_ID} tabIndex={-1} className={`mb-2.5 ${HEADING_CLASS}`}>
          목차
        </h2>
        {/* 번호는 제목에 이미 있어 목록 번호를 붙이지 않는다 */}
        <ul className="columns-2 gap-x-6 text-[13px] doc-narrow:columns-1">
          {current.sections.map((section) => (
            <li key={section.id} className="break-inside-avoid">
              <a href={`#${section.id}`} className={LINK_CLASS}>
                {section.heading}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {current.sections.map((section) => (
        <section key={section.id} aria-labelledby={section.id} className="mt-8">
          <h2 id={section.id} tabIndex={-1} className={`mb-2.5 ${HEADING_CLASS}`}>
            {section.heading}
          </h2>
          <div className="flex flex-col gap-2.5">
            {section.body.map((block, index) => (
              <PolicyBlockView key={index} block={block} labelledBy={section.id} />
            ))}
          </div>
          <p className="mt-1 text-right text-[13px] print:hidden">
            <a href={`#${TOC_ID}`} className={LINK_CLASS}>
              목차로 <span className="sr-only">({section.heading}에서)</span>
            </a>
          </p>
        </section>
      ))}

      {others.length > 0 && (
        <nav aria-labelledby={VERSIONS_ID} className="mt-8 border-t border-tp-line pt-4 print:hidden">
          <h2 id={VERSIONS_ID} className={HEADING_CLASS}>
            다른 판 보기
          </h2>
          <ul>
            {others.map((v) => (
              <li key={v.version}>
                <a href={`${POLICY_PATH[kind]}?version=${v.version}`} className={LINK_CLASS}>
                  {formatEffectiveDate(v.effectiveDate)} 시행 · {v.version}판
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <aside aria-labelledby={CONTACT_ID} className="mt-8 border-t border-tp-line pt-4">
        <h2 id={CONTACT_ID} className={HEADING_CLASS}>
          문의
        </h2>
        {contactSection && (
          <p>
            <a href={`#${contactSection.id}`} className={LINK_CLASS}>
              {contactSection.heading} 항목의 연락처 보기
            </a>
          </p>
        )}
        <p>
          <a href="/contact" className={LINK_CLASS}>
            문의 화면으로 이동
          </a>
        </p>
      </aside>
    </article>
  );
}
