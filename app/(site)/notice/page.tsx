import SiteNoticePage from "@components/siteNotice/SiteNoticePage";

export const metadata = { title: "공지 · J's Planner" };

/** 공지 (D-142, #510). 로그인 없이 열리고 서버가 멈춰도 보인다 */
export default function Notice() {
  return <SiteNoticePage />;
}
