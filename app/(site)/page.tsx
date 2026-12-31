import AppDataLoader from "@components/app/AppDataLoader";
import RequireLogin from "@components/auth/RequireLogin";
import AppShell from "@components/layouts/app/AppShell";
import HomeGate from "@components/public/HomeGate";
import SiteNoticeBand from "@components/siteNotice/SiteNoticeBand";

/** 첫 화면: 로그인 안 했으면 메인(US-39 SITE-01), 했으면 월간 달력 (D-009, US-34) */
export default function Home() {
  return (
    <HomeGate>
      <RequireLogin>
        <AppDataLoader>
          <AppShell topBanner={<SiteNoticeBand />} />
        </AppDataLoader>
      </RequireLogin>
    </HomeGate>
  );
}
