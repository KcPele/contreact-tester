import { LandingView } from "@/modules/landing/landing-view";
import { SITE, pageMetadata } from "@/lib/seo/site";

export const metadata = {
  ...pageMetadata({
    title: "API security audits, testing and automations",
    description: SITE.description,
    path: "/",
  }),
  // The root layout's default title already reads well; skip the template.
  title: { absolute: `${SITE.name} — ${SITE.tagline}` },
};

export default function Home() {
  return <LandingView />;
}
