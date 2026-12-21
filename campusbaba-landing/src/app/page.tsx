import { getPlans } from "@/lib/plans";
import { CursorGlow, ScrollProgress } from "@/components/ui/motion";
import { Navbar } from "@/components/sections/Navbar";
import { Hero } from "@/components/sections/Hero";
import { Facts } from "@/components/sections/Facts";
import { Features } from "@/components/sections/Features";
import { Apps } from "@/components/sections/Apps";
import { ModulesScroller } from "@/components/sections/ModulesScroller";
import { Institutions } from "@/components/sections/Institutions";
import { BuiltForBD } from "@/components/sections/BuiltForBD";
import { Steps } from "@/components/sections/Steps";
import { Pricing } from "@/components/sections/Pricing";
import { Faq } from "@/components/sections/Faq";
import { Contact } from "@/components/sections/Contact";
import { FloatingActions, Footer } from "@/components/sections/Footer";

// Re-fetch plans from the API at most once an hour.
export const revalidate = 3600;

export default async function Home() {
  const { plans, trialDays, live } = await getPlans();
  const perStudentFee = plans.find((p) => p.priceBdt === 0)?.perStudentFeeBdt ?? 15;

  return (
    <>
      <ScrollProgress />
      <CursorGlow />
      <Navbar />
      <main className="relative">
        <Hero trialDays={trialDays} />
        <Facts perStudentFee={perStudentFee} trialDays={trialDays} planCount={plans.length} />
        <Features />
        <Apps />
        <ModulesScroller />
        <Institutions plans={plans} />
        <BuiltForBD />
        <Steps trialDays={trialDays} />
        <Pricing plans={plans} trialDays={trialDays} live={live} />
        <Faq trialDays={trialDays} perStudentFee={perStudentFee} />
        <Contact trialDays={trialDays} />
      </main>
      <Footer />
      <FloatingActions />
    </>
  );
}
