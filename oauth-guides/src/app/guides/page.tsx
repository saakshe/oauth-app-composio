import { redirect } from "next/navigation";

// The home page already lists every guide.
export default function GuidesIndex() {
  redirect("/");
}
