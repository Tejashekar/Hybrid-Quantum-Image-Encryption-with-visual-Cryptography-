import { AppStage, SiteFooter } from "@/components/experience/app-stage";
import { AppTransition } from "@/components/experience/app-transition";
import { LogoReveal } from "@/components/experience/logo-reveal";
import { Introduction } from "@/components/experience/introduction";
import { LoadingScreen } from "@/components/experience/loading-screen";
import { Journey } from "@/components/experience/journey";
import { Overview } from "@/components/experience/overview";
import { PipelineScene } from "@/components/experience/pipeline-scene";
import { SiteNav } from "@/components/experience/site-nav";

/**
 * The page tells the project's story in order: loading screen → logo reveal →
 * introduction → configurations → scroll-driven pipeline demo →
 * development journey → transition → the working studio.
 * The studio (encryption/decryption app) lives in components/workspace/ (see components/README.md).
 */
export default function Home() {
  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <a href="#app" className="skip-link">
        Skip to the studio
      </a>
      <LoadingScreen />
      <SiteNav />
      <main id="main" tabIndex={-1} className="outline-none">
        <LogoReveal />
        <Introduction />
        <Overview />
        <PipelineScene />
        <Journey />
        <AppTransition />
        <AppStage />
      </main>
      <SiteFooter />
    </>
  );
}
