"use client";

import { useEffect, useState } from "react";
import AetherSection from "@/components/aether/AetherSection";

export default function AetherTest() {
  const [debug, setDebug] = useState(false);
  useEffect(() => setDebug(new URLSearchParams(location.search).has("debug")), []);
  return <AetherSection debug={debug} />;
}
