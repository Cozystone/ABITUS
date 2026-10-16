import { getLocale } from "@/lib/i18n-server";
import { AuthForm } from "../AuthForm";
import { registerAction } from "../actions";

export default async function RegisterPage() {
  return <AuthForm mode="register" action={registerAction} locale={await getLocale()} />;
}
