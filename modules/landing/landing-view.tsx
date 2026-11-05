import { LandingExtras } from "./landing-extras";
import { LandingFeatures } from "./landing-features";
import { LandingFooter } from "./landing-footer";
import { LandingHero } from "./landing-hero";
import { LandingSteps } from "./landing-steps";

export function LandingView() {
  return (
    <div className="mx-auto max-w-screen-xl px-4 sm:px-8">
      <LandingHero />
      <LandingFeatures />
      <LandingSteps />
      <LandingExtras />
      <LandingFooter />
    </div>
  );
}
