import { SharedGuide } from "@/components/SharedGuide";

export const metadata = { title: "Shared guide" };

/** /shared#v1.<data>: a generated guide carried entirely in the link (see src/lib/share.ts). */
export default function SharedPage() {
  return <SharedGuide />;
}
