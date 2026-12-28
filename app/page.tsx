import SmoothScroll from "@/components/providers/SmoothScroll";
import StrandsBackground from "@/components/bg/StrandsBackground";
import Nav from "@/components/sections/Nav";
import Hero from "@/components/sections/Hero";
import SelectedWork from "@/components/sections/SelectedWork";
import NcmSection from "@/components/ncm/NcmSection";
import Transition, { Ridge } from "@/components/sections/Transition";
import AetherSection from "@/components/aether/AetherSection";
import { About, Contact, Footer } from "@/components/sections/Outro";

export default function Page() {
  return (
    <SmoothScroll>
      <a
        href="#main"
        className="sr-only-focusable fixed left-4 top-3 z-[100] rounded-full bg-blue px-4 py-2 text-sm font-medium text-white"
      >
        Skip to content
      </a>
      <StrandsBackground />
      <div aria-hidden className="grain" />
      <Nav />
      <main id="main" tabIndex={-1} className="relative z-10 outline-none">
        <Hero />
        <SelectedWork />
        <Ridge scene="dusk" />
        <NcmSection />
        <Transition />
        <AetherSection />
        <Ridge scene="dawn" />
        <About />
        <Contact />
      </main>
      <div className="relative z-10">
        <Footer />
      </div>
    </SmoothScroll>
  );
}
