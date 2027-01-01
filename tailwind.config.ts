import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      // 필터에서 빠진 카테고리로 저장했을 때 (D-056): 버튼 커짐 + 빛 고리, 저장한 줄 빛 고리. 번쩍임은 쓰지 않는다
      keyframes: {
        "reveal-scale": { "0%, 100%": { transform: "scale(1)" }, "45%": { transform: "scale(1.1)" } },
        "reveal-ring": {
          "0%": { boxShadow: "0 0 0 0 color-mix(in srgb, var(--tp-theme1) 55%, transparent)" },
          "100%": { boxShadow: "0 0 0 12px color-mix(in srgb, var(--tp-theme1) 0%, transparent)" },
        },
        "reveal-row-ring": {
          "0%": { boxShadow: "0 0 0 0 color-mix(in srgb, var(--tp-theme1) 55%, transparent)" },
          "100%": { boxShadow: "0 0 0 10px color-mix(in srgb, var(--tp-theme1) 0%, transparent)" },
        },
      },
      animation: {
        "reveal-pulse": "reveal-scale 0.32s ease-out 1, reveal-ring 0.6s ease-out 1",
        "reveal-ring": "reveal-row-ring 0.7s ease-out 1",
      },
      // 화면 폭 구분 (D-018). 600px 미만은 모바일(기본값)
      screens: {
        fold: "600px", // 폴드 펼침: 모바일 구성 + 오른쪽 패널
        tablet: "768px", // 태블릿 세로: 사이드바 닫힘으로 시작
        pc: "1024px", // PC
        wide: "1920px", // 달력만 넓어짐, 사이드바 360px 고정
      },
      // 테마 색 (US-02). 값은 CSS 변수라 테마·다크 모드를 바꾸면 따라 바뀐다 (components/theme/themeCssVariables.ts)
      colors: {
        tp: {
          dark: "var(--tp-dark)",
          theme1: "var(--tp-theme1)",
          theme2: "var(--tp-theme2)",
          theme3: "var(--tp-theme3)",
          light: "var(--tp-light)",
          /** 바탕 */
          bg: "var(--tp-light)",
          /** 글자 */
          text: "var(--tp-dark)",
          /** 보조 글자 */
          muted: "var(--tp-muted)",
          /** 카드·섹션 바탕 */
          panel: "var(--tp-panel)",
          /** 구분선·카드 테두리 */
          line: "var(--tp-line)",
          /** 주 버튼·헤더 (진한 테마색, D-022) */
          primary: "var(--tp-theme1)",
          "on-primary": "var(--tp-light)",
          /** 보조 버튼·드롭다운 (연한 테마색 바탕 + 진한 글자, D-022) */
          secondary: "var(--tp-theme3)",
          "secondary-line": "var(--tp-theme2)",
          "on-secondary": "var(--tp-theme1)",
          /** 쓰임별 색 (v1.11, D-150). 값은 app/globals.css */
          "on-theme2": "var(--tp-on-theme2)",
          /** 오류 글자·삭제 버튼 글자·지금 시각 선 (빨간 채움·입력칸 오류 테두리는 `danger`) */
          danger: "var(--tp-danger-text)",
          "draft-line": "var(--tp-draft-line)",
          "draft-text": "var(--tp-draft-text)",
          "field-line": "var(--tp-field-line)",
          "field-focus": "var(--tp-field-focus)",
          focus: "var(--tp-focus)",
        },
        /** 삭제·경고의 채움과 입력칸 오류 테두리. 글자는 `tp-danger` */
        danger: "#B42318",
        /** 지난 미완료 Todo 줄 테두리 (연한 빨강, US-16) */
        "danger-line": "#F2B8B5",
        /** 흰 바탕(입력칸·말풍선) 위 글자 — 테마와 관계없이 같은 진한 색 */
        ink: "#26301F",
        /** 요일 글자색: 일요일 빨강, 토요일 파랑 (월간·모바일 주간) */
        sunday: "var(--tp-sunday)",
        saturday: "var(--tp-saturday)",
        /** 잘 끝났다는 초록 안내 (로그인 화면 '인증이 끝났어요' 등, D-079) */
        success: "#2F6B3F",
        "success-bg": "#E3F0E4",
        /** 구글 로그인 버튼 — 구글 브랜드 가이드 '중립' 모양 (US-39, D-022 예외 #340 ③) */
        "google-neutral": "#F2F2F2",
        "google-ink": "#1F1F1F",
      },
      boxShadow: {
        /** 다크 모드 테마 바탕 위 카테고리 점의 바깥 선 (밝은 모드·흰 영역은 투명, D-150) */
        "dot-ring": "0 0 0 1px var(--tp-dot-ring)",
        /** 같은 선을 블록·막대 왼쪽 띠에 */
        "stripe-ring": "inset 1px 0 0 var(--tp-dot-ring)",
      },
      fontFamily: {
        /** 구글 로그인 버튼 — 가이드 글꼴 Google Sans Medium, 한글은 서비스 글꼴 (#341, D-097) */
        "google-button": ['"Google Sans"', '"IBM Plex Sans KR"', "system-ui", "sans-serif"],
      },
      backgroundImage: {
        "gradient-radial": "radial-gradient(var(--tw-gradient-stops))",
        "gradient-conic":
          "conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))",
      },
    },
  },
  plugins: [
    // 약관·처리방침 문서 안쪽 폭이 680px 미만 (390px · 1440px의 200% 확대) — 표의 행을 카드로 (#494, 공통 규칙 v1.9)
    plugin(({ addVariant }) => addVariant("doc-narrow", "@container (max-width: 679px)")),
    // 시간표 Todo 블록의 테두리 안이 52×24px 이상 — 24px 완료 영역을 둔다 (#537, D-154, 공통 규칙 v1.12)
    plugin(({ addVariant }) => addVariant("todo-roomy", "@container (min-width: 52px) and (min-height: 24px)")),
  ],
};
export default config;
