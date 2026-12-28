import Image from "next/image";
import { asset } from "@/lib/content";
import { Star } from "./Marks";

export function Ridge({ scene }: { scene: "dusk" | "dawn" }) {
  return (
    <div className={`ridge ${scene}`} aria-hidden="true">
      <Image src={asset(`/prints/${scene}.webp`)} alt="" width={2172} height={724} />
    </div>
  );
}

export default function Transition() {
  return (
    <div id="transition" aria-hidden="true">
      <Star />
    </div>
  );
}
