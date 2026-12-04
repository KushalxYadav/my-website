import type { Metadata } from "next";
import SmoothScroll from "@/components/providers/SmoothScroll";
import AetherTest from "./AetherTest";

export const metadata: Metadata = {
  title: "ΛETHER scene · test",
  robots: { index: false, follow: false },
};

/** Isolated ΛETHER section for tuning. Add ?debug for fps / steps / particle counts, ?lowgpu for the still fallback. */
export default function Page() {
  return (
    <SmoothScroll>
      <main className="bg-black">
        <div className="grid h-[100svh] place-items-center font-mono text-xs text-[#8e8fb8]">scroll ↓</div>
        <AetherTest />
        <div className="grid h-[60svh] place-items-center font-mono text-xs text-[#8e8fb8]">end of section</div>
      </main>
    </SmoothScroll>
  );
}
