import { redirect } from "next/navigation";

export default function LegacyDashboard() {
  redirect("/w/world?view=insights");
}
