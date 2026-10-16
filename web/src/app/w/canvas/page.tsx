import { redirect } from "next/navigation";

export default function LegacyCanvas() {
  redirect("/w/world?view=board");
}
