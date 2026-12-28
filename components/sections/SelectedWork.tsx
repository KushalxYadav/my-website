import Image from "next/image";
import { asset } from "@/lib/content";
import { Arrow } from "./Marks";

const projects = [
  {
    id: "ncm", cover: "stories", title: "NCM-Mini", field: "Machine learning",
    description: "I trained a language model on children’s stories to see if it could get the gist first and fill in the words later.",
  },
  {
    id: "aether", cover: "desk", title: "ΛETHER OS", field: "Interface design & systems",
    description: "I had some opinions about how a desktop should feel. Apparently that meant writing a Wayland compositor in Rust.",
  },
];

export default function SelectedWork() {
  return (
    <section id="work" aria-labelledby="work-title" className="paper work-index">
      <div className="folio-width">
        <div className="section-line">
          <h2 id="work-title">Selected <em>work</em></h2>
          <span className="folio-label">[ 01 — 02 ]</span>
        </div>
        <div className="projects">
          {projects.map((p, index) => (
            <a href={`#${p.id}`} className="project" key={p.id}>
              <div className="print">
                <Image src={asset(`/prints/${p.cover}.webp`)} alt="" width={1536} height={1024} />
              </div>
              <p className="folio-label"><span>0{index + 1}</span> / {p.field}</p>
              <h3>{p.title} <Arrow direction="down" /></h3>
              <p>{p.description}</p>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
